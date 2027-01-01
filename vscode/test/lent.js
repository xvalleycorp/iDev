// Dự án cho mượn hiện thế nào trong danh sách, và các lệnh mang đi, đưa về, chuyển hẳn. Không cần VS Code, không đụng máy thật: idev là một script giả.
//   node vscode/test/lent.js
const Module = require('module'), fs = require('fs'), os = require('os'), path = require('path')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'idev-lent-')), prog = path.join(tmp, 'idev'), file = n => path.join(tmp, n)
fs.writeFileSync(prog, `#!/bin/sh
case "$1" in
  status) cat '${tmp}/status' ;;
  *) echo "$*" >>'${tmp}/calls'
     case "$*" in
       "lend shop m5") cp '${tmp}/lent' '${tmp}/status'; printf 'shop now works on m5, in /g/shop. It still belongs to m1.\\n- install node_modules there\\n' ;;
       "back shop") [ -f '${tmp}/clash' ] && { printf 'comparing\\nidev: changed both on m1 and on m5 since it was lent:\\n  src/a.js\\n' >&2; exit 1; }; cp '${tmp}/home' '${tmp}/status'; echo 'shop is back on m1' ;;
       "back shop --force"|"back shop --abandon") cp '${tmp}/home' '${tmp}/status'; echo 'shop is back on m1' ;;
       "move shop m5") printf 'shop: 3 MB, from m1 to m5\\nidev: m1: still in use here:\\n  sleep (12)\\n  my.job, started by this computer itself\\nStop them first. Or add --force\\n' >&2; exit 1 ;;
       "move shop m5 --force") cp '${tmp}/moved' '${tmp}/status'; printf 'shop now lives on m5, in /g5/shop.\\n- a note\\n' ;;
     esac ;;
esac
`, { mode: 0o755 })
class Any { constructor(...a) { this.a = a } }
class Emitter { constructor() { this.event = () => ({ dispose() {} }) } fire() {} }
const blank = () => new Proxy(function () {}, { get: (_, k) => k === 'then' ? undefined : k === Symbol.toPrimitive ? () => '' : blank(), apply: () => blank(), construct: () => blank() })
const commands = {}, said = []; let pick, press = []
const window = {
  createOutputChannel: () => ({ appendLine() {}, dispose() {} }), createTreeView: () => new Proxy({ selection: [], visible: false }, { get: (t, k) => t[k] ?? blank(), set: () => true }),
  showQuickPick: async (items, o) => { said.push([o.title, items]); return pick(items) }, withProgress: (_, f) => f(),
  showErrorMessage: async m => { said.push(['error', m]) },
}
for (const k of ['showInformationMessage', 'showWarningMessage']) window[k] = async (m, o, ...b) => { said.push([m, o?.detail]); return o?.modal ? press.shift()?.(b) : undefined }
const vscode = new Proxy({ EventEmitter: Emitter, ThemeIcon: class { constructor(id) { this.id = id } }, ThemeColor: Any, DataTransferItem: Any, TreeItem: class { constructor(label) { this.label = label } },
  env: new Proxy({ language: 'en' }, { get: (t, k) => t[k] ?? blank() }),
  window: new Proxy(window, { get: (t, k) => t[k] ?? blank() }),
  workspace: new Proxy({ getConfiguration: () => ({ get: k => ({ path: prog, refreshSeconds: 9999, displayLanguage: 'en' })[k], inspect: () => ({}) }) }, { get: (t, k) => t[k] ?? blank() }),
  commands: { registerCommand: (k, f) => { commands[k] = f; return {} }, executeCommand: async () => {} } }, { get: (t, k) => t[k] ?? blank() })

// chat giả: session nằm ở đâu thì theo trạng thái đang đọc, tab mở và đóng được ghi lại.
const opened = [], tabs = new Map(); let hosts = []
const tab = (host, id, p) => tabs.set(host + id, { host, c: { id, path: p }, panel: { dispose() { opened.push('close ' + host); tabs.delete(host + id) } } })
const chat = new Proxy({ AGENTS: { claude: 'Claude Code' }, links: new Map(), tabs, sync: h => { hosts = h }, ports: () => [], favorites: () => [], orphans: () => false, unread: () => false, colors: () => ({}), current: () => null,
  chats: () => hosts.flatMap(h => (h.info.projects || []).filter(p => p.name === 'shop' && p.booked).map(p => ({ host: h.name, id: 'c1', path: p.path, project: 'shop', title: 'Cart', agent: 'claude', state: 'idle', updated: 1, up: true }))),
  open: (host, id) => { opened.push('open ' + host); tab(host, id, host === 'm5' ? '/g/shop' : '/h/shop') } }, { get: (t, k) => t[k] ?? blank() })
const load = Module._load; Module._load = (n, ...a) => n === 'vscode' ? vscode : n === './chat' ? chat : load(n, ...a)

const info = (book, projects, more) => ({ ok: true, chip: 'Apple M1 Max', memGB: 64, memFree: 20, load: 9, cores: 10, diskFreeGB: 100, swapUsedGB: 0, swapGB: 0, book, projects, tasks: [], agents: [], ...more })
const p = (name, at, more) => ({ name, path: at, branch: 'main', booked: true, there: true, ...more })
const book = (shop, more = '') => `# rev: 2\nshop ${shop}\napi m1  /h/api\nllm m5  /g5/llm\n${more}# group: Sales = shop api\n`
const state = (b, lent) => [{ name: 'm1', info: info(b, [p('api', '/h/api'), ...(lent ? [] : [p('shop', '/h/shop')])]) }, { name: 'm5', info: info(b, [p('llm', '/g5/llm'), ...(lent ? [p('shop', '/g/shop', { home: 'm1' })] : [])], { memFree: 90, load: 1 }) }]
const lentBook = book('m5  /g/shop', '# away: shop m1 /h/shop\n'), put = (n, x) => fs.writeFileSync(file(n), JSON.stringify(x))
put('home', state(book('m1  /h/shop'), false)); put('lent', state(lentBook, true)); { const m = state(book('m5  /g5/shop'), true); m.forEach(h => { h.root = '/g5' }); delete m[1].info.projects[1].home; m[1].info.projects[1].path = '/g5/shop'; put('moved', m) } fs.copyFileSync(file('home'), file('status'))

