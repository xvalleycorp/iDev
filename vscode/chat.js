// Session chat: nối tới hub trên từng máy từ xa, mỗi session một tab. Trạng thái thật nằm ở hub, tab chỉ hiển thị.
const vscode = require('vscode')
const os = require('os')
const net = require('net')
const path = require('path')
const crypto = require('crypto')
const words = require('./words')
const { tr, plural } = words
const { spawn } = require('child_process')

const AGENTS = { claude: 'Claude Code', agy: 'Antigravity', codex: 'Codex' }
const IS_WIN = process.platform === 'win32'
let ctx, out, program, invokeSpec = args => ({ bin: program(), args, viaWsl: false, distro: '' }), changed = () => {}, rescan = async () => {}, up = () => {}, pages = () => []
const links = new Map(), tabs = new Map(), forwards = new Map()

// ---------------------------------------------------------------- nối tới hub

const HELLO = 40e3, QUIET = 8e3 // hub trên máy vừa khởi động lại cần tới nửa phút mới chào; đã nối rồi thì trả lời ngay

class Link {
  constructor(host, self) { Object.assign(this, { host, self, chats: [], ports: [], accounts: {}, load: null, usage: null, calls: new Map(), n: 0, up: false, wait: 2, told: null }); this.start() }

  // Mỗi máy chỉ một kết nối. Tiến trình cũ bị bỏ thì mọi thứ nó còn nói đều không tính.
  start() {
    clearTimeout(this.timer); this.timer = null
    if (this.gone || this.p) return
    const spec = invokeSpec(['hub', '-H', this.host])
    const p = this.p = spawn(spec.bin, spec.args, { cwd: os.homedir(), detached: !IS_WIN, windowsHide: true }) // nhóm riêng trên POSIX, để tắt được cả ssh bên trong
    let rest = '', err = ''
    this.heard = Date.now()
    this.slow = setTimeout(() => this.drop(tr('no answer')), HELLO)
    p.stdout.setEncoding('utf8').on('data', d => {
      if (this.p !== p) return
      this.heard = Date.now()
      const lines = (rest + d).split('\n'); rest = lines.pop()
      for (const l of lines) { try { this.take(JSON.parse(l)) } catch (e) { out.appendLine(`${this.host}: ${e.stack || e}`) } }
    })
    p.stderr.setEncoding('utf8').on('data', d => { err = (err + d).slice(-2000) })
    p.stdin.on('error', () => {})
    p.on('error', e => { err = e.message })
    p.on('close', () => { if (this.p === p) this.lost(err.trim() || tr('connection lost')) })
    this.say()
  }

  lost(why) {
    clearTimeout(this.slow); clearTimeout(this.proving); this.proving = null
    if (this.up || this.wait === 2) out.appendLine(`${this.host}: ${why}`)
    this.problem = why; this.up = false; this.p = null
    for (const [a, f] of this.logins || []) { this.logins.delete(a); f({ ok: false, why: tr('connection lost') }) }
    for (const c of this.calls.values()) c.no(Object.assign(new Error(`${this.host}: ${why}`), { offline: true }))
    this.calls.clear()
    if (this.gone) return
    this.timer = setTimeout(() => this.start(), this.wait * 1000); this.wait = Math.min(this.wait * 2, 60)
    this.say(); changed()
  }

