// Màu và tìm kiếm trên cây, theo cách của Finder: mỗi dòng một màu, hiện thành chấm tròn; tìm theo tên không cần gõ dấu, hoặc theo màu.
// Màu nằm ở hub của máy giữ thứ đó (chat.js), ở đây chỉ vẽ.
const vscode = require('vscode')
const chat = require('./chat')
const { tr } = require('./words')

const COLORS = { red: ['Red', '🔴'], orange: ['Orange', '🟠'], yellow: ['Yellow', '🟡'], green: ['Green', '🟢'], blue: ['Blue', '🔵'], purple: ['Purple', '🟣'], gray: ['Gray', '⚪'] }
const named = c => ({ red: tr('Red'), orange: tr('Orange'), yellow: tr('Yellow'), green: tr('Green'), blue: tr('Blue'), purple: tr('Purple'), gray: tr('Gray') })[c] // COLORS[c][0] nằm trong tên lệnh nên không dịch
let o, filter = ''

const plain = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase()
const kind = n => (n.contextValue || '').split(' ')[0]
const keyOf = n => { const d = n.data; return !d ? '' : { project: `project:${d.path}`, group: `group:${d.group}`, chat: `chat:${d.id}`, fav: `chat:${d.id}`, task: `task:${d.id}` }[kind(n)] || '' }
const colorOf = n => { const c = n.data?.host && keyOf(n) && chat.colors(n.data.host)[keyOf(n)]; return COLORS[c] ? c : '' }

// ---------------------------------------------------------------- vẽ

// Gắn chấm màu, và cha của từng dòng: VS Code cần đường lên gốc mới mở được tới một dòng nằm sâu.
function dress(nodes, up) {
  for (const n of nodes) {
    Object.defineProperty(n, 'up', { value: up, configurable: true }); const c = colorOf(n) // giấu, để in cây ra không chạy vòng
    if (c) n.resourceUri = vscode.Uri.from({ scheme: 'idev-color', authority: n.data.host, path: `/${c}/${keyOf(n)}` })
    if (n.kids) dress(n.kids, n)
  }
  return nodes
}

async function paint(color, n, all) {
  const some = (all?.some(x => x.id === n?.id) ? all : [n]).filter(x => x && keyOf(x)), by = new Map()
  for (const x of some) by.set(x.data.host, [...(by.get(x.data.host) || []), keyOf(x)])
  await Promise.all([...by].map(([host, keys]) => chat.color(host, keys, color)))
}

// ---------------------------------------------------------------- tìm

const FRAME = /^(sessions|tasks|ports|trees|loose)?$/ // dòng chỉ để gom nhóm, không phải thứ để tìm
const COPIES = ['needs', 'favorites'] // những thứ trong đó đã có ở dưới máy của nó

// Mọi thứ tìm được trên cây, kèm tên những gì chứa nó. Chữ thời gian (5m, 2h) đổi hoài nên không tính.
function things(roots) {
  const got = [], walk = (n, above) => {
    const real = n.data && (!FRAME.test(n.contextValue || '') || n.id === 'p' + n.data.host), color = colorOf(n)
    if (real) got.push({ n, color, above, name: plain(n.label), own: plain([n.label, String(n.description || '').replace(/(^| · )\d+[mhd]$/, '').replace(new RegExp(`(^| · )${tr('now')}$`), ''), n.data.branch, COLORS[color]?.[0], named(color), { chat: 'session' }[kind(n)] || kind(n)].join(' ')), over: plain(above.join(' ')) })
    for (const k of n.kids || []) walk(k, real ? [...above, n.label] : above)
  }
  for (const n of roots) if (!COPIES.includes(n.id)) walk(n, [])
  return got
}

// Chữ nào cũng phải có, và ít nhất một chữ nằm ở chính nó: "shop claude" ra các session Claude trong shop, không ra mọi thứ trong shop.
const words = q => plain(q).split(/\s+/).filter(Boolean)
const hit = (t, ws) => { const own = w => w.startsWith('color:') ? w.slice(6) === t.color : t.own.includes(w); return ws.every(w => own(w) || t.over.includes(w)) && ws.some(own) }
const rank = (t, ws) => ws.reduce((s, w) => s + (t.name.startsWith(w) ? 0 : t.name.split(/[\s/._-]+/).some(x => x.startsWith(w)) ? 1 : t.name.includes(w) ? 2 : 3), 0)
const search = (roots, q) => { const ws = words(q); return things(roots).filter(t => hit(t, ws)).map((t, i) => ({ t, i, r: rank(t, ws) })).sort((a, b) => a.r - b.r || a.i - b.i).map(x => x.t) }