let bad = 0; const check = (name, ok, more = '') => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + name, ok ? '' : JSON.stringify(more)) }
const calls = () => { const f = file('calls'), t = fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim().split('\n') : []; fs.rmSync(f, { force: true }); return t.join('; ') }
const deep = n => [n, ...(n.kids || []).flatMap(deep)]

;(async () => {
  const api = require('../extension.js').activate({ subscriptions: [], extension: { packageJSON: { version: '0' } }, extensionPath: tmp, extensionUri: 'x', globalStorageUri: { fsPath: tmp }, globalState: { get: (_, d) => d, update: async () => {} }, workspaceState: { get: (_, d) => d, update: async () => {} } })
  const x = await api; await x.refresh()
  const tree = () => x.views['idev.sessions'](), host = n => tree().find(r => r.label === n), find = (h, n) => deep(host(h)).filter(r => r.label === n && /^project/.test(r.contextValue))
  const shop = () => find('m1', 'shop')[0]
  check('at home it is a project like any other', shop()?.contextValue === 'project attached' && shop().description === 'main')

  tab('m1', 'c1', '/h/shop'); pick = items => items[0]; press = [b => b[0]]
  await commands['idev.lend'](shop())
  check('the host with room is offered, and the owner is asked', said.some(s => s[1]?.[0]?.label === 'm5' && /90% free/.test(s[1][0].detail)) && said.some(s => /Let shop work on m5/.test(s[0])), said)
  check('then idev does it', calls() === 'lend shop m5')
  check('the open session follows', opened.join() === 'close m1,open m5', opened)
  const n = shop()
  check('the project stays under its home, in its group', n?.contextValue === 'project lent' && /^on m5 for now/.test(n.description) && host('m1').kids.find(g => g.label === 'Sales').kids.length === 2, n)
  check('commands go to the host that runs it', n.data.host === 'm5' && n.data.path === '/g/shop' && x.at('sh', n.data).join(' ') === 'sh -H m5 shop', n.data)
  check('its sessions are under it', deep(n).some(k => k.label === 'Cart'))
  check('the other host does not list it, nor its sessions', !deep(host('m5')).some(k => k.label === 'shop' || k.label === 'Cart') && find('m5', 'llm').length === 1)

  press = [() => undefined]; await commands['idev.bringBack'](n); check('closing the question changes nothing', calls() === '')
  fs.writeFileSync(file('clash'), ''); said.length = 0; press = [b => b[0], () => undefined]
  await commands['idev.bringBack'](n)
  check('files changed in both places are named, nothing is forced', calls() === 'back shop' && said.some(s => /^src\/a\.js\n/.test(s[1] || '')) && shop().contextValue === 'project lent', said)
  press = [b => b[0], b => b[0]]; await commands['idev.bringBack'](shop()); check('only a second yes does', calls() === 'back shop; back shop --force' && shop().contextValue === 'project attached')
  check('and the session comes home', opened.slice(2).join() === 'close m5,open m1', opened)
  fs.rmSync(file('clash'))

  const off = state(lentBook, true); off[1].info = { ok: false }; put('status', off); x.hosts().find(h => h.name === 'm5').info = {}
  await x.refresh(); check('with the other host gone it is still listed', /m5, unreachable/.test(shop()?.description) && shop().data.path === '/g/shop', shop())
  press = [b => b[0]]; await commands['idev.bringBack'](shop()); check('and the owner can go on without it', calls() === 'back shop --abandon')

  put('status', state(book('m1  /h/shop', '# clean: shop m5\n'), false)); await x.refresh()
  const left = tree().find(r => /m5 still holds a copy of shop/.test(r.label)); check('a copy left behind is said', left?.tooltip === 'shop is complete on m1. What it left on m5 could not be cleaned up yet.', tree().map(r => r.label))
  await commands['idev.cleanUpLent'](left.command.arguments[0]); check('one click deletes it', calls() === 'back shop' && !tree().some(r => /still holds/.test(r.label)))

  tabs.clear(); opened.length = 0; said.length = 0; tab('m1', 'c1', '/h/shop'); press = [() => undefined]
  await commands['idev.moveProject'](shop()); check('move: closing the question changes nothing', calls() === '' && said.some(s => /Move shop to m5 for good/.test(s[0]) && /\/shop on m5/.test(s[1])), said)
  press = [b => b[0], () => undefined]; await commands['idev.moveProject'](shop())
  check('move: what still uses it is named, nothing is forced', calls() === 'move shop m5' && said.some(s => /^sleep \(12\)\nmy\.job, started by this computer itself\n\n/.test(s[1] || '')) && shop() && !opened.length, said)
  press = [b => b[0], b => b[0]]; await commands['idev.moveProject'](shop())
  check('move: a second yes does it, and it is listed on its new host', calls() === 'move shop m5; move shop m5 --force' && !shop() && find('m5', 'shop')[0]?.contextValue === 'project attached')
  check('move: the open session follows', opened.join() === 'close m1,open m5', opened)
  fs.rmSync(tmp, { recursive: true }); console.log(bad ? 'FAILED' : 'all good'); process.exit(bad ? 1 : 0)
})().catch(e => { console.log('FAIL', e.stack); process.exit(1) })