  // Bỏ kết nối này ngay, không chờ ssh tự nhận ra: việc đó mất tới một phút.
  drop(why) {
    const p = this.p; if (!p) return
    this.p = null
    if (IS_WIN) {
      try { spawn('taskkill', ['/pid', String(p.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }) } catch { p.kill() }
    } else {
      try { process.kill(-p.pid, 'SIGTERM') } catch { p.kill() }
    }
    this.lost(why)
  }

  stop() { this.gone = true; this.drop('closed'); clearTimeout(this.timer) }

  // Máy vừa thức dậy hay vừa có mạng lại: đừng bắt người dùng chờ hết giãn cách.
  hurry() { if (this.up) this.prove(); else if (!this.p) { this.wait = 2; this.start() } }

  again() { this.drop('reconnecting'); this.wait = 2; this.start() }

  // Sau khi máy ngủ, kết nối trông vẫn sống mà gửi gì cũng rơi mất. Hỏi một câu; im lặng thì nối lại. Lời đáp nào cũng tính, kể cả lỗi.
  prove() {
    if (!this.up || this.proving) return
    const p = this.p, at = Date.now()
    this.ask('ping').catch(() => {})
    this.proving = setTimeout(() => { this.proving = null; if (this.p === p && this.up && this.heard < at) this.drop(tr('no answer')) }, QUIET)
  }

  // Thanh trên đầu khung chat: đang nối, hay đang chờ tới lần thử sau.
  say() { for (const t of tabs.values()) if (t.host === this.host) t.offline() }

  take(d) {
    if (d.ev === 'hello') {
      clearTimeout(this.slow); this.up = true; this.wait = 2; this.problem = ''
      for (const t of tabs.values()) if (t.host === this.host) t.load()
      up(this.host)
      resize(this)
      changed()
    } else if (d.ev === 'chats') { this.chats = d.chats; this.tell(); remember(this); changed() }
    else if (d.ev === 'colors') { this.colors = d.colors; const all = ctx.globalState.get('colors', {}); if (JSON.stringify(all[this.host]) !== JSON.stringify(d.colors)) ctx.globalState.update('colors', { ...all, [this.host]: d.colors }); changed() }
    else if (d.ev === 'ports') { this.ports = d.ports; if (conf('forwardPorts')) for (const p of d.ports) if (!p.inner) forward(this, p.port).catch(e => out.appendLine(e.message)); prune(this); changed() }
    else if (d.ev === 'load') { const { ev, ...load } = d; this.load = load; heavy(this); changed() }
    else if (d.ev === 'show') show(this, d)
    else if (d.ev === 'accounts') { this.accounts = d.accounts; changed() }
    else if (d.ev === 'signin') signinPage(this, d).catch(e => { this.ask('login-cancel', { agent: d.agent }).catch(() => {}); vscode.window.showErrorMessage('iDev: ' + e.message) })
    else if (d.ev === 'signed') { const w = this.logins?.get(d.agent); this.logins?.delete(d.agent); if (w) w(d) }
    else if (d.chat) tabs.get(this.host + d.chat)?.post(d)
    else if (this.calls.has(d.id)) { const c = this.calls.get(d.id); this.calls.delete(d.id); d.error ? c.no(new Error(d.error)) : c.ok(d.ok) }
  }

  ask(op, more = {}) {
    if (!this.up) return Promise.reject(Object.assign(new Error(tr('{0} is not connected{1}', this.host, this.problem ? ': ' + this.problem : '')), { offline: true }))
    return new Promise((ok, no) => { const id = ++this.n; this.calls.set(id, { ok, no }); this.p.stdin.write(JSON.stringify({ id, op, ...more }) + '\n') })
  }

  // Đo kỹ mất vài giây trên máy từ xa, nên chỉ hỏi khi có người đang nhìn, và không quá mỗi phút một lần.
  async measure(old = 60) {
    if (!this.up || this.measuring || (this.usage && Date.now() / 1000 - this.usage.at < old)) return this.measuring || this.usage
    this.measuring = this.ask('usage').then(u => { this.usage = u; changed(); return u }).finally(() => { this.measuring = null })
    return this.measuring
  }

  tell() {
    const now = new Map(this.chats.map(c => [c.id, c.state]))
    if (this.told) for (const c of this.chats) {
      const was = this.told.get(c.id), t = tabs.get(this.host + c.id)
      if (was === c.state || was === undefined || t?.panel.visible) continue
      const who = `${AGENTS[c.agent]}, ${c.project}`
      const go = x => x && open(this.host, c.id)
      if (c.state === 'waiting') vscode.window.showWarningMessage(tr('{0}: needs your approval. {1}', who, c.title), tr('Show')).then(go)
      else if (c.state === 'idle' && was === 'running') vscode.window.showInformationMessage(tr('{0}: done. {1}', who, c.title), tr('Show')).then(go)
    }
    this.told = now
    for (const c of this.chats) { const t = tabs.get(this.host + c.id); if (!t) continue; if (!t.c.star !== !c.star) t.post({ ev: 'star', on: !!c.star }); t.name(c) }
  }
}

// Báo khi máy thật sự chậm vì thiếu bộ nhớ, tối đa nửa giờ một lần. Swap đầy mà đứng yên thì không báo.
function heavy(l) {
  if (l.load.state !== 'heavy' || Date.now() - (l.warned || 0) < 30 * 60e3) return
  l.warned = Date.now()
  vscode.window.showWarningMessage(tr('{0} is out of memory{1}. Agents and builds there will be slow.', l.host, l.load.moving >= 1 ? tr(' and swapping {0} MB/s', Math.round(l.load.moving)) : ''), tr('Free Up Memory')).then(x => x && vscode.commands.executeCommand('idev.freeMemory', { data: { host: l.host } }))
}

const conf = k => vscode.workspace.getConfiguration('idev').get(k)

// Cỡ phiên Claude Code trong Settings thành mức của mọi máy, mỗi lần đổi gửi cho từng máy đúng một lần; máy đang tắt thì nhận khi nối lại.
// Nhờ vậy mức chọn sau bằng vòng tròn trên một máy không bị đè ở lần nối kế tiếp. Chưa đặt trong Settings thì không đụng tới máy nào.
const COMPACT = 200000
async function resize(l, loud) {
  const own = vscode.workspace.getConfiguration('idev').inspect?.('compactSize')?.globalValue, sent = () => ctx.globalState.get('compactSize', {})
  const limit = Number.isFinite(own) ? own : l.host in sent() ? COMPACT : 0
  if (!limit || !l.up || sent()[l.host] === limit) return
  try { await l.ask('compact-size', { limit }); await ctx.globalState.update('compactSize', { ...sent(), [l.host]: limit }) } catch (e) {
    out.appendLine(`${l.host}: compactSize: ${e.message}`)
    if (loud && !e.offline) vscode.window.showWarningMessage('iDev: ' + (/no such session/.test(e.message) ? tr('{0} runs an older iDev. Run idev deploy once.', l.host) : `${l.host}: ${e.message}`))
  }
}
const link = host => { const l = links.get(host); if (!l) throw Object.assign(new Error(tr('{0} is not connected', host)), { offline: true }); return l }

function sync(hosts) {
  // Máy chưa vào được mà có tab đang mở thì vẫn thử nối, để tab tự sống lại khi máy đó lên.
  for (const h of hosts) if (!links.has(h.name) && (h.info.ok || wanted().has(h.name))) links.set(h.name, new Link(h.name, h.self))
  for (const h of hosts) if (h.info.ok) links.get(h.name)?.hurry()
}

const wanted = () => new Set([...[...tabs.values()].map(t => t.host), ...pages()]) // máy có khung chat hay trang Plan đang mở
const orphans = () => [...wanted()].some(h => !links.has(h)) // tab mở lại trước khi biết máy của nó
// Lỗi vì không vào được máy, khác với lỗi của chính lệnh.
const cutOff = e => !!e.offline || /^ssh: |^kex_|Connection (reset|closed|refused)|(Operation|Connection) timed out|not responding|Unreachable:|Broken pipe/im.test(e.message)
const reach = async (host, now) => { const l = links.get(host); if (!l) return rescan(); if (now && !l.up) l.again(); else l.hurry() }

const chats = () => [...links.values()].flatMap(l => l.chats.map(c => ({ ...c, host: l.host, chat: c.id, up: l.up })))
// Favorites: máy nào chưa nối được thì dùng danh sách nhớ từ lần trước, để vừa mở VS Code đã thấy và bấm được.
const kept = () => ctx.globalState.get('stars', {})
function remember(l) {
  const mine = l.chats.filter(c => c.star).map(({ id, agent, project, path, title, created, updated, star }) => ({ id, agent, project, path, title, created, updated, star })), all = kept()
  if (JSON.stringify(all[l.host] || []) !== JSON.stringify(mine)) ctx.globalState.update('stars', { ...all, [l.host]: mine })
}
const favorites = () => {
  const live = new Set([...links.values()].filter(l => l.told).map(l => l.host))
  return [...chats().filter(c => c.star), ...Object.entries(kept()).filter(([h]) => !live.has(h)).flatMap(([host, all]) => all.map(c => ({ ...c, host, chat: c.id, state: 'idle', up: false })))].sort((a, b) => a.star - b.star)
}
const newer = (host, p, old = /unknown request/) => p.catch(e => { throw old.test(e.message) ? new Error(tr('iDev on {0} is finishing work on its previous version. Try again when nothing is running there.', host)) : e })
const star = (host, id, on) => newer(host, link(host).ask('star', { chat: id, on }))
// Màu của mọi thứ trên một máy; máy chưa nối được thì dùng màu nhớ từ lần trước.
const colors = host => links.get(host)?.colors || ctx.globalState.get('colors', {})[host] || {}
const color = (host, keys, c) => newer(host, link(host).ask('color', { keys, color: c }), /no such session/) // hub cũ hiểu mọi yêu cầu lạ là của một session

const ports = () => [...links.values()].flatMap(l => l.ports.map(p => ({ ...p, host: l.host, on: l.self || forwards.has(l.host + p.port) })))

// Chưa xem: cập nhật sau lần cuối tab này hiện ra.
const seen = c => ctx.globalState.get('seen:' + c.host + c.id, 0)
const unread = c => c.state === 'idle' && c.updated > seen(c) && c.updated > c.created + 1
const look = (host, id) => ctx.globalState.update('seen:' + host + id, Date.now() / 1000 + 5)

// ---------------------------------------------------------------- localhost của máy từ xa

const free = port => new Promise(ok => { const s = net.createServer(); s.once('error', () => ok(false)); s.listen(port, '127.0.0.1', () => s.close(() => ok(true))) })

// Một cửa sổ VS Code khác đã chuyển cổng này rồi thì dùng chung.
const elsewhere = (host, port) => IS_WIN ? Promise.resolve(false) : new Promise(ok => { const p = spawn('/usr/bin/pgrep', ['-f', `127.0.0.1:${port}:localhost:${port} ${host}$`], { stdio: 'ignore' }); p.on('error', () => ok(false)); p.on('close', c => ok(c === 0)) })

// VS Code trong cửa sổ nối máy từ xa cũng tự chuyển cổng khi thấy địa chỉ trong terminal.
const byCode = port => IS_WIN ? Promise.resolve(false) : new Promise(ok => { const p = spawn('/usr/sbin/lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-Fc']); let s = ''; p.stdout.on('data', d => { s += d }); p.on('error', () => ok(false)); p.on('close', () => ok(/^cCode/m.test(s))) })

