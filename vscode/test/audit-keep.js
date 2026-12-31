// Trang Security and Operations giữ kết quả qua các lần mở, và chỉ quét lại khi được bấm. Không cần VS Code, không đụng máy thật.
//   node vscode/test/audit-keep.js
const Module = require('module'), fs = require('fs'), os = require('os'), path = require('path')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'idev-audit-')), nap = ms => new Promise(r => setTimeout(r, ms)); let panel
const vscode = { env: { language: 'en' }, workspace: { getConfiguration: () => ({ get: () => 'en' }), onDidChangeConfiguration: () => ({}) }, Uri: { joinPath: (...a) => a.join('/') }, ViewColumn: {}, window: { registerWebviewPanelSerializer: () => ({}), showInformationMessage: async () => {}, showInputBox: async () => 'lý do',
  createWebviewPanel: () => panel = { got: [], reveal() {}, onDidDispose(f) { this.close = f }, webview: { asWebviewUri: x => x, postMessage: m => { panel.got.push(m) }, onDidReceiveMessage: f => { panel.say = f } } } } }
const load = Module._load; Module._load = (n, ...a) => n === 'vscode' ? vscode : n === './chat' ? {} : load(n, ...a)
let bad = 0; const check = (name, ok, more = '') => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + name, ok ? '' : JSON.stringify(more)) }

// Máy giả: hai dự án, mỗi dự án một lỗi. calls ghi lại iDev đã gọi gì.
const at = { a: '1', b: '1' }, calls = []; let rules = 'r1', down = false
const idev = async args => {
  const [, , host, what, more] = args; calls.push(args.slice(3).join(' ')); await nap(5)
  if (what === 'state') { if (down) throw Object.assign(new Error('ssh: timed out'), { code: 255 }); return JSON.stringify({ rules, stamps: at }) }
  if (['accept', 'reopen', 'plan'].includes(what)) return ''
  const names = more ? [what] : Object.keys(at), about = { secret: { area: 'security', title: 'T', why: '', fix: '' } }
  if (down) return JSON.stringify({ at: 1, hosts: [], off: [host], items: [], checked: [], skipped: [], reviews: [], unchecked: {}, about })
  return JSON.stringify({ at: Date.now() / 1000, hosts: [{ name: host, projects: names, stamps: Object.fromEntries(names.map(n => [n, at[n]])), rules }], off: [], items: names.map(n => ({ host, scope: n, code: 'secret', key: `${n}|secret`, area: 'security', level: 'high', where: ['x@' + at[n]], n: 1, since: 1 })), checked: [], skipped: [], reviews: [], unchecked: {}, about })
}
const fresh = () => { delete require.cache[require.resolve('../audit.js')]; const a = require('../audit.js'); a.activate({ subscriptions: [], extensionUri: 'x', globalStorageUri: { fsPath: tmp } }, { out: { appendLine() {} }, idev, hosts: () => [{ name: 'm1', info: { projects: [] } }], refresh: async () => {}, problem: () => '', missing: () => [], projects: () => ['a', 'b'].map(name => ({ host: 'm1', name, path: '/' + name, there: true })), at: (c, p, ...r) => [c, '-H', p.host, p.name, ...r] }); return a }
const open = async a => { calls.length = 0; a.open(); await panel.say({ do: 'ready' }); await nap(60); return panel.got.filter(m => m.ev === 'audit').at(-1) }
const scans = () => calls.filter(c => c.endsWith('--json')), now = () => panel.got.filter(m => m.ev === 'audit').at(-1), does = async m => { calls.length = 0; await panel.say(m); await nap(60); return now() }

;(async () => {
  let m = await open(fresh()); check('the first time it checks by itself', scans().length === 1 && m.audit.items.length === 2, calls)
  panel.close(); m = await open(fresh()); check('after a restart it shows the kept results and checks nothing', !scans().length && m.audit.items.length === 2 && !m.hosts[0].due && m.hosts[0].sure, [calls, m])
  check('the very first picture already has them', panel.got.find(x => x.ev === 'audit').audit?.items.length === 2)
  check('only the owner can read the file', process.platform === 'win32' || (fs.statSync(path.join(tmp, 'audit.json')).mode & 0o777) === 0o600)
  m = await does({ do: 'accept', host: 'm1', name: 'a', key: 'a|secret', title: 'T' }); check('accepting needs no new check', !scans().length && m.audit.items.find(i => i.scope === 'a').accepted.why === 'lý do', calls)
  at.b = '2'; at.c = '1'; panel.close(); m = await open(fresh()); check('new commits and new projects are said, not checked', !scans().length && m.hosts[0].due.changed.join() === 'b' && m.hosts[0].due.fresh.join() === 'c', [calls, m.hosts])
  check('what was accepted is still accepted', !!m.audit.items.find(i => i.scope === 'a').accepted)
  m = await does({ do: 'due' }); check('one click checks just those', scans().join() === 'c --json,b --json' && !m.hosts[0].due && m.audit.items.length === 3 && m.audit.items.find(i => i.scope === 'b').where[0] === 'x@2', [calls, m.hosts])
  delete at.c; panel.close(); m = await open(fresh()); check('a project that is gone leaves', m.audit.items.length === 2 && !m.hosts[0].due, m.hosts)
  rules = 'r2'; panel.close(); m = await open(fresh()); check('newer checks are a reason too', !scans().length && m.hosts[0].due.rules)
  down = true; m = await does({ do: 'refresh' }); check('a host that is away keeps its last results', m.audit.items.length === 2 && m.hosts[0].off && m.hosts[0].seen, m.hosts)
  const page = fresh(); panel.close(); m = await open(page); check('also when the page is opened again', !scans().length && m.audit.items.length === 2 && m.hosts[0].off, m.hosts)
  down = false; calls.length = 0; page.back('m1'); await nap(60); check('connected again, it only asks what changed', !scans().length && !now().hosts[0].off && now().hosts[0].due.rules, now().hosts)
  m = await does({ do: 'due' }); check('back and checked, nothing is left to say', scans().join() === '--json' && !m.hosts[0].due && !m.hosts[0].off, [calls, m.hosts])
  const f = path.join(tmp, 'audit.json'), d = JSON.parse(fs.readFileSync(f)); d.parts.m1.at -= 8 * 86400000; fs.writeFileSync(f, JSON.stringify(d)); panel.close(); m = await open(fresh()); check('a week later it says so', !scans().length && m.hosts[0].due.old, m.hosts)
  fs.writeFileSync(f, 'hỏng'); panel.close(); m = await open(fresh()); check('a broken file means a first check', scans().length === 1 && m.audit.items.length === 2, calls)
  fs.rmSync(tmp, { recursive: true, force: true }); console.log(bad ? `${bad} failed` : 'all good'); process.exit(bad)
})()
