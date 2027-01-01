// iDev: giao diện của lệnh `idev`. Mọi việc thật nằm trong idev, để agent và người dùng chung một đường.
// Chạy ở phía máy đang ngồi (extensionKind: ui), kể cả khi cửa sổ đang nối tới máy từ xa.
const vscode = require('vscode')
const os = require('os')
const fs = require('fs')
const path = require('path')
const { spawn } = require('child_process')
const words = require('./words')
const chat = require('./chat')
const plan = require('./plan')
const files = require('./files')
const cost = require('./cost')
const audit = require('./audit')
const find = require('./find')
const task = require('./task')
const report = require('./report')
const dashboard = require('./dashboard')

const { AGENTS } = chat, { tr, trn, heard } = words
const STATE = {
  running: ['sync~spin', undefined, () => tr('running')], done: ['pass', 'testing.iconPassed', () => tr('done')], failed: ['error', 'testing.iconFailed', () => tr('failed')],
  stopped: ['circle-slash', undefined, () => tr('stopped')], lost: ['question', 'list.warningForeground', () => tr('lost')],
}
let hosts = [], groups = [], quota = null, agyQuota = null, quotaAt = 0, quotaBusy = false, out, seen, timer, busy = null, again = false, problem = '', visible = 0, watching = false
const changed = new vscode.EventEmitter(), views = {}
const pages = new Map(), pageChanged = new vscode.EventEmitter()

const IS_WIN = process.platform === 'win32'
const IS_MAC = process.platform === 'darwin'
const conf = () => vscode.workspace.getConfiguration('idev')
const program = () => {
  const configured = (conf().get('path') || '').trim()
  if (configured && !(IS_WIN && configured === '/opt/homebrew/bin/idev')) return configured
  if (IS_WIN) return 'wsl'
  const cands = IS_MAC
    ? ['/opt/homebrew/bin/idev', '/usr/local/bin/idev', path.join(os.homedir(), '.idev/bin/idev')]
    : [path.join(os.homedir(), '.idev/bin/idev'), path.join(os.homedir(), '.local/bin/idev'), '/usr/local/bin/idev']
  return cands.find(p => fs.existsSync(p)) || 'idev'
}
function invokeSpec(args) {
  const p = program()
  if (IS_WIN && (p === 'wsl' || p.toLowerCase() === 'wsl.exe')) {
    const distro = (conf().get('wslDistro') || '').trim()
    return { bin: 'wsl.exe', args: [...(distro ? ['-d', distro] : []), '--', 'bash', '-lc', 'exec "${IDEV_BIN:-$HOME/.idev/bin/idev}" "$@"', '_', ...args], viaWsl: true, distro }
  }
  return { bin: p, args, viaWsl: false, distro: '' }
}

// Ngôn ngữ của các bản phân tích. idev chuyển tiếp tới máy giữ dự án; qua WSL thì biến phải có tên trong WSLENV.
function langEnv(viaWsl) {
  const want = conf().get('language'), lang = words.CODES.includes(want) ? want : 'auto'
  return { ...process.env, IDEV_LANGUAGE: lang, ...(viaWsl ? { WSLENV: [process.env.WSLENV, 'IDEV_LANGUAGE/u'].filter(Boolean).join(':') } : {}) }
}

function idev(args, input = '') {
  return new Promise((ok, no) => {
    const spec = invokeSpec(args)
    const p = spawn(spec.bin, spec.args, { cwd: os.homedir(), env: langEnv(spec.viaWsl), windowsHide: true })
    let text = '', err = ''
    p.stdout.setEncoding('utf8').on('data', d => { text += d })
    p.stderr.setEncoding('utf8').on('data', d => { err += d })
    p.on('error', e => no(new Error(e.code === 'ENOENT' ? (spec.viaWsl ? tr('WSL (wsl.exe) not found. Install WSL2 or set idev.path in Settings.') : tr('idev not found at {0}', spec.bin)) : e.message)))
    p.on('close', code => code === 0 ? ok(text) : no(Object.assign(new Error(err.trim() || tr('idev exited with code {0}', code)), { text, code })))
    p.stdin.on('error', () => {})
    p.stdin.end(input)
  })
}

// Đang đọc mà có người gọi nữa thì đọc thêm lần sau, để thấy cả thay đổi vừa ghi.
function refresh() {
  if (busy) { again = true; return busy }
  return busy = (async () => { do { again = false; await reread() } while (again) })().finally(() => { busy = null; schedule() })
}