async function forward(l, port) {
  const k = l.host + port
  if (l.self || forwards.get(k)?.kill || (forwards.has(k) && (await elsewhere(l.host, port) || await byCode(port)))) return
  if (forwards.has('try' + k)) return forwards.get('try' + k)
  const work = (async () => {
    if (!await free(port) && await elsewhere(l.host, port)) { forwards.set(k, {}); return changed() }
    if (!await free(port) && await byCode(port)) { forwards.set(k, {}); return changed() }
    if (!await free(port)) throw new Error(tr('Port {0} is already used on this machine, so {1}:{2} was not forwarded', port, l.host, port))
    // Đi thẳng tới ssh, không qua `idev port`: cần giết đúng tiến trình này khi cổng đóng.
    const sshBin = IS_WIN ? 'ssh' : '/usr/bin/ssh'
    const p = spawn(sshBin, ['-N', '-o', 'BatchMode=yes', '-o', 'ControlMaster=no', '-o', 'ControlPath=none', '-o', 'ExitOnForwardFailure=yes', '-L', `127.0.0.1:${port}:localhost:${port}`, l.host], { stdio: 'ignore', windowsHide: true })
    const end = Date.now() + 10000
    let dead = false
    p.on('error', () => { dead = true })
    p.on('exit', () => { dead = true; if (forwards.get(k) === p) { forwards.delete(k); changed() } })
    while (!dead && Date.now() < end && await free(port)) await new Promise(r => setTimeout(r, 150))
    if (dead || await free(port)) { p.kill(); throw new Error(tr('Could not forward {0}:{1}', l.host, port)) }
    forwards.set(k, p); changed()
  })()
  forwards.set('try' + k, work)
  try { await work } finally { forwards.delete('try' + k) }
}