// Cây thu gọn: thứ khớp giữ nguyên cả bên trong, thứ chứa nó thì mở sẵn. Mã dòng đổi theo lời tìm, để VS Code không nhớ trạng thái gập cũ.
function prune(roots, q) {
  const found = new Set(search(roots, q).map(t => t.n))
  const open = (n, kids) => Object.assign(new vscode.TreeItem(n.label, 2), n, { id: `find ${q} ${n.id}`, kids, collapsibleState: 2 })
  const cut = n => {
    const inside = (n.kids || []).map(cut), some = inside.some(Boolean)
    return found.has(n) ? some ? open(n, n.kids.map((k, i) => inside[i] || k)) : n : some ? open(n, inside.filter(Boolean)) : null
  }
  const got = roots.filter(n => !COPIES.includes(n.id)).map(cut).filter(Boolean)
  return got.length ? got : [Object.assign(new vscode.TreeItem(tr('Nothing matches “{0}”', say(q)), 0), { iconPath: new vscode.ThemeIcon('search-stop'), description: tr('click to show everything'), command: { command: 'idev.clearSearch', title: '' } })]
}

const say = q => q.trim().replace(/color:(\w+)/g, (all, c) => named(c) || all)
const shown = roots => dress(filter ? prune(roots, filter) : roots)
function setFilter(q) {
  filter = q.trim(); vscode.commands.executeCommand('setContext', 'idev.filtered', !!filter)
  o.view().message = filter ? tr('Only what matches “{0}”. Esc shows everything again.', say(filter)) : undefined; o.changed()
}

const label = t => `$(${t.n.iconPath?.id || 'circle-outline'}) ${t.color ? COLORS[t.color][1] + ' ' : ''}${t.n.label}`
const row = t => ({ label: label(t), description: [...[...t.above].reverse(), t.n.description].filter(Boolean).join(' · '), alwaysShow: true, t })

function rows(roots, q) {
  const line = text => ({ label: text, kind: vscode.QuickPickItemKind.Separator })
  if (q.trim()) {
    const got = search(roots, q), n = got.length
    return n ? [{ label: n === 1 ? tr('$(filter) Show This in the Tree') : tr('$(filter) Show These {0} in the Tree', n), alwaysShow: true, keep: true }, line(''), ...got.slice(0, 200).map(row)] : [{ label: tr('Nothing matches “{0}”', q.trim()), alwaysShow: true }]
  }
  const all = things(roots), used = Object.keys(COLORS).map(c => [c, all.filter(t => t.color === c).length]).filter(([, n]) => n)
  const talks = all.filter(t => kind(t.n) === 'chat').sort((a, b) => b.n.data.updated - a.n.data.updated).slice(0, 8)
  return [...(used.length ? [line(tr('Colors')), ...used.map(([c, n]) => ({ label: `${COLORS[c][1]} ${named(c)}`, description: `${n}`, alwaysShow: true, color: c }))] : []),
    ...(talks.length ? [line(tr('Recent Sessions')), ...talks.map(row)] : []), line(tr('Projects')), ...all.filter(t => kind(t.n) === 'project').map(row)]
}

async function show(n) {
  if (n.command) return vscode.commands.executeCommand(n.command.command, ...(n.command.arguments || []))
  if (filter) setFilter('')
  await o.view().reveal(n, { select: true, focus: true, expand: true })
}

function open(start = '') {
  const roots = dress(o.roots()), q = vscode.window.createQuickPick()
  const fill = () => { q.items = rows(roots, q.value); const first = q.items.find(x => x.t); if (q.value.trim() && first) q.activeItems = [first] } // Enter mở thứ khớp nhất
  q.title = tr('Search iDev'); q.placeholder = tr('Project, session, task, host or color. Accents do not matter'); q.value = start; fill()
  q.onDidChangeValue(fill); q.onDidHide(() => q.dispose())
  q.onDidAccept(() => {
    const x = q.selectedItems[0]; if (!x) return
    if (x.color) { q.value = `color:${x.color} `; return fill() }
    if (x.keep) { setFilter(q.value); q.hide(); return void vscode.commands.executeCommand('idev.sessions.focus') }
    if (x.t) { q.hide(); show(x.t.n).then(undefined, e => { o.out.appendLine(e.stack || String(e)); vscode.window.showErrorMessage('iDev: ' + e.message) }) }
  })
  q.show()
}

const DO = { search: () => open(filter), clearSearch: () => setFilter(''), colorNone: (n, all) => paint('', n, all) }
for (const c of Object.keys(COLORS)) DO['color' + COLORS[c][0]] = (n, all) => paint(c, n, all)

function activate(ctx, tools) {
  o = tools
  ctx.subscriptions.push(vscode.window.registerFileDecorationProvider({ provideFileDecoration: u => {
    const c = u.scheme === 'idev-color' && COLORS[u.path.split('/')[1]]; return c ? { badge: c[1], tooltip: named(u.path.split('/')[1]) } : undefined // chỉ chấm có màu; tô cả chữ thì dòng đỏ trông như lỗi
  } }))
}

module.exports = { activate, DO, shown, search, COLORS }