// Danh bạ: bản có số lớn nhất là mới nhất.
const newestBook = () => { const rev = b => +(/^# rev: (\d+)$/m.exec(b || '')?.[1] || 0); return hosts.map(h => h.info.book).sort((a, b) => rev(b) - rev(a))[0] || '' }
const rows = book => new Map([...book.matchAll(/^([^#\s]\S*)\s+(\S+)\s+(\S.*)$/gm)].map(m => [m[1], { host: m[2], path: m[3].trim() }]))
// Dự án đang làm nhờ ở máy khác: dòng `# away: TÊN MÁY_NHÀ ĐƯỜNG_DẪN`. Dòng `# clean: TÊN MÁY` là đã về nhưng máy kia còn sót bản chép.
const readLent = book => { const at = rows(book); return [...book.matchAll(/^# away: (\S+) (\S+) (.+)$/gm)].filter(m => at.has(m[1])).map(m => ({ name: m[1], home: m[2], ...at.get(m[1]) })) }
const leftovers = () => [...newestBook().matchAll(/^# clean: (\S+) (\S+)$/gm)].map(m => ({ name: m[1], guest: m[2] }))
const place = p => p.home || p.host // máy mà dự án thuộc về; p.host là máy đang thật sự chạy

// Nhóm nằm trong danh bạ (dòng `# group:`), thuộc máy nhà của dự án.
function readGroups() {
  const book = newestBook(), at = new Map([...rows(book)].map(([n, x]) => [n, x.host]))
  for (const p of readLent(book)) at.set(p.name, p.home)
  return [...book.matchAll(/^# group(?:@(\S+))?: (.+?) =(.*)$/gm)].flatMap(m => {
    const names = m[3].split(' ').filter(n => at.has(n)) // dòng kiểu cũ không ghi máy: mỗi máy nhận phần của mình
    return (m[1] ? [m[1]] : [...new Set(names.map(n => at.get(n)))]).map(host => ({ host, name: m[2], names: names.filter(n => at.get(n) === host) }))
  })
}

async function reread() {
  try {
    const got = JSON.parse(await idev(['status', '--json']))
    // Mất mạng thoáng qua thì giữ danh sách cũ, chỉ đánh dấu máy không vào được.
    hosts = got.map(h => h.info.ok ? h : { ...h, info: { ...(hosts.find(o => o.name === h.name)?.info || {}), ok: false } })
    groups = readGroups()
    problem = ''
    chat.sync(hosts)
    tell()
    plan.poke(tasks())
    if (watching) {
      for (const l of chat.links.values()) l.measure().catch(e => out.appendLine(`${l.host}: ${e.message}`))
      readQuota()
    }
  } catch (e) { problem = e.message; out.appendLine(e.message) }
  changed.fire()
  dashboard.poke()
}

function schedule() {
  clearTimeout(timer)
  if (visible || chat.orphans() || tasks().some(t => t.state === 'running')) timer = setTimeout(refresh, Math.max(10, conf().get('refreshSeconds')) * 1000)
}

// Trang gom số của mọi máy: máy nào không nối được thì phải nói là thiếu, đừng để trông như đủ.
const missing = got => hosts.map(h => h.name).filter(n => !got.some(h => h.name === n) && !chat.links.get(n)?.up)
const projects = () => hosts.flatMap(h => (h.info.projects || []).filter(p => p.there).map(p => ({ ...p, host: h.name })))
const tasks = () => hosts.flatMap(h => (h.info.tasks || []).map(t => ({
  ...t, host: h.name, call: (h.info.projects || []).find(p => p.path === t.root)?.name || t.project,
}))).sort((a, b) => b.started - a.started)
const at = (cmd, x, ...rest) => [cmd, '-H', x.host, x.call || x.name, ...rest]

function tell() {
  const now = new Map(tasks().map(t => [t.host + t.id, t]))
  if (seen) for (const [k, t] of now) {
    if (seen.get(k) !== 'running' || t.state === 'running' || t.state === 'stopped' || t.kind !== 'task') continue
    const say = t.state === 'done' ? vscode.window.showInformationMessage : vscode.window.showWarningMessage
    if (t.questions?.length) { vscode.window.showWarningMessage(tr('{0}, {1}: needs your answer. {2}', AGENTS[t.agent], t.call, t.questions[0]), tr('Answer')).then(x => x && (t.plan ? DO.plan({ data: t }) : DO.reply({ data: t }))); continue }
    say(`${AGENTS[t.agent]}, ${t.call}: ${STATE[t.state][2]()}. ${t.title}`, tr('Show')).then(x => x && show(t))
  }
  seen = new Map([...now].map(([k, t]) => [k, t.state]))
}

// ---------------------------------------------------------------- hai bảng

function node(label, o = {}) {
  const n = new vscode.TreeItem(label, o.kids ? (o.shut ? 1 : 2) : 0)
  return Object.assign(n, o)
}
const icon = (name, color) => new vscode.ThemeIcon(name, color && new vscode.ThemeColor(color))
const warn = () => [
  ...(problem ? [node(problem, { iconPath: icon('warning', 'list.warningForeground') })] : []),
  ...leftovers().map(p => node(tr('{0} still holds a copy of {1}', p.guest, p.name), { id: 'left' + p.name, iconPath: icon('warning', 'list.warningForeground'), description: tr('click to delete it'), tooltip: tr('{0} is home and complete. Its temporary copy on {1} could not be deleted yet.', p.name, p.guest), command: { command: 'idev.cleanUpLent', title: '', arguments: [{ data: p }] } })),
]

const ago = t => { const m = Math.max(0, Date.now() / 1000 - t) / 60; return m < 1 ? tr('now') : m < 60 ? `${m | 0}m` : m < 1440 ? `${m / 60 | 0}h` : `${m / 1440 | 0}d` }

const gb = n => n >= 2 ** 30 ? `${(n / 2 ** 30).toFixed(1)} GB` : `${Math.round(n / 2 ** 20)} MB`
const yellow = icon('warning', 'list.warningForeground')
const what = kind => ({
  service: tr('A background service of this host. iDev never stops it.'), app: tr('An app open on this host. Quit it there if you do not need it.'), system: tr('The operating system itself.'), other: tr('Not started by iDev, so iDev does not stop it.'),
  vscode: tr('VS Code windows open on that host itself, with their language servers. They are not needed there when you work from another computer.'), idev: tr('Agents and terminals run by iDev.'),
})[kind]

// Bộ nhớ, swap, CPU, đĩa. Số nhanh tới liên tục từ hub; bảng ai đang giữ gì thì đo mỗi phút khi bảng này mở.
function machine(name, i) {
  const l = chat.links.get(name), now = l?.load || { state: 'ok', free: i.memFree, swap: i.swapUsedGB, moving: 0 }, u = l?.usage, d = { host: name }
  const who = (key, id, top = 6) => (u?.groups || []).filter(g => g[key] >= 200 * 2 ** 20).sort((a, b) => b[key] - a[key]).slice(0, top).map(g => node(g.name, {
    id: `${id}${name}${g.kind}${g.name}`, description: gb(g[key]), iconPath: icon({ vscode: 'window', idev: 'comment-discussion', service: 'server-process', app: 'window', system: 'chip' }[g.kind] || 'circle-outline'),
    tooltip: [tr('{0}: {1}, of which {2} compressed or in swap', g.name, gb(g.mem), gb(g.swapped)), what(g.kind) || '', heard(g.note), ...g.parts.map(p => `${p.name}: ${gb(p.mem)}`)].filter(Boolean).join('\n'),
  }))
  const row = (label, o) => node(label, { ...o, data: d, ...(o.kids?.length ? { shut: true } : { kids: undefined }) })
  const busy = (u?.groups || []).filter(g => g.cpu >= 20).sort((a, b) => b.cpu - a.cpu).slice(0, 5)
  const gpus = (u?.groups || []).filter(g => g.gpu >= 1).sort((a, b) => b.gpu - a.gpu).slice(0, 5)
  return [
    row(tr('Memory {0}% free of {1} GB', now.free, i.memGB), { id: 'mem' + name, contextValue: 'memory', description: { ok: '', tight: tr('tight'), heavy: tr('critical') }[now.state], iconPath: now.state === 'ok' ? icon('pulse') : yellow, kids: who('mem', 'm') }),
    row(tr('Swap {0} GB', now.swap), {
      id: 'swap' + name, contextValue: 'memory', description: now.moving >= 1 ? tr('moving {0} MB/s', Math.round(now.moving)) : now.swap >= 1 ? tr('not moving') : '', iconPath: now.moving >= 20 ? yellow : icon('arrow-swap'), kids: now.swap >= 1 ? who('swapped', 's') : [],
      tooltip: now.moving >= 20 ? tr('Memory is being moved to and from disk all the time. This slows everything on that host.') : tr('Memory of programs that are not being used, parked on disk. While it is not moving it does not slow anything. It is given back only when the program holding it quits; open this to see which ones.'),
    }),
    row(tr('CPU {0}% busy', Math.round(i.load / i.cores * 100)), { id: 'cpu' + name, contextValue: 'cpu', description: tr('load {0} on {1} cores', i.load, i.cores), iconPath: i.load > i.cores * 1.5 ? yellow : icon('dashboard'), kids: busy.map(g => node(g.name, { id: `c${name}${g.kind}${g.name}`, description: tr('{0} cores', (g.cpu / 100).toFixed(1)), tooltip: what(g.kind) })) }),
    ...(now.gpu === undefined ? [] : [row(tr('GPU {0}% busy', now.gpu), {
      id: 'gpu' + name, contextValue: 'gpu', description: tr('{0} in use, {1} cores', gb(now.gpuMem), now.gpuCores), iconPath: icon('circuit-board'), kids: gpus.map(g => node(g.name, { id: `g${name}${g.kind}${g.name}`, description: `${g.gpu}%`, tooltip: what(g.kind) })),
      tooltip: tr('The GPU has no memory of its own: what it uses is part of Memory above. Loaded LLM models are usually the largest part.'),
    })]),
    row(tr('Disk {0} GB free', i.diskFreeGB), { id: 'disk' + name, contextValue: 'disk', description: u?.diskTotal ? tr('of {0}', gb(u.diskTotal)) : '', iconPath: i.diskFreeGB < 50 ? yellow : icon('database') }),
    ...(u?.volumes || []).map(v => row(v.name, {
      id: `vol${name}${v.path || v.name}`, contextValue: 'volume', iconPath: v.path && v.total && v.free / v.total < 0.05 ? yellow : icon(v.kind === 'network' ? 'remote' : 'plug'),
      description: [v.path ? v.total ? tr('{0} free of {1}', gb(v.free), gb(v.total)) : tr('size unknown') : tr('{0}, not mounted', gb(v.total)), v.kind === 'network' ? tr('network') : tr('external'), v.readonly ? tr('read-only') : ''].filter(Boolean).join(' · '),
      tooltip: v.path ? `${v.path}${v.from ? tr('\nfrom {0}', v.from) : ''}` : tr('Connected but not mounted. Mount it on that host to use it.'),
    })),
    ...(u?.volumes && !u.volumes.some(v => v.kind === 'drive') ? [row(tr('External Storage'), { id: 'vol' + name, contextValue: 'volume', iconPath: icon('plug'), description: tr('none connected') })] : []),
  ]
}

const talk = c => {
  const [i, color, word] = c.state === 'waiting' ? ['bell-dot', 'list.warningForeground', tr('needs approval')] : c.state === 'running' ? ['sync~spin', undefined, tr('working')] : chat.unread(c) ? ['circle-filled', 'charts.blue', tr('new reply')] : ['comment', undefined, ago(c.updated)]
  return node(c.title, {
    id: 'chat' + c.host + c.id, data: { ...c, name: c.project }, iconPath: icon(i, color), description: `${AGENTS[c.agent]} · ${word}`, tooltip: tr('{0}\n{1} in {2} on {3}', c.title, AGENTS[c.agent], c.project, c.host),
    contextValue: `chat ${c.state === 'idle' ? 'idle' : 'busy'}${c.star ? ' starred' : ''}`, command: { command: 'idev.openSession', title: '', arguments: [{ data: c }] },
  })
}

// Session đánh dấu sao, của mọi máy, ở một chỗ. Giữ thứ tự đánh dấu, để mỗi session luôn nằm đúng chỗ quen tay.
function favorites() {
  const all = chat.favorites().filter(c => !hosts.length || hosts.some(h => h.name === c.host)); if (!all.length) return []
  const ask = all.filter(c => c.state === 'waiting').length, fresh = all.filter(c => c.up && chat.unread(c)).length, hot = [ask && tr('{0} needs approval', ask), fresh && tr('{0} new', fresh)].filter(Boolean).join(', ')
  return [node(tr('Favorites'), { id: 'favorites', contextValue: 'favorites', iconPath: icon('star-full', 'charts.yellow'), description: hot || `${all.length}`, kids: all.map(c => {
    const n = talk(c), word = c.up ? n.description.split(' · ').pop() : tr('not connected')
    return Object.assign(n, { id: 'fav' + c.host + c.id, contextValue: `fav ${c.state === 'idle' ? 'idle' : 'busy'}`, description: `${c.project} · ${c.host} · ${word}`, ...(c.up ? {} : { iconPath: icon('debug-disconnect') }) })
  }) })]
}

const job = t => {
  let [i, c, word] = STATE[t.state] || STATE.lost; word = word()
  if (t.state === 'done' && t.questions?.length) [i, c, word] = ['question', 'list.warningForeground', tr('needs your answer')]
  else if (t.merged) word = tr('merged')
  return node({ review: tr('Review'), challenge: tr('Challenge'), doubt: tr('Second Opinion'), loophole: tr('Loopholes'), weigh: tr('Evidence') }[t.kind] || t.title, {
    id: t.host + t.id, data: t, iconPath: icon(i, c), description: `${AGENTS[t.agent]} · ${word}`,
    tooltip: [t.title, tr('{0} on {1}', t.id, t.host), t.error, t.branch].filter(Boolean).join('\n'),
    contextValue: `task ${t.state === 'running' ? 'running' : 'ended'}${t.write ? ' write' : ''}`,
    command: { command: 'idev.show', title: '', arguments: [{ data: t }] },
  })
}

// Bốn nhóm trong một dự án, luôn theo thứ tự này: Plan, Sessions, Tasks, Localhost. Nhóm rỗng thì không hiện.
function sessionGroup(all, id, d, count) {
  if (!all.length) return []
  const rank = c => c.state === 'waiting' ? 0 : c.state === 'running' ? 1 : chat.unread(c) ? 2 : 3
  const hot = [count(all.filter(c => rank(c) === 0).length, tr('needs approval')), count(all.filter(c => rank(c) === 1).length, tr('working')), count(all.filter(c => rank(c) === 2).length, tr('new'))].filter(Boolean).join(', ')
  return [node(tr('Sessions'), { id: 'sessions' + id, data: d, contextValue: 'sessions', iconPath: icon('comment-discussion'), description: hot || `${all.length}`, kids: all.sort((a, b) => rank(a) - rank(b) || b.updated - a.updated).map(talk) })]
}

function taskGroup(all, id, d, count) {
  all = all.filter(t => !['sweep', 'doubt', 'map', 'built', 'refute', 'loophole', 'weigh'].includes(t.kind) || t.state === 'running') // kết quả dọn plan nằm ở trang Plan
  if (!all.length) return []
  // Lời soát nằm dưới việc nó soát. Việc đã gộp hay chỉ hỏi đáp thì xuống Finished.
  const under = new Map(), tops = []
  for (const t of all) { const of = t.about && all.find(x => x.id === t.about); if (of) under.set(of.id, [...(under.get(of.id) || []), t]); else tops.push(t) }
  const row = t => { const n = job(t), subs = under.get(t.id); return subs ? Object.assign(n, { kids: subs.map(job), collapsibleState: 1 }) : n }
  const open = tops.filter(t => t.state === 'running' || (t.write && !t.merged)), rest = tops.filter(t => !open.includes(t)), run = all.filter(t => t.state === 'running').length
  return [node(tr('Tasks'), { id: 'tasks' + id, data: d, contextValue: 'tasks', iconPath: icon('tasklist'), shut: !open.length, description: [count(run, tr('running')), count(open.filter(t => t.state !== 'running').length, tr('open'))].filter(Boolean).join(', ') || tr('{0} finished', rest.length),
    kids: [...open.map(row), ...(open.length && rest.length ? [node(tr('Finished'), { id: 'finished' + id, shut: true, description: `${rest.length}`, iconPath: icon('archive'), kids: rest.map(row) })] : rest.map(row))] })]
}

function portGroup(all, id, d) {
  if (!all.length) return []
  // máy từ xa chưa có hub mới thì tự đoán: số ngẫu nhiên và cổng gỡ lỗi là nội bộ khi còn cổng khác.
  const odd = x => x.port >= 49152 || (x.port >= 9229 && x.port <= 9240), inner = x => x.inner ?? (odd(x) && all.some(y => !odd(y)))
  const row = x => node(`localhost:${x.port}`, { id: `port${x.host}${x.port}`, data: { ...x, name: d.name }, contextValue: 'port', iconPath: icon(inner(x) ? 'circle-outline' : 'globe'), description: [x.app, x.on || inner(x) ? '' : tr('not forwarded')].filter(Boolean).join(' · '), tooltip: inner(x) ? tr('Used between parts of the dev server or by a debugger. Click to forward and open it anyway.') : tr('Open in browser'), command: { command: 'idev.browse', title: '', arguments: [{ data: x }] } })
  const main = all.filter(x => !inner(x)), rest = all.filter(inner)
  return [node('Localhost', { id: 'ports' + id, data: d, contextValue: 'ports', iconPath: icon('globe'), description: main.map(x => x.port).join(', '), kids: [...main.map(row), ...(rest.length ? [node(tr('Internal'), { id: 'inner' + id, shut: true, description: `${rest.length}`, iconPath: icon('plug'), tooltip: tr('Opened by the dev server for itself. Not forwarded to this computer.'), kids: rest.map(row) })] : [])] })]
}

// Những việc chỉ chủ làm được. Mỗi việc một dòng, mới nhất trước.
function needs(talks, jobs) {
  const fresh = t => Date.now() / 1000 - t.updated < 14 * 86400
  const row = (t, word, i) => node(word, { id: 'need' + t.host + t.id, data: t, description: `${t.call || t.project} · ${t.title}`, tooltip: t.title, iconPath: i, contextValue: t.chat ? '' : `task ended${t.write ? ' write' : ''}`, command: t.chat ? { command: 'idev.openSession', title: '', arguments: [{ data: t }] } : { command: t.plan ? 'idev.plan' : 'idev.show', title: '', arguments: [{ data: t }] } })
  const got = [
    ...talks.filter(c => c.state === 'waiting').map(c => row(c, tr('Approve'), icon('bell-dot', 'list.warningForeground'))),
    ...jobs.filter(t => t.state === 'done' && t.questions?.length && fresh(t)).map(t => row(t, tr('Answer: {0}', t.questions[0]), icon('question', 'list.warningForeground'))),
    ...jobs.filter(t => t.plan && t.write && !t.merged && !t.questions?.length && !['running', 'stopped'].includes(t.state) && fresh(t)).map(t => row(t, t.state === 'done' ? tr('Decide') : tr('Look: {0}', STATE[t.state]?.[2]() || t.state), icon(t.state === 'done' ? 'git-merge' : 'error', 'list.warningForeground'))),
  ]
  return got.length ? [node(tr('Needs You'), { id: 'needs', description: `${got.length}`, iconPath: icon('bell'), kids: got })] : []
}

const picked = (n, all) => (all?.length ? all : n ? [n] : []).filter(x => /^project (attached|loose|lent)/.test(x.contextValue || '')).map(x => x.data)
const inGroup = p => p.booked && groups.some(g => g.names.includes(p.name))

// Needs You, Favorites, rồi từng máy: các nhóm chủ tự xếp trên máy đó, dự án chưa vào nhóm nào, và Others.
// Trong một dự án: Plan, Sessions, Tasks, Localhost.
function trunk() {
  const talks = chat.chats(), jobs = tasks(), open = chat.ports()
  if (!hosts.length && !problem) return [node(tr('Connecting to your hosts…'), { iconPath: icon('loading~spin'), description: tr('Check Hosts'), command: { command: 'idev.doctor', title: '' } })]
  return [...warn(), ...needs(talks, jobs), ...favorites(), ...hosts.map(h => {
    const mine = x => x.host === h.name, here = (h.info.projects || []).filter(p => p.there).map(p => ({ ...p, host: h.name }))
    // Dự án cho mượn nằm ở máy nhà, dù đang chạy ở máy khác. Máy kia không nối được thì vẫn phải thấy nó.
    const guest = p => p.home && p.home !== h.name && hosts.some(x => x.name === p.home), all = here.filter(p => !guest(p))
    for (const p of readLent(newestBook()).filter(p => p.home === h.name)) all.push({ branch: '', booked: true, ...projects().find(q => q.host === p.host && q.path === p.path), ...p })
    // Dự án đã đổi tên hay chưa có trong danh bạ mà còn session thì vẫn phải thấy được.
    for (const c of talks.filter(mine)) if (![...here, ...all].some(p => p.host === c.host && p.path === c.path)) all.push({ name: c.project, path: c.path, host: h.name, branch: '', booked: false })
    // Worktree nằm dưới repo gốc của nó, trừ khi chủ đã thêm nó thành dự án riêng.
    const nested = p => !p.booked && p.of && p.of !== p.path && all.some(q => q.host === p.host && q.path === p.of)
    const item = p => {
      const mine = x => x.host === p.host, away = p.host !== h.name, off = away && !hosts.find(x => x.name === p.host)?.info.ok
      const d = { ...p }, id = p.host + p.path, count = (n, w) => n ? `${n} ${w}` : ''
      const trees = all.filter(q => nested(q) && mine(q) && q.of === p.path), busy = q => talks.some(c => mine(c) && c.path === q.path && c.state !== 'idle') || jobs.some(t => mine(t) && t.root === q.path && t.state === 'running')
      const kids = [
        ...(p.plan?.total ? [node(tr('Plan'), { id: 'plan' + id, data: d, contextValue: 'plan', iconPath: icon('checklist'), description: tr('{0} of {1} ticked', p.plan.done, p.plan.total), tooltip: tr('What is planned, and whether what is done still holds'), command: { command: 'idev.plan', title: '', arguments: [{ data: d }] } })] : []),
        ...sessionGroup(talks.filter(c => mine(c) && c.path === p.path), id, d, count), ...taskGroup(jobs.filter(t => mine(t) && t.root === p.path), id, d, count), ...portGroup(open.filter(x => mine(x) && x.path === p.path), id, d),
        ...(trees.length ? [node(tr('Worktrees'), { id: 'trees' + id, data: d, contextValue: 'trees', iconPath: icon('git-branch'), shut: !trees.some(busy), description: `${trees.length}`, tooltip: tr('Other branches of this repo, each checked out in its own folder'), kids: trees.map(item) })] : []),
      ]
      const live = busy(p) || trees.some(busy)
      return node(p.name, { id, data: d, contextValue: away ? 'project lent' : p.booked ? 'project attached' : nested(p) ? 'project worktree' : 'project loose', iconPath: off ? yellow : away ? icon('remote') : icon(live ? 'folder-active' : p.branch ? 'repo' : 'folder'), description: away ? [off ? tr('on {0}, unreachable', p.host) : tr('on {0} for now', p.host), p.branch].filter(Boolean).join(' · ') : p.branch, tooltip: away ? tr('Belongs to {0}. Agents, terminals and commands run on {1} until you bring it back.\n{2}', h.name, p.host, p.path) : tr('{0}\non {1}', p.path, h.name), ...(kids.length ? { kids, shut: !live && !used(p) } : {}) })
    }
    const used = p => talks.some(c => c.host === p.host && c.path === p.path) || jobs.some(t => t.host === p.host && t.root === p.path)
    // Chưa Attach thì nằm ở Others, trừ khi agent còn đang làm ở đó.
    const top = p => p.booked || talks.some(c => c.host === p.host && c.path === p.path && c.state !== 'idle'), rest = all.filter(p => !top(p) && !nested(p)), bare = !all.some(top)
    const l = chat.links.get(h.name)
    return node(h.name, {
      id: 'p' + h.name, data: { host: h.name }, contextValue: h.info.ok ? 'host' : '', iconPath: icon(h.self ? 'device-desktop' : 'server'), description: !h.info.ok ? h.self ? tr('not set up, run idev deploy') : tr('unreachable') : l && !l.up ? tr('connecting…') : h.self ? tr('this computer') : '', tooltip: l?.problem,
      kids: [...groups.filter(g => g.host === h.name).map(g => {
        const kids = g.names.map(n => all.find(p => p.booked && p.name === n)).filter(Boolean).map(item)
        return node(g.name, { id: 'group' + h.name + g.name, data: { host: h.name, group: g.name }, contextValue: 'group', iconPath: icon('folder-library'), description: kids.length ? `${kids.length}` : tr('empty, drag projects here'), kids })
      }), ...all.filter(p => top(p) && !inGroup(p) && !nested(p)).sort((a, b) => used(b) - used(a)).map(item), ...(rest.length ? [node(tr('Others'), { id: 'rest' + h.name, data: { host: h.name, loose: true }, contextValue: 'loose', iconPath: icon('folder'), description: `${rest.length}`, shut: !bare, tooltip: tr('Git repos in {0} that you have not added. Add them to give them a Plan, a name and a place in your groups. Files are not touched.', h.root), kids: rest.map(item) })] : [])],
    })
  })]
}

function readQuota(force = false) {
  if (quotaBusy || (!force && quota && agyQuota && Date.now() - quotaAt < 300000)) return
  quotaBusy = true
  const tasks_ = [
    idev(['cost', 'week', '--json']).then(text => { quota = JSON.parse(text) }).catch(e => out.appendLine(`quota claude: ${e.message}`)),
    (async () => {
      const l = [...chat.links.values()].find(x => x.up && x.accounts?.agy?.in) || [...chat.links.values()].find(x => x.up)
      if (!l) return
      agyQuota = await l.ask('quota')
    })().catch(e => out.appendLine(`quota agy: ${e.message}`)),
  ]
  Promise.allSettled(tasks_).finally(() => { quotaAt = Date.now(); quotaBusy = false; changed.fire(); dashboard.poke() })
}

const left = ts => {
  const s = Math.round(ts - Date.now() / 1000)
  if (s <= 0) return tr('now')
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m`
  if (s < 86400) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`
  return `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h`
}
const pctTxt = x => x >= 10 ? `${Math.round(x)}%` : x >= 0.1 ? `${x.toFixed(1)}%` : x > 0 ? '<0.1%' : '0%'
const meterBar = (pct, width = 10) => {
  const filled = Math.max(0, Math.min(width, Math.round((pct / 100) * width)))
  return '█'.repeat(filled) + '░'.repeat(width - filled)
}

function quotaNode() {
  const groups = []
  const limits = quota?.limits || []
  const agyItems = agyQuota?.agy || []
  const openCost = { command: 'idev.cost', title: 'Open Cost' }
  const isExpired = l => Date.now() / 1000 >= l.resets
  const isClaudeHot = l => !isExpired(l) && (l.pct >= 85 || (l.pace && l.pace > 100))

  if (limits.length) {
    const sorted = [...limits].sort((a, b) => {
      const rank = x => x.kind === 'weekly' ? (x.scope ? 1 : 0) : 2
      return rank(a) - rank(b)
    })
    const claudeKids = sorted.map(l => {
      const label = l.kind === 'weekly' ? (l.scope ? tr('Weekly ({0})', l.scope) : tr('Weekly')) : tr('5-hour')
      const expired = isExpired(l)
      const hot = isClaudeHot(l)
      const pace = !expired && l.pace ? tr(', pace {0}', pctTxt(l.pace)) : ''
      const seenAgo = Math.max(0, Math.round((Date.now() / 1000 - l.to) / 60))
      const when = expired ? tr('already reset') : tr('resets {0}', left(l.resets))
      return node(`${label}: ${expired ? '0%' : pctTxt(l.pct)}`, {
        id: `quota-claude-${l.kind}-${l.scope || 'all'}`,
        description: expired ? tr('reset · waiting for new reading') : `${meterBar(l.pct)} · ${when}`,
        tooltip: tr('Claude Code — {0} ({1})\nUsed: {2}{3}\n{4}\nLast seen {5}m ago\nClick to open full Cost report', label, l.tier || 'Claude', expired ? tr('reset (was {0})', pctTxt(l.pct)) : pctTxt(l.pct), pace, expired ? tr('Window already reset') : tr('Resets in {0}', left(l.resets)), seenAgo),
        iconPath: hot ? yellow : icon('pulse'),
        command: openCost,
      })
    })
    const wMain = sorted.find(l => l.kind === 'weekly' && !l.scope)
    const h5 = sorted.find(l => l.kind !== 'weekly')
    const tier = sorted.find(l => l.tier)?.tier
    const claudeDesc = [
      tier || '',
      wMain ? `W ${isExpired(wMain) ? 'reset' : pctTxt(wMain.pct)}` : '',
      h5 ? `5h ${isExpired(h5) ? 'reset' : pctTxt(h5.pct)}` : '',
    ].filter(Boolean).join(' · ')
    groups.push(node('Claude Code', {
      id: 'quota-group-claude',
      description: claudeDesc,
      tooltip: tr('Claude Code quota limits{0}. Expand to view Weekly and 5-hour windows.', tier ? ` (${tier})` : ''),
      iconPath: sorted.some(isClaudeHot) ? yellow : icon('pulse'),
      shut: false,
      kids: claudeKids,
    }))
  }

  if (agyItems.length) {
    const pools = new Map()
    for (const a of agyItems) {
      if (!pools.has(a.pool)) pools.set(a.pool, [])
      pools.get(a.pool).push(a)
    }
    const poolNodes = []
    for (const [poolName, items] of pools) {
      const sorted = [...items].sort((a, b) => (a.kind === 'weekly' ? 0 : 1) - (b.kind === 'weekly' ? 0 : 1))
      const cleanName = poolName.replace(/\s+models$/i, '')
      const wItem = sorted.find(x => x.kind === 'weekly')
      const hItem = sorted.find(x => x.kind !== 'weekly')
      const poolHot = sorted.some(x => x.remaining <= 15)
      const poolDesc = tr('{0} left', [
        wItem ? `W ${pctTxt(wItem.remaining)}` : '',
        hItem ? `5h ${pctTxt(hItem.remaining)}` : '',
      ].filter(Boolean).join(' · '))
      const poolKids = sorted.map(a => {
        const label = a.kind === 'weekly' ? tr('Weekly') : tr('5-hour')
        const resetNote = a.resets ? tr('resets {0}', left(a.resets)) : a.resets_text || ''
        return node(tr('{0}: {1} left', label, pctTxt(a.remaining)), {
          id: `quota-agy-${poolName}-${a.kind}`,
          description: `${meterBar(a.used)}${resetNote ? ` · ${resetNote}` : ''}`,
          tooltip: tr('Antigravity — {0} ({1})\nRemaining: {2} (used {3})\n{4}\nClick to open full Cost report', poolName, label, pctTxt(a.remaining), pctTxt(a.used), resetNote),
          iconPath: a.remaining <= 15 ? yellow : icon('sparkle'),
          command: openCost,
        })
      })
      poolNodes.push(node(cleanName, {
        id: `quota-agy-pool-${poolName}`,
        description: poolDesc,
        tooltip: tr('Antigravity — {0}. Expand to view Weekly and 5-hour limits.', poolName),
        iconPath: poolHot ? yellow : icon('layers'),
        shut: false,
        kids: poolKids,
      }))
    }
    const gTop = agyItems.find(a => /gemini/i.test(a.pool) && a.kind === 'weekly') || agyItems[0]
    const agyDesc = [
      quota?.google || '',
      gTop ? tr('{0} {1} left', gTop.pool.replace(/\s+models$/i, ''), pctTxt(gTop.remaining)) : '',
    ].filter(Boolean).join(' · ')
    groups.push(node('Antigravity', {
      id: 'quota-group-agy',
      description: agyDesc,
      tooltip: tr('Antigravity quota limits grouped by model pool.'),
      iconPath: agyItems.some(a => a.remaining <= 15) ? yellow : icon('sparkle'),
      shut: false,
      kids: poolNodes,
    }))
  } else if (quota?.google || hosts.some(h => h.info.agents?.includes('agy'))) {
    const planName = quota?.google || tr('Google sign-in')
    groups.push(node('Antigravity', {
      id: 'quota-group-agy',
      description: `${planName}${agyQuota?.error ? ` · ${agyQuota.error}` : quotaBusy ? tr(' · loading…') : ''}`,
      tooltip: tr('Antigravity ({0})\n{1}\nClick refresh on AI Quotas or open Cost.', planName, agyQuota?.error || tr('Live quota not loaded yet.')),
      iconPath: icon('sparkle'),
      command: openCost,
    }))
  }

  if (!groups.length) {
    return [node(tr('AI Quotas'), {
      id: 'ai-quotas',
      contextValue: 'aiquotas',
      description: quotaBusy ? tr('loading…') : tr('click refresh or open Cost'),
      iconPath: icon('graph'),
      command: openCost,
    })]
  }
  const top = limits.find(l => l.kind === 'weekly' && !l.scope) || limits[0]
  const gTop = agyItems.find(a => /gemini/i.test(a.pool) && a.kind === 'weekly') || agyItems[0]
  const hot = limits.some(isClaudeHot) || agyItems.some(a => a.remaining <= 15)
  const desc = [
    top ? tr('Claude {0}', isExpired(top) ? 'reset' : pctTxt(top.pct)) : '',
    gTop ? tr('Gemini {0} left', pctTxt(gTop.remaining)) : '',
  ].filter(Boolean).join(' · ') || quota?.google || ''
  return [node(tr('AI Quotas'), {
    id: 'ai-quotas',
    contextValue: 'aiquotas',
    description: desc,
    tooltip: tr('Usage and quota limits grouped by provider and model pool. Expand groups for details or click a limit for full Cost report.'),
    iconPath: hot ? yellow : icon('graph'),
    shut: false,
    kids: groups,
  })]
}

const VIEWS = {
  'idev.sessions': () => find.shown(trunk()),
  'idev.hosts': () => [...warn(), ...quotaNode(), ...hosts.map(({ name, info: i }) => {
    if (!i.ok) return node(name, { iconPath: icon('debug-disconnect', 'list.errorForeground'), description: tr('unreachable') })
    const out = Object.values(chat.links.get(name)?.accounts || {}).some(a => !a.in), load = chat.links.get(name)?.load?.state, tight = out || i.diskFreeGB < 50 || (load && load !== 'ok')
    return node(name, {
      id: 'h' + name, data: { host: name }, contextValue: 'machine', iconPath: tight ? icon('warning', 'list.warningForeground') : icon('pass', 'testing.iconPassed'), description: i.chip.replace('Apple ', ''), shut: !tight,
      kids: [
        ...machine(name, i),
        ...i.agents.map(a => {
          const who = chat.links.get(name)?.accounts[a], d = { host: name, agent: a }, signed = who?.in
          return node(AGENTS[a], {
            id: `account${name}${a}`, data: d, contextValue: `account ${signed ? 'signedin' : 'signedout'}`,
            iconPath: who && !who.in ? icon('warning', 'list.warningForeground') : icon('account'),
            description: !who ? '' : signed ? tr('{0} · click to switch', who.who || tr('signed in')) : tr('not signed in, click to sign in'),
            tooltip: signed ? tr('Signed in as {0} on {1}.\nClick to switch account or re-login.', who.who || tr('unknown'), name) : tr('Sign in to {0} on {1}.', AGENTS[a], name),
            command: { command: signed ? 'idev.switchAccount' : 'idev.signIn', title: '', arguments: [{ data: d }] },
          })
        }),
      ],
    })
  })],
}

// ---------------------------------------------------------------- chọn và làm

async function pickProject(n, title, ask = false) { // ask: luôn hỏi, không lấy dự án của tab đang mở
  if (n?.data?.path) return n.data
  const t = chat.current()
  if (t && !ask) return { ...t, name: t.project, branch: projects().find(p => p.host === t.host && p.path === t.path)?.branch }
  if (!hosts.length) await refresh()
  const here = vscode.window.activeTextEditor?.document.uri.path || ''
  const list = projects().sort((a, b) => here.startsWith(b.path + '/') - here.startsWith(a.path + '/') || b.booked - a.booked)
  return (await vscode.window.showQuickPick(list.map(p => ({ label: p.name, description: [p.host, p.branch].filter(Boolean).join(' · '), p })), { title, placeHolder: tr('Project') }))?.p
}

const pickHost = async (title, away) => {
  const up = hosts.filter(h => h.info.ok && !(away && h.self))
  return up.length < 2 ? up[0]?.name : (await vscode.window.showQuickPick(up.map(h => ({ label: h.name, description: tr('{0}{1}, {2} GB free', h.self ? tr('this computer, ') : '', h.info.chip.replace('Apple ', ''), h.info.diskFreeGB) })), { title: title || tr('On Which Mac?'), ignoreFocusOut: true }))?.label
}

const askName = (title, value = '') => vscode.window.showInputBox({ title, value, ignoreFocusOut: true, validateInput: x => /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(x) ? '' : tr('Letters without accents, digits, . _ - only') })

async function pickFolder(host) { // duyệt thư mục trên máy từ xa
  let path = ''
  for (;;) {
    const got = JSON.parse(await idev(['project', '-H', host, 'folders', path])), up = got.path.replace(/\/[^/]+$/, '') || '/'
    const x = await vscode.window.showQuickPick([
      { label: tr('$(check) Attach {0}', got.path.split('/').pop()), take: got.path }, { label: '$(arrow-up) ..', go: up }, { label: '', kind: vscode.QuickPickItemKind.Separator },
      ...got.folders.map(f => ({ label: `$(${f.git ? 'repo' : 'folder'}) ${f.name}`, go: `${got.path.replace(/\/$/, '')}/${f.name}` })),
    ], { title: `${host}: ${got.path}`, placeHolder: tr('Open a folder, then choose Attach'), ignoreFocusOut: true })
    if (!x) return
    if (x.take) return x.take
    path = x.go
  }
}

// Nhóm thuộc về một máy. Sửa thì vẽ ngay, ghi danh bạ ở mọi máy sau; hỏng thì đọc lại bản thật.
async function regroup(next, host, what, ...args) {
  groups = next; changed.fire()
  try { await idev(['project', '-H', host, what, ...args]) } finally { await refresh() }
}
const isGroup = (host, name) => g => g.host === host && g.name === name
const without = names => groups.map(g => ({ ...g, names: g.names.filter(n => !names.includes(n)) }))
const askGroup = (host, title, value = '') => vscode.window.showInputBox({ title, value, placeHolder: tr('Any name, for example a product or a client'), ignoreFocusOut: true, validateInput: x => !x.trim() || x.includes('=') || x.length > 60 ? tr('1 to 60 characters, without =') : x.trim() !== value && groups.some(isGroup(host, x.trim())) ? tr('{0} already has that group', host) : '' }).then(x => x?.trim())
const stays = (p, host) => void vscode.window.showInformationMessage(tr('{0} is on {1}. Groups on {2} only hold its own projects, and dragging does not move files between hosts.', p.name, place(p), host))

async function into(host, group, items, before) { // before: tên dự án đứng ngay sau chỗ thả
  const away = items.find(p => place(p) !== host); if (away) return stays(away, host)
  const names = []
  for (const p of items) {
    let name = p.name
    if (!p.booked) { name = await nameFor(p.path); if (!name) continue; await idev(['project', '-H', host, 'attach', p.path, name]) }
    names.push(name)
  }
  if (!names.length || names.includes(before)) return
  const next = without(names), g = next.find(isGroup(host, group)) || next[next.push({ host, name: group, names: [] }) - 1], i = g.names.indexOf(before)
  g.names.splice(i < 0 ? g.names.length : i, 0, ...names)
  await regroup(next, host, 'group', group, ...names, ...(before ? ['--before', before] : []))
}

const MIME = 'application/vnd.code.tree.idev.sessions'
const drag = {
  dragMimeTypes: [MIME], dropMimeTypes: [MIME],
  handleDrag(nodes, data) { const got = nodes.filter(n => /^(project (attached|loose|lent)|group)/.test(n.contextValue || '')).map(n => n.data); if (got.length) data.set(MIME, new vscode.DataTransferItem(got)) },
  async handleDrop(target, data) {
    try {
      const got = data.get(MIME)?.value, to = target?.data; if (!Array.isArray(got) || !to?.host) return
      // Thả lên một dòng con (Plan, Sessions…) thì coi như thả lên dự án chứa nó.
      const on = to.path || to.root ? projects().find(p => p.host === to.host && p.path === (to.path || to.root)) : null, t = { ...to, host: place(on || to) }
      const home = on && inGroup(on) ? groups.find(g => g.names.includes(on.name)).name : t.group || ''
      if (got[0].group) {
        const { host, group } = got[0]; if (host !== t.host) return stays({ name: group, host }, t.host)
        if (home === group) return
        const mine = groups.find(isGroup(host, group)), next = groups.filter(g => g !== mine), i = next.findIndex(isGroup(host, home))
        next.splice(i < 0 ? next.length : i, 0, mine)
        return await regroup(next, host, 'group-move', group, ...(home ? [home] : []))
      }
      const items = got.filter(p => p.path), away = items.find(p => place(p) !== t.host)
      if (away) return stays(away, t.host)
      if (home) return await into(t.host, home, items, on?.name)
      const fresh = items.filter(p => !p.booked)
      if (!t.loose && !on && fresh.length === items.length) return await attachAll(fresh) // kéo repo từ Others lên tên máy
      const inside = items.filter(inGroup)
      if (inside.length) return await regroup(without(inside.map(p => p.name)), t.host, 'ungroup', ...inside.map(p => p.name))
      if (on && !items.some(p => p.path === on.path)) { // thả dự án này lên dự án kia: lập nhóm mới gồm cả hai
        const name = await askGroup(t.host, tr('New Group with {0}', [on, ...items].map(p => p.name).join(', ')))
        if (name) await into(t.host, name, [on, ...items])
      }
    } catch (e) { out.appendLine(e.stack || String(e)); vscode.window.showErrorMessage('iDev: ' + e.message) }
  },
}

const plain = path => path.split('/').pop().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^[^a-z0-9]+|-+$/g, '')
const nameFor = path => askName(tr('Project Name in iDev'), plain(path))

async function attach(host, path, name) {
  name ||= await nameFor(path); if (!name) return
  await idev(['project', '-H', host, 'attach', path, name]); await refresh()
}

async function attachAll(some) { // không hỏi tên từng cái: lấy tên thư mục, trùng thì thêm tên máy
  const used = new Set(projects().filter(p => p.booked).map(p => p.name))
  await wait(tr('Adding {0} projects…', some.length), async () => {
    for (const p of some) {
      let name = plain(p.path) || 'project'; if (used.has(name)) name += '-' + p.host
      for (let i = 2; used.has(name); i++) name = name.replace(/(-\d+)?$/, '-' + i)
      used.add(name); await idev(['project', '-H', p.host, 'attach', p.path, name])
    }
  }).finally(refresh)
}

const pickAgent = async (title, not, writes = false) => (await vscode.window.showQuickPick(
  Object.entries(AGENTS).filter(([k]) => k !== not).map(([k, label]) => ({ label, k, description: writes && k === 'agy' ? tr('edits files only, cannot run commands') : '' })), { title }))?.k

// VS Code tự đóng terminal khi lệnh thoát với mã 0, nên lệnh chạy một lần phải dừng lại cho người dùng đọc.
const HOLD = '"$0" "$@"; rc=$?; print; if (( rc )); then print -n "✗ Failed, exit $rc."; else print -n "✓ Done."; fi; print -n " Press any key to close."; read -sk1; exit 0'
const HOLD_SH = '"${IDEV_BIN:-$HOME/.idev/bin/idev}" "$@"; rc=$?; echo; if [ "$rc" -ne 0 ]; then printf "✗ Failed, exit %d." "$rc"; else printf "✓ Done."; fi; printf " Press Enter to close."; read -r _; exit 0'

function terminal(name, args, hold = false) {
  // cwd kiểu file: để terminal chạy ở máy đang ngồi, kể cả trong cửa sổ remote.
  const spec = invokeSpec(args)
  let shellPath = spec.bin, shellArgs = spec.args
  if (spec.viaWsl) {
    shellPath = 'wsl.exe'
    shellArgs = [...(spec.distro ? ['-d', spec.distro] : []), '--', 'bash', '-lc', hold ? HOLD_SH : 'exec "${IDEV_BIN:-$HOME/.idev/bin/idev}" "$@"', '_', ...args]
  } else if (IS_WIN) {
    shellPath = hold ? 'powershell.exe' : spec.bin
    shellArgs = hold ? ['-NoLogo', '-NoExit', '-Command', '&', spec.bin, ...args] : args
  } else if (hold) {
    const useZsh = IS_MAC && fs.existsSync('/bin/zsh')
    shellPath = useZsh ? '/bin/zsh' : (process.env.SHELL || '/bin/bash')
    shellArgs = useZsh ? ['-fc', HOLD, spec.bin, ...args] : ['-lc', '"$0" "$@"; rc=$?; echo; if [ "$rc" -ne 0 ]; then printf "✗ Failed, exit %d." "$rc"; else printf "✓ Done."; fi; printf " Press Enter to close."; read -r _; exit 0', spec.bin, ...args]
  }
  const t = vscode.window.createTerminal({ name, shellPath, shellArgs, cwd: vscode.Uri.file(os.homedir()), iconPath: icon('server') })
  t.show()
}

async function pageRaw(name, text, language = 'markdown') {
  const uri = vscode.Uri.from({ scheme: 'idev', path: '/' + name })
  pages.set(uri.toString(), text)
  pageChanged.fire(uri)
  const doc = await vscode.workspace.openTextDocument(uri)
  await vscode.languages.setTextDocumentLanguage(doc, language)
  if (language === 'markdown') await vscode.commands.executeCommand('markdown.showPreview', uri)
  else await vscode.window.showTextDocument(doc, { preview: true })
}
async function page(name, text, language = 'markdown', project = null) {
  if (language === 'markdown') return report.open(name, text, project)
  return pageRaw(name, text, language)
}

const wait = (title, work) => vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title }, work)
const show = async t => task.open(t)
const facts = async t => JSON.parse(await idev(at('show', t, t.id, '--json')))
async function stake(t, i) { // true: xem tiếp được
  if (i.risk !== 'high' || i.stake) return true
  const text = (await vscode.window.showInputBox({ title: tr('High Risk: If This Change Is Wrong, What Breaks?'), prompt: tr('Say it before you see the review. Touches {0}', i.why.slice(0, 3).join(', ')), ignoreFocusOut: true }) || '').trim().replace(/^-+/, '')
  if (text) await idev(at('risk', t, t.id, text))
  return !!text
}

// Chuyển dự án sang máy khác hay đưa về. Tab chat đang mở đi theo, kể cả khi lệnh báo lỗi sau lúc đã chuyển xong (chưa dọn được máy kia).
async function move(p, title, args) {
  const open = [...chat.tabs.values()].filter(t => t.host === p.host && t.c.path === p.path)
  try {
    const text = await wait(title, () => idev(args)), notes = text.split('\n').filter(l => l.startsWith('- '))
    vscode.window.showInformationMessage(text.split('\n')[0], ...(notes.length ? [tr('Details')] : [])).then(x => x && page(`${p.name}.md`, text))
  } catch (e) { out.appendLine(e.message); throw new Error(e.message.split(/^idev: /m).pop().trim()) } finally { // trước lời báo lỗi là các dòng tiến độ
    await refresh()
    const now = projects().find(q => q.booked && q.name === p.name)
    if (now && now.host !== p.host) for (const t of open) { const id = t.c.id; t.panel.dispose(); if (await until(() => chat.chats().some(c => c.host === now.host && c.id === id))) chat.open(now.host, id) }
  }
}
async function until(f, ms = 8000) { for (const end = Date.now() + ms; Date.now() < end; await new Promise(r => setTimeout(r, 200))) if (f()) return true; return false }

const DO = {
  refresh,
  newSession: async n => {
    const p = await pickProject(n, tr('New Session: Project'), true); if (!p) return
    const a = await pickAgent(tr('New Session in {0}', p.name)); if (a) await chat.create(p, a)
  },
  newClaude: async n => { const p = await pickProject(n, tr('New Session: Project'), true); if (p) await chat.create(p, 'claude') },
  newAgy: async n => { const p = await pickProject(n, tr('New Session: Project'), true); if (p) await chat.create(p, 'agy') },
  openSession: async n => {
    if (n?.data) return chat.open(n.data.host, n.data.id)
    const x = await vscode.window.showQuickPick(chat.chats().sort((a, b) => !!b.star - !!a.star || b.updated - a.updated).map(c => ({ label: `${c.star ? '$(star-full) ' : ''}${c.title}`, description: `${c.project} · ${AGENTS[c.agent]} · ${c.state === 'idle' ? ago(c.updated) : c.state}`, c })), { title: tr('Go to Session'), matchOnDescription: true })
    if (x) chat.open(x.c.host, x.c.id)
  },
  earlier: async n => {
    const p = await pickProject(n, tr('Earlier Sessions')); if (!p) return
    const a = await pickAgent(tr('Earlier Sessions in {0}', p.name)); if (a) await chat.earlier(p, a)
  },
  renameSession: async n => { const c = n.data, title = await vscode.window.showInputBox({ title: tr('Rename Session'), value: c.title }); if (title) await chat.link(c.host).ask('rename', { chat: c.id, title }) },
  star: n => chat.star(n.data.host, n.data.id, true),
  unstar: n => chat.star(n.data.host, n.data.id, false),
  stopSession: n => chat.link(n.data.host).ask('cancel', { chat: n.data.id }),
  removeSession: async n => { const c = n.data; await chat.link(c.host).ask('remove', { chat: c.id }); chat.tabs.get(c.host + c.id)?.panel.dispose(); vscode.window.setStatusBarMessage(tr('Removed. Reopen it any time with Earlier Sessions.'), 6000) },
  addProject: async n => {
    const how = await vscode.window.showQuickPick([
      { label: tr('$(new-folder) New Empty Project'), k: 'new' }, { label: tr('$(repo-clone) Clone from Git'), k: 'clone' },
      { label: tr('$(folder-library) Attach a Folder Already There'), k: 'attach' }, { label: tr('$(cloud-upload) Copy a Folder from This Computer to a Host'), k: 'push' },
    ], { title: tr('Add Project'), ignoreFocusOut: true }); if (!how) return
    const away = how.k === 'push', mine = hosts.find(h => h.name === n?.data?.host), host = mine && !(away && mine.self) ? mine.name : await pickHost('', away); if (!host) return
    if (how.k === 'attach') { const path = await pickFolder(host); if (path) await attach(host, path); return }
    if (how.k === 'push') {
      const from = (await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false, openLabel: tr('Copy to {0}', host), defaultUri: vscode.Uri.file(os.homedir()) }))?.[0]; if (!from) return
      const name = await nameFor(from.fsPath); if (!name) return  // hỏi trước: chép có thể lâu
      await wait(tr('Copying to {0}… The original stays here.', host), () => idev(['push', '-H', host, from.fsPath]))
      return attach(host, `${hosts.find(h => h.name === host).root}/${from.fsPath.split('/').pop()}`, name)
    }
    const url = how.k === 'clone' ? await vscode.window.showInputBox({ title: tr('Clone to {0}', host), placeHolder: 'https://github.com/owner/repo.git', ignoreFocusOut: true }) : ''; if (url === undefined || (how.k === 'clone' && !url)) return
    const name = await askName(how.k === 'clone' ? tr('Project Name') : tr('New Project on {0}', host), url.replace(/\/$/, '').split(/[/:]/).pop().replace(/\.git$/, '')); if (!name) return
    await wait(how.k === 'clone' ? tr('Cloning…') : tr('Creating…'), () => idev(['project', '-H', host, how.k, ...(how.k === 'clone' ? [url, name] : [name])]))
    await refresh()
  },
  attach: async (n, all) => {
    const some = (all?.length > 1 ? all : [n]).filter(x => x.contextValue === 'project loose').map(x => x.data)
    return some.length > 1 ? attachAll(some) : attach(n.data.host, n.data.path)
  },
  attachMany: async n => { // bảng tích chọn
    const host = n?.data?.host || await pickHost(); if (!host) return
    const loose = projects().filter(p => p.host === host && !p.booked && !(p.of && projects().some(q => q.host === host && q.path === p.of))); if (!loose.length) return void vscode.window.showInformationMessage(tr('Every git repo in {0} on {1} is already in iDev. For any other folder: Add Project, Attach.', hosts.find(h => h.name === host).root, host))
    const got = await vscode.window.showQuickPick(loose.map(p => ({ label: p.name, description: p.branch, picked: true, p })), { canPickMany: true, ignoreFocusOut: true, title: tr('Add Repos on {0} to iDev', host), placeHolder: tr('Tick the ones you work on. Files are not touched.') })
    if (got?.length) await attachAll(got.map(x => x.p))
  },
  detach: async n => { await idev(['project', 'detach', n.data.name]); await refresh(); vscode.window.setStatusBarMessage(tr('Detached {0}. Its files are untouched; find it under Others.', n.data.name), 8000) },
  renameProject: async n => { const name = await askName(tr('Rename Project in iDev (the folder keeps its name)'), n.data.name); if (name && name !== n.data.name) { await idev(['project', 'rename', n.data.name, name]); await refresh() } },
  newGroup: async (n, all) => {
    const items = picked(n, all), host = (n?.data && place(n.data)) || await pickHost(tr('New Group on Which Host?')); if (!host) return
    const name = await askGroup(host, items.length ? tr('New Group with {0}', items.map(p => p.name).join(', ')) : tr('New Group on {0}', host)); if (!name) return
    return items.length ? into(host, name, items) : regroup([...groups, { host, name, names: [] }], host, 'group', name)
  },
  moveToGroup: async (n, all) => {
    const items = picked(n, all), host = place(n.data)
    const x = await vscode.window.showQuickPick([...groups.filter(g => g.host === host).map(g => ({ label: g.name, description: `${g.names.length}`, g: g.name })), { label: tr('$(add) New Group…'), make: true }, ...(items.some(inGroup) ? [{ label: tr('$(close) No Group') }] : [])], { title: tr('Move {0} To', items.map(p => p.name).join(', ')) }); if (!x) return
    if (!x.g && !x.make) { const names = items.filter(inGroup).map(p => p.name); return regroup(without(names), host, 'ungroup', ...names) }
    const name = x.g || await askGroup(host, tr('New Group on {0}', host)); if (name) await into(host, name, items)
  },
  renameGroup: async n => { const { host, group } = n.data, name = await askGroup(host, tr('Rename Group'), group); if (!name || name === group) return; const c = chat.colors(host)[`group:${group}`]; await regroup(groups.map(g => isGroup(host, group)(g) ? { ...g, name } : g), host, 'group-rename', group, name); if (c) { await chat.color(host, [`group:${name}`], c); await chat.color(host, [`group:${group}`], '') } },
  removeGroup: async n => { const { host, group } = n.data; await regroup(groups.filter(g => !isGroup(host, group)(g)), host, 'group-drop', group); if (chat.colors(host)[`group:${group}`]) await chat.color(host, [`group:${group}`], ''); vscode.window.setStatusBarMessage(tr('Removed the group {0}. Its projects are still on {1}.', group, host), 8000) },
  rename: n => { // F2
    const x = n || views['idev.sessions'].selection[0], k = x?.contextValue || ''
    return k === 'group' ? DO.renameGroup(x) : k === 'project attached' ? DO.renameProject(x) : k.startsWith('chat') ? DO.renameSession(x) : undefined
  },
  lend: async n => {
    const p = n.data, free = h => chat.links.get(h.name)?.load?.free ?? h.info.memFree, up = hosts.filter(h => h.info.ok && h.name !== p.host).sort((a, b) => b.info.memGB * free(b) - a.info.memGB * free(a))
    if (!up.length) return void vscode.window.showInformationMessage(tr('There is no other host to work on right now. Add one, or check that it is awake.'))
    const to = (await vscode.window.showQuickPick(up.map(h => ({ label: h.name, description: h.info.chip.replace('Apple ', ''), detail: tr('{0} GB memory, {1}% free. CPU {2}% busy. {3} GB disk free.', h.info.memGB, Math.round(free(h)), Math.round(h.info.load / h.info.cores * 100), h.info.diskFreeGB) })), { title: tr('Work on {0} Where, for a While?', p.name), placeHolder: tr('It still belongs to {0}', p.host), ignoreFocusOut: true }))?.label; if (!to) return
    const go = tr('Work on {0}', to)
    if (await vscode.window.showWarningMessage(tr('Let {0} work on {1} for a while?', p.name, to), { modal: true, detail: [
      tr('Files, Git history, sessions and tasks are copied to {0}, also files outside Git such as .env. From then on everything runs there.', to),
      tr('{0} keeps its copy, locked for agents, until you choose Bring Back. New work is only on {1} until then.', p.host, to),
      tr('Packages such as node_modules are not copied. Install them again there.'), tr('Close editor windows on {0} first: what you save there would not go along.', p.name),
    ].join('\n\n') }, go) !== go) return
    await move(p, tr('Moving {0} to {1} for a while…', p.name, to), ['lend', p.name, to])
  },
  bringBack: async n => {
    const p = n.data, home = tr('Bring Back to {0}', p.home), save = tr('Only Save Files on {0}', p.home)
    await refresh()
    if (!hosts.find(h => h.name === p.host)?.info.ok) {
      const go = tr('Go On without It')
      if (await vscode.window.showWarningMessage(tr('{0} cannot be reached', p.host), { modal: true, detail: tr('The newest work of {0} is there. Wake that host and try again. You can also go on with the version on {1}, from when it was lent or last saved. What is on {2} stays there, and you would have to bring it over yourself.', p.name, p.home, p.host) }, go) === go) await move(p, tr('Going back to {0}…', p.home), ['back', p.name, '--abandon'])
      return
    }
    const x = await vscode.window.showInformationMessage(tr('Bring {0} back to {1}?', p.name, p.home), { modal: true, detail: [
      tr('Everything done on {0} comes home and is compared by checksum. Then the copy there is deleted, along with its sessions.', p.host),
      tr('Dev servers and terminals of this project on {0} are stopped.', p.host), tr('Or only save files and Git history at home now, and keep working on {0}.', p.host),
    ].join('\n\n') }, home, save); if (!x) return
    const args = ['back', p.name, ...(x === save ? ['--keep'] : [])], title = x === save ? tr('Saving {0} on {1}…', p.name, p.home) : tr('Bringing {0} back to {1}…', p.name, p.home)
    try { await move(p, title, args) } catch (e) {
      const clash = /changed both on[^]*/.exec(e.message); if (!clash) throw e
      const mine = tr('Use the Ones from {0}', p.host)
      if (await vscode.window.showWarningMessage(tr('{0} was changed in both places', p.name), { modal: true, detail: [clash[0].split('\n').filter(l => /^  /.test(l)).map(l => l.trim()).join('\n'), tr('Nothing was moved yet. If you use the ones from {0}, those from {1} are set aside there in ~/.idev/lent, not deleted.', p.host, p.home)].join('\n\n') }, mine) === mine) await move(p, title, [...args, '--force'])
    }
  },
  cleanUpLent: async n => { await wait(tr('Cleaning up {0}…', n.data.guest), () => idev(['back', n.data.name])).finally(refresh); vscode.window.setStatusBarMessage(tr('{0} is clean again.', n.data.guest), 8000) },
  removeProject: async n => {
    const p = n.data, i = JSON.parse(await wait(tr('Checking {0}…', p.name), () => idev(['project', '-H', p.host, 'info', p.name])))
    if (i.running.length) throw new Error(tr('An agent is still working in {0}: {1}. Stop it first.', p.name, i.running[0]))
    const lose = [
      i.git ? '' : tr('It is not in git, so there is no other copy that iDev knows of.'), i.changed ? tr('{0} uncommitted files.', i.changed) : '',
      i.git && !i.remote ? tr('It has no Git remote: this may be the only copy.') : i.unpushed ? tr('{0} commits are not pushed.', i.unpushed) : '',
      i.tasks?.length ? tr('{0} agent branches are not merged.', i.tasks.length) : '', i.processes.length ? tr('Still in use by {0}.', i.processes.join(', ')) : '',
    ].filter(Boolean)
    if (await vscode.window.showWarningMessage(tr('Move {0} to the Trash on {1}?', p.name, p.host), { modal: true, detail: [i.path, ...lose, tr('You can restore it from the Trash on that host. To only hide it here, use Take Out of iDev.')].join('\n') }, tr('Move to Trash')) !== tr('Move to Trash')) return
    await wait(tr('Removing {0}…', p.name), () => idev(['project', '-H', p.host, 'remove', p.name, '--yes']))
    for (const c of chat.chats().filter(c => c.host === p.host && c.path === p.path)) await DO.removeSession({ data: c })
    await refresh()
  },
  signIn: async n => {
    const host = n?.data?.host || await pickHost(tr('Sign In on Which Host?')); if (!host) return
    const a = n?.data?.agent || await pickAgent(tr('Sign In on {0}', host)); if (!a) return
    const who = chat.links.get(host)?.accounts[a]
    if (who?.in) {
      const choice = await vscode.window.showQuickPick([
        { label: tr('$(arrow-swap) Switch Account (Sign Out First)'), description: tr('currently {0}', who.who || tr('signed in')), sw: true },
        { label: tr('$(refresh) Sign In Again'), description: tr('re-authenticate without signing out first'), sw: false },
      ], { title: tr('{0} on {1}', AGENTS[a], host) })
      if (!choice) return
      const d = await chat.signIn(host, a, { switchAccount: choice.sw })
      if (d?.ok) { quota = null; readQuota(true) }
      return d
    }
    const d = await chat.signIn(host, a)
    if (d?.ok) { quota = null; readQuota(true) }
    return d
  },
  switchAccount: async n => {
    const host = n?.data?.host || await pickHost(tr('Switch Account on Which Host?')); if (!host) return
    const a = n?.data?.agent || await pickAgent(tr('Switch {0} Account', host)); if (!a) return
    const who = chat.links.get(host)?.accounts[a]
    const detail = [
      who?.in ? tr('Currently signed in as {0} on {1}.', who.who || tr('unknown'), host) : tr('Not currently signed in on {0}.', host),
      tr('This signs out first and opens the sign-in page in your browser (remote OAuth callback is forwarded automatically).'),
      tr('Tip: if your browser auto-picks the old account, switch it on the sign-in page or use a private window.'),
    ].join('\n')
    const act = who?.in ? tr('Switch Account') : tr('Sign In')
    if (await vscode.window.showWarningMessage(who?.in ? tr('Switch Account for {0} on {1}?', AGENTS[a], host) : tr('Sign In for {0} on {1}?', AGENTS[a], host), { modal: true, detail }, act) !== act) return
    const d = await chat.signIn(host, a, { switchAccount: !!who?.in })
    if (d?.ok) { quota = null; readQuota(true) }
    return d
  },
  signOut: async n => {
    const host = n?.data?.host || await pickHost(tr('Sign Out on Which Host?')); if (!host) return
    const a = n?.data?.agent || await pickAgent(tr('Sign Out on {0}', host)); if (!a) return
    const who = chat.links.get(host)?.accounts[a]
    if (await vscode.window.showWarningMessage(tr('Sign out of {0} on {1}?', AGENTS[a], host), { modal: true, detail: tr('{0}Any running {1} sessions must be stopped first.', who?.who ? tr('Account: {0}\n', who.who) : '', AGENTS[a]) }, tr('Sign Out')) !== tr('Sign Out')) return
    await wait(tr('Signing out of {0} on {1}…', AGENTS[a], host), () => chat.signOut(host, a))
    quota = null; readQuota(true)
  },
  freeMemory: async n => {
    const host = n?.data?.host || await pickHost(); if (!host) return
    const l = chat.link(host), u = await wait(tr('Measuring memory on {0}…', host), () => l.measure(0))
    if (!u.items.length) return vscode.window.showInformationMessage(tr('Nothing on {0} that iDev can safely stop. Largest: {1}.', host, u.groups.slice(0, 3).map(g => `${g.name} ${gb(g.mem)}`).join(', ')))
    const got = await vscode.window.showQuickPick(u.items.map(i => ({ label: heard(i.title), description: i.mem ? gb(i.mem) : '', detail: heard(i.about), picked: i.safe, i })), {
      canPickMany: true, ignoreFocusOut: true, title: tr('Free Up Memory on {0}: {1}% free, swap {2} GB', host, u.free, u.swap), placeHolder: tr('Tick what to stop. Background services are never listed here.'),
    })
    if (!got?.length) return
    const done = await wait(tr('Freeing memory on {0}…', host), () => l.ask('release', { items: got.map(x => x.i.id) }))
    await new Promise(r => setTimeout(r, 1500))
    const after = await l.measure(0).catch(() => null), bad = done.filter(d => !d.ok)
    if (after) vscode.window.showInformationMessage(tr('{0}: memory {1}% → {2}% free, swap {3} → {4} GB.', host, u.free, after.free, u.swap, after.swap))
    if (bad.length) vscode.window.showWarningMessage(tr('Not stopped on {0}: {1}', host, bad.map(d => `${heard(d.title)} (${heard(d.why)})`).join('; ')))
    refresh()
    return done
  },
  freeDisk: async n => {
    const host = n?.data?.host || await pickHost(); if (!host) return
    const l = chat.link(host), d = await wait(tr('Measuring caches on {0}…', host), () => l.ask('disk')), keep = d.keep.map(k => `${k.title} ${gb(k.size)}`).join(', ')
    if (!d.items.length) return vscode.window.showInformationMessage(tr('No caches worth deleting on {0}.{1}', host, keep ? tr(' Not touched: {0}.', keep) : ''))
    const got = await vscode.window.showQuickPick(d.items.map(i => ({ label: i.title, description: gb(i.size), detail: heard(i.about), i })), { canPickMany: true, ignoreFocusOut: true, title: tr('Free Up Disk on {0}: {1} free', host, gb(d.free)), placeHolder: keep ? tr('Caches only. Not touched: {0}', keep) : tr('Caches only') })
    if (!got?.length) return
    if (await vscode.window.showWarningMessage(tr('Delete {0} of caches on {1}?', gb(got.reduce((s, x) => s + x.i.size, 0)), host), { modal: true, detail: tr('{0}\nThey do not go to the Trash.', got.map(x => `${x.label}: ${heard(x.i.about)}`).join('\n')) }, tr('Delete')) !== tr('Delete')) return
    const done = await wait(tr('Deleting caches on {0}…', host), () => l.ask('clean', { items: got.map(x => x.i.id) })), bad = done.filter(x => !x.ok)
    if (bad.length) vscode.window.showWarningMessage(tr('Not deleted on {0}: {1}', host, bad.map(x => `${x.title} (${x.why})`).join('; ')))
    else vscode.window.showInformationMessage(tr('Caches deleted on {0}.', host))
    refresh()
    return done
  },
  browse: n => chat.browse(n.data.host, `http://localhost:${n.data.port}`),
  openAll: () => idev(['open']),
  open: async n => { const p = await pickProject(n, tr('Open Project')); if (p) await go(p, true) },
  switch: async n => { const p = await pickProject(n, tr('Switch This Window To'), true); if (p) await go(p, false) },
  shell: async n => { const p = await pickProject(n, tr('Open Terminal')); if (p) terminal(p.name, at('sh', p)) },
  settings: () => vscode.commands.executeCommand('workbench.action.openSettings', '@ext:SteveVU.idev'),
  doctor: () => terminal('iDev', ['doctor'], true),
  run: async n => {
    const p = await pickProject(n, tr('Run Command')); if (!p) return
    const cmd = await vscode.window.showInputBox({ title: tr('Run on {0} in {1}', p.host, p.name), placeHolder: tr('make test') })
    if (cmd) terminal(`${p.name}: ${cmd}`, at('run', p, '--', cmd), true)
  },
  port: async n => {
    const p = await pickProject(n, tr('Forward Port')); if (!p) return
    const v = await vscode.window.showInputBox({ title: tr('Port of {0} on {1}', p.name, p.host), placeHolder: '3000', validateInput: x => /^\d{1,5}( \d{1,5})*$/.test(x) ? '' : tr('Enter port numbers separated by spaces') })
    if (v) terminal(`port ${v}`, at('port', p, ...v.split(' ')), true)
  },
  ask: async n => {
    const p = await pickProject(n, tr('Ask Agent')); if (!p) return
    const a = await pickAgent(tr('Ask Which Agent?')); if (!a) return
    const q = await vscode.window.showInputBox({ title: tr('Ask {0} about {1}', AGENTS[a], p.name), prompt: tr('Read-only: the agent changes nothing.'), ignoreFocusOut: true }); if (!q) return
    await wait(tr('{0} is reading {1}…', AGENTS[a], p.name), async () => page(`${p.name} ask ${a}.md`, `**${q}**\n\n${await idev(at('ask', p, a, '-'), q)}`, 'markdown', p))
  },
  task: async n => {
    const p = await pickProject(n, tr('New Task')); if (!p) return
    if (!p.branch) throw new Error(tr('{0} is not a git repo. Tasks need git to work on their own branch.', p.name))
    const a = await pickAgent(tr('New Task: Which Agent?'), '', true); if (!a) return
    const text = await vscode.window.showInputBox({ title: tr('New Task for {0} in {1}', AGENTS[a], p.name), prompt: tr('Goal, definition of done, related files. The agent works on its own branch.'), ignoreFocusOut: true }); if (!text) return
    const check = await vscode.window.showInputBox({ title: tr('Check Command When Done (optional)'), placeHolder: tr('make test'), ignoreFocusOut: true }); if (check === undefined) return
    await wait(tr('Starting task…'), () => idev(at('task', p, a, ...(check ? ['--check', check] : []), '-'), text))
    await refresh()
  },
  show: n => show(n.data),
  dashboard: () => { readQuota(); dashboard.open() },
  refreshQuotas: () => { quota = null; agyQuota = null; readQuota(true); vscode.window.setStatusBarMessage(tr('Refreshing AI quotas…'), 4000) },
  cost: n => { const p = n?.data?.path && projects().find(p => p.host === n.data.host && p.path === n.data.path); return cost.open(p) },
  audit: n => audit.open(n?.data?.path && projects().find(p => p.host === n.data.host && p.path === n.data.path)),
  plan: async n => { const t = n?.data, p = t?.root ? projects().find(p => p.host === t.host && p.path === t.root) || { host: t.host, name: t.call, path: t.root } : await pickProject(n, tr('Plan')); if (p) plan.open(p, t?.root && t.plan ? `${t.plan.file}#${t.plan.key}` : '') },
  diff: async n => page(`${n.data.id}.diff`, await idev(at('diff', n.data, n.data.id, ...(n.data.write ? ['--seen'] : []))) || tr('No changes.'), 'diff'),
  review: async n => {
    const t = n.data, a = await pickAgent(tr('Review with Which Agent?'), t.agent); if (!a) return
    if (!await stake(t, await facts(t))) return
    const p = projects().find(p => p.host === t.host && p.path === t.root) || { host: t.host, name: t.call || t.project, path: t.root }
    await wait(tr('{0} is reviewing…', AGENTS[a]), async () => page(`Review ${t.id}.md`, await idev(at('review', t, a, t.id)), 'markdown', p))
    await refresh()
  },
  reply: async n => {
    const t = n.data, text = await vscode.window.showInputBox({ title: tr('Reply to {0}', AGENTS[t.agent]), prompt: t.title, ignoreFocusOut: true }); if (!text) return
    await wait(tr('Sending to {0}…', AGENTS[t.agent]), () => idev(at('reply', t, t.id, '-'), text))
    await refresh()
    if (!t.write) await show(t)
  },
  stop: async n => { await idev(at('stop', n.data, n.data.id)); await refresh() },
  check: async n => {
    const t = n.data, command = t.check ? '' : await vscode.window.showInputBox({ title: tr('Check Command'), prompt: tr("This task has none yet. It runs in the task's own folder."), placeHolder: tr('make test'), ignoreFocusOut: true })
    if (!t.check && !command) return
    try { await wait(tr('Checking {0}…', t.title), () => idev(at('check', t, t.id, ...(command ? [command] : [])))) } catch (e) {
      seen?.delete(t.host + t.id); await refresh()
      if (!e.text?.trim()) throw e // chưa chạy được lệnh kiểm: xung đột, worktree còn dở…
      if (await vscode.window.showWarningMessage(`${t.title}: ${e.message.replace(/^idev: failed: /, '')}`, tr('Show')) === tr('Show')) await show(t)
      return
    }
    seen?.delete(t.host + t.id); await refresh() // đã báo ở đây, khỏi báo lần nữa
    for (;;) {
      const next = await vscode.window.showInformationMessage(tr('Check passed on the newest code. {0}', t.title), tr('View Changes'), tr('Merge'))
      if (next === tr('Merge')) return DO.merge(n)
      if (next !== tr('View Changes')) return
      await DO.diff(n)
    }
  },
  merge: async n => {
    const t = n.data, i = await facts(t)
    if (i.reviews?.length && !await stake(t, i)) return
    const what = [t.title, i.files === undefined ? '' : trn(i.files, '{0} file changed.|{0} files changed.'), i.touched?.length ? tr('Tests or build files changed: {0}', i.touched.join(', ')) : '',
      i.risk === 'high' ? tr('High risk: {0}', i.why.slice(0, 5).join(', ')) : '', ...(i.warn || []).map(heard), i.reviews ? tr('Review: {0}', i.reviews[0] || tr('none yet')) : '',
      ...(i.rows || []).filter(r => r.got !== 'pass').map(r => tr('Must, {0}: {1}', r.got, r.text))].filter(Boolean).join('\n')
    if (await vscode.window.showWarningMessage(tr('Merge {0} into {1}?', t.branch, t.call), { modal: true, detail: tr('{0}\nOn conflict the merge is aborted and nothing changes. Does not push.', what) }, tr('Merge')) !== tr('Merge')) return
    try { await idev(at('merge', t, t.id)) } catch (e) {
      if (e.code !== 3) throw e // 3: chưa kiểm đạt, chỉ chủ mới được quyết gộp tiếp
      const why = e.message.split('\n').filter(l => l.startsWith('- ')).join('\n')
      const next = await vscode.window.showWarningMessage(tr('{0} is not ready to merge.', t.branch), { modal: true, detail: why }, tr('View Changes'), tr('Check Again'), tr('Merge Anyway'))
      if (next === tr('View Changes')) return DO.diff(n)
      if (next === tr('Check Again')) return DO.check(n)
      if (next !== tr('Merge Anyway')) return
      await idev(at('merge', t, t.id, '--force'))
    }
    vscode.window.showInformationMessage(tr('Merged into {0}, not pushed.', t.call)); await refresh()
  },
  drop: async n => { await idev(at('drop', n.data, n.data.id)); await refresh() },
}

function go(p, fresh) {
  const self = hosts.find(h => h.name === p.host)?.self
  if (!self && !vscode.extensions.getExtension('ms-vscode-remote.remote-ssh') && !vscode.env.remoteName) throw new Error(tr('Install the Remote - SSH extension first.'))
  const distro = (conf().get('wslDistro') || '').trim()
  const uri = self
    ? (IS_WIN && p.path.startsWith('/') && distro ? vscode.Uri.from({ scheme: 'vscode-remote', authority: `wsl+${distro}`, path: p.path }) : vscode.Uri.file(p.path))
    : vscode.Uri.from({ scheme: 'vscode-remote', authority: `ssh-remote+${p.host}`, path: p.path })
  return vscode.commands.executeCommand('vscode.openFolder', uri, { forceNewWindow: fresh, forceReuseWindow: !fresh })
}

// Cài bản mới thì cửa sổ đang mở vẫn chạy bản cũ cho tới khi nạp lại. Trả về số bản mới nếu cửa sổ này đang cũ.
function stale(at, mine) {
  try { const v = JSON.parse(fs.readFileSync(path.join(at, 'extensions.json'), 'utf8')).find(e => e.identifier.id.toLowerCase() === 'stevevu.idev')?.version; return v && v !== mine ? v : '' } catch { return '' }
}
function watchVersion(ctx) {
  const mine = ctx.extension.packageJSON.version, item = vscode.window.createStatusBarItem('idev.reload', vscode.StatusBarAlignment.Left, 49); let told = ''
  item.command = 'workbench.action.reloadWindow'; item.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground')
  const look = () => {
    const v = stale(path.dirname(ctx.extensionPath), mine); if (!v) return item.hide()
    item.text = tr('$(refresh) Reload for iDev {0}', v); item.tooltip = tr('This window still runs iDev {0}. iDev sessions keep running while it reloads.', mine); item.show()
    if (told === v) return; told = v
    vscode.window.showInformationMessage(tr('iDev {0} is installed. This window still runs {1}. iDev sessions keep running while it reloads.', v, mine), tr('Reload Window')).then(x => x && vscode.commands.executeCommand('workbench.action.reloadWindow'))
  }
  const t = setInterval(look, 20000); ctx.subscriptions.push(item, { dispose: () => clearInterval(t) }); look()
}

exports.activate = ctx => {
  out = vscode.window.createOutputChannel('iDev')
  let due
  words.activate(ctx, () => { names(); changed.fire(); paint() })
  chat.activate(ctx, { out, program, invokeSpec, rescan: refresh, pages: () => [...plan.tabs.values()].map(t => t.p.host), up: h => { plan.back(h); cost.back(h); audit.back(h) }, changed: () => { due ??= setTimeout(() => { due = undefined; changed.fire() }, 150) } })
  const snapshot = () => {
    const talks = chat.chats(), jobs = tasks(), fresh = t => Date.now() / 1000 - t.updated < 14 * 86400
    const needsYou = [
      ...talks.filter(c => c.state === 'waiting').map(c => ({ kind: 'approve', label: tr('Approve'), title: c.title, sub: `${c.project} · ${c.host} · ${AGENTS[c.agent]}`, host: c.host, id: c.id })),
      ...jobs.filter(t => t.state === 'done' && t.questions?.length && fresh(t)).map(t => ({ kind: 'task', label: tr('Answer'), title: t.questions[0], sub: `${t.call || t.project} · ${t.host} · ${t.title}`, host: t.host, id: t.id })),
      ...jobs.filter(t => t.write && !t.merged && !t.questions?.length && !['running', 'stopped'].includes(t.state) && fresh(t)).map(t => ({ kind: 'task', label: t.state === 'done' ? tr('Decide') : tr('Failed'), tone: t.state === 'done' ? 'warn' : 'bad', title: t.title, sub: `${t.call || t.project} · ${t.host} · ${AGENTS[t.agent]}`, host: t.host, id: t.id })),
    ]
    return {
      hosts: hosts.map(({ name, info: i }) => {
        const l = chat.links.get(name), now = l?.load || { state: 'ok', free: i.memFree, swap: i.swapUsedGB }
        return { name, ok: !!i.ok, chip: i.chip, memGB: i.memGB, memFree: now.free ?? i.memFree, swap: now.swap ?? i.swapUsedGB, cores: i.cores, load: i.load, diskFreeGB: i.diskFreeGB, gpu: now.gpu, loadState: now.state || 'ok' }
      }),
      quota, agyQuota, quotaBusy,
      projects: projects(),
      tasks: jobs,
      needsYou,
      chatsRunning: talks.filter(c => c.state !== 'idle').length,
    }
  }
  report.activate(ctx, { out, pageRaw, plan: plan.open })
  dashboard.activate(ctx, { out, snapshot, refresh, refreshQuotas: DO.refreshQuotas, projects, tasks, plan: plan.open, show })
  plan.activate(ctx, { out, idev, at, wait, page, show, facts, stake, tasks, run: DO, refresh, pickAgent, projects })
  task.activate(ctx, { out, idev, at, wait, page, pageRaw, facts, stake, run: DO, refresh, projects, plan: plan.open })
  cost.activate(ctx, { out, idev, missing, at, page, projects, pickAgent, plan: plan.open })
  audit.activate(ctx, { out, idev, hosts: () => hosts, refresh, problem: () => problem, missing, at, page, projects, pickAgent, plan: plan.open })
  files.activate(ctx, { out, page, projects, pickProject })
  find.activate(ctx, { out, roots: trunk, view: () => views['idev.sessions'], changed: () => changed.fire() })
  Object.assign(DO, files.DO, find.DO)
  ctx.subscriptions.push(out, changed, pageChanged, { dispose: () => clearTimeout(timer) })
  for (const [id, items] of Object.entries(VIEWS)) {
    const v = vscode.window.createTreeView(id, { treeDataProvider: { onDidChangeTreeData: changed.event, getTreeItem: n => n, getParent: n => n.up, getChildren: n => n ? n.kids : items() }, ...(id === 'idev.sessions' ? { dragAndDropController: drag, canSelectMany: true } : {}) })
    views[id] = v
    ctx.subscriptions.push(v, v.onDidChangeVisibility(e => { visible += e.visible ? 1 : -1; if (id === 'idev.hosts') watching = e.visible; if (e.visible) refresh(); else schedule() }))
    if (id === 'idev.sessions') ctx.subscriptions.push(v.onDidChangeSelection(e => { const d = e.selection.length === 1 && e.selection[0].data, path = d && (d.root || d.path); if (path) files.show({ host: d.host, path, name: projects().find(p => p.host === d.host && p.path === path)?.name || d.project || d.name }) }))
    if (v.visible) { visible++; if (id === 'idev.hosts') watching = true }
  }
  ctx.subscriptions.push(vscode.workspace.registerTextDocumentContentProvider('idev', { onDidChange: pageChanged.event, provideTextDocumentContent: u => pages.get(u.toString()) || '' }))
  for (const [k, f] of Object.entries(DO)) {
    ctx.subscriptions.push(vscode.commands.registerCommand('idev.' + k, async (n, all) => {
      try { return await f(n, all) } catch (e) { out.appendLine(e.stack || String(e)); vscode.window.showErrorMessage('iDev: ' + e.message) }
    }))
  }
  // Tên khung lấy từ package.json nên theo ngôn ngữ của VS Code; đặt lại ở đây thì theo cài đặt của iDev.
  const names = () => { for (const [id, name] of [['idev.sessions', tr('Projects')], ['idev.hosts', tr('Hosts')]]) views[id].title = name; files.name() }
  names()
  const bar = vscode.window.createStatusBarItem('idev', vscode.StatusBarAlignment.Left, 50)
  bar.command = 'idev.sessions.focus'
  const paint = () => {
    const talks = chat.chats(), ask = talks.filter(c => c.state === 'waiting').length, n = tasks().filter(t => t.state === 'running').length + talks.filter(c => c.state === 'running').length, off = hosts.filter(h => !h.info.ok).map(h => h.name), slow = [...chat.links.values()].filter(l => l.up && l.load?.state === 'heavy').map(l => l.host)
    bar.text = `$(${off.length || slow.length || problem ? 'warning' : 'server'}) iDev${n ? ` $(sync~spin) ${n}` : ''}${ask ? ` $(bell-dot) ${ask}` : ''}`
    bar.tooltip = problem || (off.length ? tr('Unreachable: {0}', off.join(', ')) : slow.length ? tr('Out of memory: {0}', slow.join(', ')) : n ? tr('{0} running', n) : tr('All hosts ready'))
  }
  ctx.subscriptions.push(bar, changed.event(paint))
  paint(); bar.show(); watchVersion(ctx)
  refresh()
  return { refresh, stale, find, trees: views, views: VIEWS, hosts: () => hosts, groups: () => groups, drag, terminal, at, chat, plan, files, run: DO }
}