function prune(l) {
  for (const [k, p] of forwards) if (k.startsWith(l.host) && !held.has(k) && !l.ports.some(x => l.host + x.port === k)) { forwards.delete(k); p.kill?.() }
}

const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::(\d+))?(?=[/?#]|$)/i

async function browse(host, url) {
  const m = LOCAL.exec(url)
  if (m) {
    const l = links.get(host), port = Number(m[2] || 80)
    if (l && port >= 1024) await forward(l, port)
    url = url.replace(/0\.0\.0\.0|\[::1\]/, 'localhost')
  }
  return away(url)
}

const away = url => process.env.IDEV_TEST_OPENED ? require('fs').appendFileSync(process.env.IDEV_TEST_OPENED, url + '\n') : vscode.env.openExternal(vscode.Uri.parse(url, true))

// ---------------------------------------------------------------- đăng nhập

const held = new Set(), SIGNIN = /^(claude\.com|claude\.ai|platform\.claude\.com|console\.anthropic\.com|accounts\.google\.com|auth\.openai\.com)$/

// Agent trên máy từ xa vừa mở trang đăng nhập. Trang đó sẽ gọi về localhost, nên nối cổng trước rồi mới mở ở đây.
async function signinPage(l, d) {
  const u = new URL(d.url)
  if (u.protocol !== 'https:' || !SIGNIN.test(u.hostname)) throw new Error(tr('Unexpected sign-in page: {0}', u.origin))
  const back = LOCAL.exec(u.searchParams.get('redirect_uri') || '')
  if (back?.[2]) { held.add(l.host + back[2]); await forward(l, Number(back[2])) }
  await away(d.url)
}

async function signIn(host, agent, { switchAccount = false } = {}) {
  const l = link(host), done = new Promise(ok => { (l.logins ??= new Map()).get(agent)?.({ ok: false, why: 'cancelled' }); l.logins.set(agent, ok) })
  const title = switchAccount ? tr('Switch {0} account on {1} in your browser…', AGENTS[agent], host) : tr('Sign in to {0} for {1} in your browser…', AGENTS[agent], host)
  const d = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title, cancellable: true }, async (_, stop) => {
    stop.onCancellationRequested(() => l.ask('login-cancel', { agent }).catch(() => {}))
    await l.ask('login', { agent, switch: switchAccount }); return done
  })
  for (const k of [...held]) if (k.startsWith(host)) held.delete(k)
  prune(l)
  if (d.ok) vscode.window.showInformationMessage(tr('Signed in to {0} on {1}{2}.', AGENTS[agent], host, l.accounts[agent]?.who ? tr(' as {0}', l.accounts[agent].who) : ''))
  else if (d.why !== 'cancelled') vscode.window.showErrorMessage(tr('Could not sign in to {0} on {1}: {2}', AGENTS[agent], host, d.why))
  return d
}

