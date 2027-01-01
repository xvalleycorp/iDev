// Thử đường nối của iDev khi máy khởi động lại, ngủ dậy, mất mạng: Link thật và hub thật (hub nháp, agent giả). Không cần VS Code, không tốn token.
//   node vscode/test/link.js
const Module = require('module'), { spawnSync } = require('child_process'), fs = require('fs'), path = require('path'), crypto = require('crypto')
const off = () => ({ dispose() {} }), said = []
const panel = () => { const p = { visible: true, active: true, reveal() {}, dispose() { p.gone?.() }, onDidDispose: f => { p.gone = f }, onDidChangeViewState: off, webview: { cspSource: '', asWebviewUri: u => u, postMessage: m => { said.push(m) }, onDidReceiveMessage: f => { p.type = f } } }; return p }
let last, restore, retune, size; const kept = {}
const vscode = { env: { language: 'en' }, Uri: { joinPath: (...a) => a.join('/') }, ViewColumn: {}, window: { createWebviewPanel: () => last = panel(), onDidChangeWindowState: off, registerWebviewPanelSerializer: (_, s) => { restore = s; return off() } }, workspace: { onDidChangeConfiguration: f => { retune = () => f({ affectsConfiguration: k => k === 'idev.compactSize' }); return off() }, getConfiguration: () => ({ get: () => false, inspect: () => ({ globalValue: size }) }) } }
const load = Module._load; Module._load = (n, ...a) => n === 'vscode' ? vscode : load(n, ...a)
const chat = require(process.env.IDEV_TEST_CHAT || '../chat.js'), nap = ms => new Promise(r => setTimeout(r, ms))
const until = async (f, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await f()) return true; await nap(50) } return false }
let bad = 0; const check = (name, ok, more = '') => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + name, ok ? '' : more) }

const tmp = fs.realpathSync(fs.mkdtempSync('/tmp/idev-link-')), home = path.join(tmp, 'h'), mode = path.join(tmp, 'mode'), pids = path.join(tmp, 'pids'), hub = path.resolve(__dirname, '../../bin/idev-hub')
fs.mkdirSync(home); fs.mkdirSync(path.join(tmp, 'p'))
Object.assign(process.env, { IDEV_HOME: home, IDEV_FAKE_ACP: path.join(__dirname, 'fake-acp.py') })
const label = 'vn.idev.hub.' + crypto.createHash('sha256').update(home).digest('hex').slice(0, 6), uid = process.getuid()
// Chế độ: ok nối thẳng; slow chào chậm; mute nối rồi câm khi tệp mute xuất hiện, như ssh sau khi máy ngủ; down hỏng ngay.
const fake = path.join(tmp, 'idev'); fs.writeFileSync(fake, `#!/bin/bash
echo $$ >> ${pids}
case "$(cat ${mode})" in
 down) echo "ssh: connect to host m1 port 22: Operation timed out" >&2; exit 255;;
 slow) sleep 2; exec python3 ${hub} bridge;;
 mute) python3 ${hub} bridge | while IFS= read -r l; do [ -f ${tmp}/mute ] || printf '%s\\n' "$l"; done;;
 *) exec python3 ${hub} bridge;;
esac
`, { mode: 0o755 })
const set = m => fs.writeFileSync(mode, m), tries = () => fs.existsSync(pids) ? fs.readFileSync(pids, 'utf8').trim().split('\n').length : 0
const alive = () => fs.readFileSync(pids, 'utf8').trim().split('\n').filter(p => { try { process.kill(+p, 0); return true } catch { return false } }).length


