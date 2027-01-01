// Thử đăng nhập Codex từ iDev: Link thật, hub thật (hub nháp), `codex` giả nói đúng giao thức app-server. Không cần VS Code, không đụng tài khoản.
//   node vscode/test/signin.js
const Module = require('module'), { spawnSync } = require('child_process'), fs = require('fs'), path = require('path'), crypto = require('crypto')
const off = () => ({ dispose() {} }), told = []; let cancel
const vscode = { env: { language: 'en' }, ProgressLocation: {}, Uri: { parse: u => u }, workspace: { getConfiguration: () => ({ get: () => false }), onDidChangeConfiguration: off },
  window: { onDidChangeWindowState: off, registerWebviewPanelSerializer: off, showInformationMessage: async m => { told.push(m) }, showErrorMessage: async m => { told.push(m) }, showWarningMessage: async m => { told.push(m) }, withProgress: (_, f) => f({}, { onCancellationRequested: g => { cancel = g } }) } }
const load = Module._load; Module._load = (n, ...a) => n === 'vscode' ? vscode : load(n, ...a)
const chat = require('../chat.js'), nap = ms => new Promise(r => setTimeout(r, ms))
const until = async (f, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await f()) return true; await nap(50) } return false }
let bad = 0; const check = (name, ok, more = '') => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + name, ok ? '' : more) }

const tmp = fs.realpathSync(fs.mkdtempSync('/tmp/idev-signin-')), at = n => path.join(tmp, n), home = at('h'), hub = path.resolve(__dirname, '../../bin/idev-hub'), read = n => fs.existsSync(at(n)) ? fs.readFileSync(at(n), 'utf8').trim() : ''
fs.mkdirSync(path.join(home, 'shim'), { recursive: true })
Object.assign(process.env, { IDEV_HOME: home, IDEV_FAKE_ACP: path.join(__dirname, 'fake-acp.py'), IDEV_TEST_OPENED: at('opened') })
const label = 'vn.idev.hub.' + crypto.createHash('sha256').update(home).digest('hex').slice(0, 6), uid = process.getuid()
// who: đang đăng nhập bằng ai; end: kết quả trang đăng nhập; page: địa chỉ trang; busy: cổng đã có người dùng.
fs.writeFileSync(path.join(home, 'shim/codex'), `#!/usr/bin/env python3
import json, os, sys, time
at = lambda n: os.path.join(${JSON.stringify(tmp)}, n)
read = lambda n: open(at(n)).read().strip() if os.path.exists(at(n)) else ""
if sys.argv[1:] == ["logout"]:
    os.path.exists(at("who")) and os.remove(at("who")); sys.exit(0)
if sys.argv[1:] != ["app-server"]: sys.exit("unexpected " + repr(sys.argv))
say = lambda d: print(json.dumps(d), flush=True)
for l in sys.stdin:
    m = json.loads(l)
    if m["method"] == "initialize": say({"id": m["id"], "result": {}}); say({"method": "remoteControl/status/changed", "params": {}})
    if m["method"] == "account/read": say({"id": m["id"], "result": {"account": {"type": "chatgpt", "email": read("who"), "planType": "plus"} if read("who") else None}})
    if m["method"] == "account/login/start":
        if read("busy"): say({"id": m["id"], "error": {"code": -1, "message": "port 1455 is in use"}}); continue
        open(at("pid"), "w").write(str(os.getpid()))
        say({"id": m["id"], "result": {"type": "chatgpt", "loginId": "1", "authUrl": read("page")}})
        while not read("end"): time.sleep(0.05)
        end = read("end"); ok = "@" in end
        if ok: open(at("who"), "w").write(end)
        say({"method": "account/login/completed", "params": {"loginId": "1", "success": ok, "error": None if ok else end}})
`, { mode: 0o755 })
const fake = at('idev'); fs.writeFileSync(fake, `#!/bin/bash\nexec python3 ${hub} bridge\n`, { mode: 0o755 })
const put = (n, s) => s === null ? fs.rmSync(at(n), { force: true }) : fs.writeFileSync(at(n), s), alive = () => { try { process.kill(+read('pid'), 0); return true } catch { return false } }
const PAGE = 'https://auth.openai.com/oauth/authorize?response_type=code&redirect_uri=http%3A%2F%2F127.0.0.1%3A1455%2Fauth%2Fcallback&state=x'

;(async () => {
  chat.activate({ subscriptions: [], extensionUri: '', globalState: { get: (k, d) => d, update: async () => {} } }, { out: { appendLine() {} }, program: () => fake, changed() {} })
  try {
    chat.sync([{ name: 'm1', self: true, info: { ok: true } }]); const l = chat.links.get('m1'); await until(() => l.up, 30000)
    const me = async () => (await l.ask('accounts')).codex
    check('Codex is listed as not signed in', JSON.stringify(await me()) === '{"in":false,"who":""}', JSON.stringify(await me()))

    put('page', PAGE); let go = chat.signIn('m1', 'codex')
    check('the page of OpenAI opens here', await until(() => read('opened') === PAGE), read('opened') || told.join())
    put('end', 'new@example.com'); let d = await go
    check('and then it is signed in', d.ok && /Signed in to Codex on m1 as new@example.com/.test(told.at(-1)), JSON.stringify([d, told]))
    check('nothing is left running', await until(() => !alive(), 3000))

    put('end', 'other@example.com'); d = await chat.signIn('m1', 'codex', { switchAccount: true })
    check('switching accounts', d.ok && (await me()).who === 'other@example.com', JSON.stringify([d, await me()]))
    await chat.signOut('m1', 'codex'); check('signing out', (await me()).in === false)

    put('end', 'access denied'); d = await chat.signIn('m1', 'codex'); check('a refusal is told with its reason', !d.ok && /access denied/.test(told.at(-1)), JSON.stringify([d, told.at(-1)]))
    put('busy', '1'); d = await chat.signIn('m1', 'codex'); check('so is a port in use', !d.ok && /1455 is in use/.test(told.at(-1)), JSON.stringify([d, told.at(-1)])); put('busy', null)

    put('end', null); put('pid', ''); go = chat.signIn('m1', 'codex'); await until(() => read('pid')); await nap(300); told.length = 0; cancel(); d = await go
    check('Cancel stops it without an error', !d.ok && !told.length && await until(() => !alive(), 3000), JSON.stringify([d, told]))

    put('opened', ''); put('page', 'https://auth.openai.com.evil.example/x'); d = await chat.signIn('m1', 'codex')
    check('another site is not opened', !d.ok && !read('opened') && told.some(m => /Unexpected sign-in page/.test(m)), JSON.stringify([d, told]))
  } catch (e) { bad++; console.log('FAIL', e.stack) }
  for (const x of chat.links.values()) x.stop?.()
  spawnSync('launchctl', ['bootout', `gui/${uid}/${label}`]); await nap(500); fs.rmSync(tmp, { recursive: true, force: true })
  console.log(bad ? `${bad} failed` : 'all good'); process.exit(bad)
})()