async function signOut(host, agent) {
  const l = link(host)
  await l.ask('logout', { agent })
  vscode.window.showInformationMessage(tr('Signed out of {0} on {1}.', AGENTS[agent], host))
}

// Agent gọi `open ...` trên máy từ xa. Trang localhost thì mở luôn; thứ khác phải hỏi, vì nội dung do agent chọn.
async function show(l, d) {
  try {
    if (LOCAL.test(d.what)) return await browse(l.host, d.what)
    if (/^https?:/.test(d.what)) { if (await vscode.window.showInformationMessage(tr('An agent on {0} wants to open {1}', l.host, d.what), tr('Open')) === tr('Open')) await browse(l.host, d.what); return }
    const full = path.posix.resolve(d.cwd, d.what), c = chats().find(c => c.host === l.host && full.startsWith(c.path + '/'))
    if (!c) return vscode.window.showWarningMessage(tr('An agent on {0} opened {1}, which is outside its project.', l.host, full))
    if (tabs.get(l.host + d.in)?.panel.visible) return // nút đã có trong khung chat
    if (await vscode.window.showInformationMessage(tr('An agent built {0} on {1}. Run it on this computer?', path.posix.basename(full), l.host), tr('Run Here')) === tr('Run Here')) await runHere(c, full)
  } catch (e) { vscode.window.showErrorMessage('iDev: ' + e.message) }
}