;(async () => {
  const saved = []; let scans = 0; const seen = ev => said.filter(m => m.ev === ev)
  chat.activate({ subscriptions: [], extensionUri: '', globalState: { get: (k, d) => k === 'compactSize' ? kept[k] || d : d, update: async (k, v) => { kept[k] = v; if (k.startsWith('chosen:')) saved.push(v) } } }, { out: { appendLine() {} }, program: () => fake, changed() {}, rescan: async () => { scans++ } })
  const host = [{ name: 'm1', info: { ok: true } }], down = [{ name: 'm1', info: { ok: false } }], l = () => chat.links.get('m1')
  try {
    // Hỏng một lần, rồi quét lại và bấm vào cửa sổ trong lúc đang nối lại: vẫn chỉ một kết nối.
    set('down'); chat.sync(host); await until(() => tries() === 1); await nap(500); set('slow'); await until(() => tries() === 2, 5000); for (let i = 0; i < 4; i++) { chat.sync(host); await nap(100) }
    await until(() => l().up); await nap(2500)
    check('one connection per host while it connects', tries() === 2 && alive() === 1, `${tries()} started, ${alive()} alive`)
    set('ok')

    const c = await l().ask('new', { agent: 'claude', path: path.join(tmp, 'p') }), full = () => l().ask('open', { chat: c.id }), texts = async () => (await full()).events.filter(e => e.t === 'user').map(e => e.text)
    chat.open('m1', c.id); last.type({ do: 'ready' }); await until(() => seen('full').length)
    const type = (key, text) => last.type({ do: 'send', key, text, images: [] })
    type('k1', 'one'); await until(() => seen('sent').length); check('a message goes through', (await texts()).join() === 'one')
    type('k1', 'one'); await nap(500); check('the same message sent twice runs once', (await texts()).join() === 'one', await texts())

    // Gợi ý model: đổi cả model lẫn effort, chỉ cho session này. Tự tay chọn thì mới nhớ cho session sau.
    const now = async () => (await full()).options.filter(o => o.id !== 'mode').map(o => o.currentValue).join()
    await last.type({ do: 'suggested', model: 'b', effort: 'high' }); check('a suggestion sets model and effort', await now() === 'b,high', await now())
    check('and is not kept for the next session', !saved.length, JSON.stringify(saved))
    await last.type({ do: 'set', k: 'model', v: 'a' }); check('a choice by hand is', saved.at(-1)?.model === 'a', JSON.stringify(saved))

    // Phiên mới nối tiếp: tab khác, chữ đang gõ đi theo, và chỉ một lần.
    const old = last; await last.type({ do: 'continue', text: 'next idea' }); const next = last; await next.type({ do: 'ready' }); await until(() => seen('full').at(-1)?.draft)
    check('a new session opens in its own tab, with the text being written', next !== old && seen('full').at(-1).draft === 'next idea' && seen('full').at(-1).id !== c.id, JSON.stringify(seen('full').at(-1)).slice(0, 300))
    const n = seen('full').length; await next.type({ do: 'ready' }); await until(() => seen('full').length > n); check('and the text comes only once', !seen('full').at(-1).draft); next.gone?.(); last = old

    // Cỡ phiên trong Settings: chưa đặt thì không đụng, đặt thì tới máy, chọn sau bằng vòng tròn thì không bị đè khi nối lại.
    const limit = async () => (await full()).autocompact.host.limit, ring = v => l().ask('autocompact', { chat: c.id, enabled: true, threshold: 85, limit: v, scope: 'host' }), rejoin = async () => { l().again(); await until(() => l().up); await nap(300) }
    await ring(400000); await rejoin(); check('a size not set in Settings leaves the host alone', await limit() === 400000, await limit())
    size = 250000; retune(); check('a size set in Settings reaches the host', await until(async () => await limit() === 250000, 4000), await limit())
    await ring(300000); await rejoin(); check('a later choice with the ring survives a reconnect', await limit() === 300000, await limit())
    l().up = false; size = 350000; retune(); await nap(1300); await rejoin(); check('a host that was away gets the size when it is back', await limit() === 350000, await limit())
    size = undefined; retune(); check('resetting the setting goes back to 200k', await until(async () => await limit() === 200000, 4000), await limit())

    // Ngủ dậy: kết nối còn đó nhưng câm.
    set('mute'); l().again(); await until(() => l().up); fs.writeFileSync(path.join(tmp, 'mute'), ''); await nap(300); said.length = 0
    const t = Date.now(); type('k2', 'two'); await until(() => seen('unsent').length, 20000)
    check('a dead connection is noticed within 10 s', Date.now() - t < 10000 && seen('unsent')[0]?.held, `${Date.now() - t} ms`)
    check('and the tab says so', seen('link').length > 0)
    set('ok'); fs.rmSync(path.join(tmp, 'mute')); said.length = 0; last.type({ do: 'reconnect' }); check('Reconnect works at once', await until(() => l().up && seen('full').length, 4000))
    type('k2', 'two'); await until(() => seen('sent').length); check('the held message runs once', (await texts()).join() === 'one,two', await texts())

    // Mất điện giữa lượt.
    type('k3', 'slow three'); await nap(700); said.length = 0
    spawnSync('launchctl', ['kill', 'SIGKILL', `gui/${uid}/${label}`])
    check('it comes back by itself after the hub dies', await until(() => l().up && seen('full').length, 20000))
    let f = await full(); check('the cut turn is still there, and says it was cut', f.cut === true && f.events.at(-1).t === 'note' && (await texts()).at(-1) === 'slow three', JSON.stringify(f.events.slice(-3)))
    said.length = 0; await last.type({ do: 'resume' }); await until(async () => (await full()).chat.state === 'idle')
    f = await full(); check('Resume continues it, with the last message', f.cut === false && /cut off[^]*slow three/.test(f.events.at(-1).text), JSON.stringify(f.events.slice(-3)))
    check('a finished turn offers no Resume', !(await full()).cut)

    // VS Code vừa mở lại, chưa biết máy nào; rồi máy kia chưa lên; rồi lên.
    l().stop(); chat.links.delete('m1'); last.dispose(); said.length = 0; await nap(300); set('down')
    await restore.deserializeWebviewPanel(last = panel(), { host: 'm1', id: c.id }); last.type({ do: 'ready' }); await nap(100)
    check('a restored tab says it is connecting', seen('link')[0]?.trying === true && !seen('oops').length, JSON.stringify(said))
    check('and asks for another look at the hosts', chat.orphans?.() === true)
    type('k4', 'four'); await nap(100); check('typing already works, the message is held', seen('unsent')[0]?.held === true)
    last.type({ do: 'reconnect' }); await nap(100); check('Reconnect looks for the host', scans === 1)
    chat.sync(down); await until(() => seen('link').some(m => !m.trying)); check('it says why it cannot connect', /timed out/.test(seen('link').find(m => !m.trying)?.why))
    set('ok'); said.length = 0; last.type({ do: 'reconnect' }); check('and opens the session once the host is up', await until(() => seen('full').length, 8000))
    type('k4', 'four'); await until(() => seen('sent').length); check('with nothing lost', (await texts()).at(-1) === 'four', await texts())
    l().stop(); await nap(500); check('closing leaves no process behind', alive() === 0, alive())
  } catch (e) { bad++; console.log('FAIL', e.stack) }
  for (const x of chat.links.values()) x.stop?.()
  spawnSync('launchctl', ['bootout', `gui/${uid}/${label}`]); await nap(500); fs.rmSync(tmp, { recursive: true, force: true })
  console.log(bad ? `${bad} failed` : 'all good'); process.exit(bad)
})()