async function runHere(c, full) {
  if (!full.startsWith(c.path + '/') || !/\.app\/?$/.test(full)) throw new Error(tr('not an app in this project'))
  await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: tr('Copying {0}…', path.posix.basename(full)) }, () => exec(['app', '-H', c.host, c.project, full.slice(c.path.length + 1).replace(/\/$/, '')]))
}

const exec = args => new Promise((ok, no) => {
  const spec = invokeSpec(args)
  const p = spawn(spec.bin, spec.args, { cwd: os.homedir(), windowsHide: true }); let err = ''
  p.stderr.on('data', d => { err += d }); p.on('error', no); p.on('close', c => c ? no(new Error(err.trim() || tr('exit {0}', c))) : ok())
})

function fileUri(c, file) {
  const l = link(c.host), full = path.posix.resolve(c.path, file)
  const distro = (conf('wslDistro') || '').trim()
  const remote = l.self
    ? (IS_WIN && full.startsWith('/') && distro ? vscode.Uri.from({ scheme: 'vscode-remote', authority: `wsl+${distro}`, path: full }) : vscode.Uri.file(full))
    : vscode.Uri.from({ scheme: 'vscode-remote', authority: `ssh-remote+${c.host}`, path: full })
  const here = (l.self && !IS_WIN) || (vscode.workspace.workspaceFolders || []).some(f => f.uri.authority === remote.authority)
  // Cửa sổ không nối tới máy từ xa thì chỉ xem được bản đọc (files.js).
  return here ? remote : vscode.Uri.from({ scheme: 'idev-file', authority: c.host, path: full })
}

async function openFile(c, file, line) {
  const at = line ? new vscode.Range(line - 1, 0, line - 1, 0) : undefined
  await vscode.window.showTextDocument(fileUri(c, file), { preview: true, viewColumn: vscode.ViewColumn.Beside, selection: at })
}

// ---------------------------------------------------------------- tab

class Tab {
  constructor(host, id, panel, restored = false) {
    Object.assign(this, { host, id, panel, restored, focus: !restored })
    this.c = [...chats(), ...favorites()].find(c => c.host === host && c.id === id) || { host, id }
    tabs.set(host + id, this)
    const w = panel.webview, media = vscode.Uri.joinPath(ctx.extensionUri, 'media')
    words.page(panel, media, { css: ['chat.css'], js: ['markdown-it.min.js', 'suggest.js', 'chat.js'], images: true, name: () => this.name(this.c) })
    w.onDidReceiveMessage(m => this.take(m).catch(e => { out.appendLine(e.stack || String(e)); this.post({ ev: 'oops', text: e.message }) }))
    panel.onDidDispose(() => { tabs.delete(host + id); look(host, id).then(changed); links.get(host)?.ask('shut', { chat: id }).catch(() => {}) })
    panel.onDidChangeViewState(() => { look(host, id).then(changed); this.active() })
    this.active(); look(host, id)
  }

  active() { if (this.panel.active) Tab.last = this }
  name(c) { this.c = { ...this.c, ...c, host: this.host }; this.panel.title = c.title || tr('Session'); this.panel.iconPath = vscode.Uri.joinPath(ctx.extensionUri, 'media', `${c.agent || 'idev'}.svg`) }
  post(m) { this.panel.webview.postMessage(m) }

  async load() {
    const l = links.get(this.host)
    if (!l?.up) return this.offline()
    try {
      const got = await l.ask('open', { chat: this.id })
      this.name(got.chat)
      this.post({ ev: 'full', ...got, host: this.host, id: this.id, agentName: AGENTS[got.chat.agent], suggests: conf('suggestModel') !== false, focus: this.focus && this.panel.active, draft: this.draft }); this.focus = false; this.draft = ''
    } catch (e) {
      // VS Code khôi phục tab của một session đã bị bỏ khỏi danh sách.
      if (this.restored && e.message === 'no such session') return this.panel.dispose()
      if (!e.offline) this.post({ ev: 'gone', text: e.message })
    }
  }

  offline() {
    const l = links.get(this.host)
    if (!l?.up) this.post({ ev: 'link', host: this.host, id: this.id, trying: !l || !!l.p, why: (l?.problem || '').split('\n').pop() })
  }

  async take(m) {
    if (m.do === 'ready') return this.load()
    if (m.do === 'reconnect') { const l = links.get(this.host); if (l?.up) return this.load(); l ? l.again() : await rescan(); return }
    if (m.do === 'send') return this.send(m)
    const l = link(this.host), chat = this.id
    if (m.do === 'star') return star(this.host, chat, m.on)
    if (m.do === 'switchAgent') { await l.ask('switch_agent', { chat, agent: m.agent }); return this.load() }
    if (m.do === 'hybrid') return l.ask('hybrid', { chat, on: m.on })
    if (m.do === 'context') return this.post({ ev: 'context', data: await l.ask('context', { chat }) })
    if (m.do === 'autocompact') return this.post({ ev: 'context', data: await l.ask('autocompact', { chat, enabled: !!m.enabled, threshold: m.threshold, limit: m.limit, scope: m.scope || 'host' }) })
    if (m.do === 'continue') { const c = await newer(this.host, l.ask('continue', { chat })); return open(this.host, c.id, m.text) }
    if (m.do === 'resume') return l.ask('resume', { chat })
    if (m.do === 'files') return this.post({ ev: 'files', q: m.q, files: await l.ask('files', { chat, q: m.q }) })
    if (m.do === 'cancel') return l.ask('cancel', { chat })
    if (m.do === 'queue') return l.ask('queue', { chat, key: m.key, act: m.act, text: m.text })
    if (m.do === 'permit') return l.ask('permit', { chat, key: m.key, option: m.option })
    if (m.do === 'set') {
      if (/bypass/i.test(m.v) && await vscode.window.showWarningMessage(tr('Let the agent run every command without asking?'), { modal: true, detail: tr('It works directly on {0}, which also holds your other projects.', this.host) }, tr('Allow Everything')) !== tr('Allow Everything')) return this.load()
      await l.ask('set', { chat, k: m.k, v: m.v }).catch(e => { this.load(); throw e })
      // Session mới dùng lại lựa chọn gần nhất, trừ chế độ bỏ hỏi.
      if (!/bypass/i.test(m.v)) await ctx.globalState.update('chosen:' + this.c.agent, { ...ctx.globalState.get('chosen:' + this.c.agent, {}), [m.k]: m.v })
      return
    }
    if (m.do === 'suggested') { // chỉ cho session này: gợi ý theo một việc thì không nên thành lựa chọn cho mọi session sau
      try { await l.ask('set', { chat, k: 'model', v: m.model }); await l.ask('set', { chat, k: 'effort', v: m.effort }) } catch (e) { this.load(); throw e }
      return
    }
    if (m.do === 'file') return openFile(this.c, m.path, m.line)
    if (m.do === 'link') return browse(this.host, m.url)
    if (m.do === 'run') return runHere(this.c, m.path)
    if (m.do === 'signin') return void await signIn(this.host, this.c.agent)
    if (m.do === 'copy') return vscode.env.clipboard.writeText(m.text)
    if (m.do === 'new') return vscode.commands.executeCommand('idev.newSession', { data: { ...this.c, name: this.c.project } })
  }

  // Mất nối thì khung chat giữ tin và gửi lại sau với cùng mã, hub bỏ tin trùng. Bị hub từ chối thì trả chữ về ô nhập.
  async send({ key, text, images }) {
    try {
      const l = link(this.host), done = l.ask('send', { chat: this.id, key, text, images })
      l.prove(); await done
    } catch (e) {
      this.post({ ev: 'unsent', key, held: !!e.offline }); if (e.offline) return this.offline()
      throw e
    }
    this.post({ ev: 'sent', key }); return look(this.host, this.id)
  }
}

function open(host, id, draft = '') {
  const t = tabs.get(host + id)
  if (t) return t.panel.reveal()
  const p = vscode.window.createWebviewPanel('idev.chat', 'Session', vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true, enableFindWidget: true })
  new Tab(host, id, p).draft = draft // chữ đang gõ dở ở phiên cũ đi theo sang phiên mới
}

async function create(p, agent) {
  const c = await link(p.host).ask('new', { agent, path: p.path, project: p.name, chosen: ctx.globalState.get('chosen:' + agent, {}) })
  open(p.host, c.id)
  return c
}

async function earlier(p, agent) {
  const list = await link(p.host).ask('earlier', { agent, path: p.path })
  if (!list.length) return vscode.window.showInformationMessage(tr('No earlier {0} sessions in {1}.', AGENTS[agent], p.name))
  const x = await vscode.window.showQuickPick(list.map(s => ({ label: s.title, description: s.updated ? new Date(s.updated).toLocaleString(words.now() === 'en' ? undefined : words.locale()) : '', s })), { title: tr('Earlier {0} Sessions in {1}', AGENTS[agent], p.name), matchOnDescription: true })
  if (!x) return
  const c = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: tr('Opening session…') }, () => link(p.host).ask('adopt', { agent, path: p.path, project: p.name, session: x.s.session, title: x.s.title }))
  open(p.host, c.id)
}

function activate(context, o) {
  ctx = context; out = o.out; program = o.program; invokeSpec = o.invokeSpec || invokeSpec; changed = o.changed; rescan = o.rescan || rescan; up = o.up || up; pages = o.pages || pages
  let tick = Date.now(), typing
  const beat = setInterval(() => { const slept = Date.now() - tick > 45e3; tick = Date.now(); for (const l of links.values()) if (slept) l.hurry(); else if (Date.now() - l.heard > 30e3) l.prove() }, 15e3) // hub nói ít nhất 20 giây một lần
  ctx.subscriptions.push(
    { dispose: () => { clearInterval(beat); clearTimeout(typing); for (const l of links.values()) l.stop(); for (const p of forwards.values()) p.kill?.() } },
    vscode.workspace.onDidChangeConfiguration(e => { if (e.affectsConfiguration('idev.compactSize')) { clearTimeout(typing); typing = setTimeout(() => { for (const l of links.values()) resize(l, true) }, 1000) } }), // chờ gõ xong số
    vscode.window.onDidChangeWindowState(s => { if (s.focused) for (const l of links.values()) l.hurry() }),
    vscode.window.registerWebviewPanelSerializer('idev.chat', { deserializeWebviewPanel: async (p, s) => { if (s?.host && s?.id) new Tab(s.host, s.id, p, true); else p.dispose() } }))
}

module.exports = { AGENTS, Link, activate, orphans, cutOff, reach, favorites, star, colors, color, openFile, fileUri, sync, chats, ports, unread, open, create, earlier, browse, signIn, signOut, link, links, tabs, current: () => Tab.last?.panel.active ? Tab.last.c : null }
