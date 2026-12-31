// Mở VS Code riêng với bài test, chụp khi được yêu cầu. node test/look.js <chat|remote|hands|usage|plan|cost> <thư mục ra> [folder-uri]
const { spawn } = require('child_process'), fs = require('fs'), path = require('path')
const port = 9341 + process.pid % 600 // hai bài thử chạy cùng lúc không giành nhau một cổng
const [which, out, uri] = process.argv.slice(2), driven = ['audit', 'hands', 'usage', 'plan', 'cost', 'deliver', 'waiting', 'now', 'built', 'shots', 'lang'].includes(which), real = which === 'shots', log = path.join(out, which + '.log'), nap = ms => new Promise(r => setTimeout(r, ms))
fs.mkdirSync(out, { recursive: true }); for (const f of [log, log + '.want']) fs.rmSync(f, { force: true })
const user = path.join(out, 'user'); fs.mkdirSync(path.join(user, 'User'), { recursive: true })
fs.writeFileSync(path.join(user, 'User/settings.json'), JSON.stringify({ 'workbench.startupEditor': 'none', 'workbench.colorTheme': process.env.THEME || 'Default Dark Modern', 'security.workspace.trust.enabled': false, 'telemetry.telemetryLevel': 'off', 'update.mode': 'none', 'extensions.autoUpdate': false, 'chat.disableAIFeatures': true, 'window.commandCenter': false, 'window.dialogStyle': 'custom', 'files.simpleDialog.enable': true, 'workbench.secondarySideBar.defaultVisibility': 'hidden', ...(which === 'shots' ? { 'window.zoomLevel': -1 } : {}), ...(process.env.IDEV_TEST_IDEV ? { 'idev.path': process.env.IDEV_TEST_IDEV } : {}), ...(process.env.LOOK_LANG ? { 'idev.displayLanguage': process.env.LOOK_LANG } : {}) }))
// Ảnh giới thiệu thì cài iDev như bản người dùng cài, để thanh tiêu đề không ghi Extension Development Host.
if (real) for (const [name, from] of [['stevevu.idev-0.0.1', '..'], ['test.idev-driver-0.0.1', 'driver']]) fs.cpSync(path.join(__dirname, from), path.join(out, 'extensions', name), { recursive: true, filter: f => !/\.vsix$|\/test$|\/design$/.test(f) || from === 'driver' })
const p = spawn('/Applications/Visual Studio Code.app/Contents/MacOS/Code', [...(uri ? ['--folder-uri', uri] : []), '--user-data-dir', user, ...(driven ? ['--extensions-dir', path.join(out, 'extensions')] : []), ...(real ? [] : ['--extensionDevelopmentPath=' + path.join(__dirname, '..')]), ...(real ? [] : driven ? ['--extensionDevelopmentPath=' + path.join(__dirname, 'driver')] : ['--extensionTestsPath=' + path.join(__dirname, 'chat.js')]), '--remote-debugging-port=' + port, `--window-size=${process.env.LOOK_SIZE || '1400,900'}`, ...(real ? ['--force-device-scale-factor=2'] : []), '--skip-welcome', '--skip-release-notes', '--disable-workspace-trust'], { env: { ...process.env, IDEV_TEST_LOG: log, ...(driven ? { IDEV_TEST_SCRIPT: path.join(__dirname, which + '.js') } : {}), IDEV_TEST_PATH: path.join(require('os').homedir(), '.idev/thu'), ELECTRON_RUN_AS_NODE: undefined }, stdio: 'ignore' })
let over = false; p.on('exit', () => { over = true })
const pages = async () => (await (await fetch(`http://127.0.0.1:${port}/json`)).json())
const session = async t => {
  const w = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => { w.onopen = r }); let id = 0
  const send = (method, params = {}) => new Promise(r => { const n = ++id; w.addEventListener('message', m => { const d = JSON.parse(m.data); if (d.id === n) r(d.result) }); w.send(JSON.stringify({ id: n, method, params })) })
  return { send, eval: async e => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }))?.result?.value, close: () => w.close() }
}
// LOOK_LANG=vi: chạy bài thử với giao diện tiếng Việt. Bài thử vẫn gọi nút bằng tên tiếng Anh, ở đây đổi sang tên đang hiện; chỗ trống trong câu cũng được đổi.
const tongue = process.env.LOOK_LANG, words = tongue ? JSON.parse(fs.readFileSync(path.join(__dirname, '../l10n', tongue + '.json'), 'utf8')) : {}
const shapes = Object.keys(words).filter(k => /\{\d\}/.test(k)).flatMap(k => k.split('|').map((s, i) => [s, words[k].split('|').at(i ? -1 : 0)])).sort((a, b) => b[0].length - a[0].length).map(([s, to]) => [new RegExp(`^${s.split(/\{\d\}/).map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+?)')}$`), [...s.matchAll(/\{(\d)\}/g)].map(m => m[1]), to])
const say = x => { if (words[x]) return words[x]; for (const [r, at, to] of shapes) { const m = r.exec(x); if (m && at.length < 9 && !/^\{\d\}( ?\{\d\})*$/.test(to)) return to.replace(/\{(\d)\}/g, (_, i) => { const v = m[at.indexOf(i) + 1]; return v === x ? v : say(v) }) } return x }
// key:Enter | text:abc | all:abc (thay cả ô) | click:CSS:chữ | see:CSS:chữ | paste:lời kèm ảnh | send: — chuột và phím thật
const press = async what => {
  const [, op, arg] = /^(\w+):([^]*)$/.exec(what), all = await pages(), s = await session(all.find(t => t.type === 'page' && /workbench/.test(t.url)))
  const enter = async x => { for (const type of ['rawKeyDown', 'char', 'keyUp']) await x.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: type === 'char' ? '\r' : undefined }) }
  let got = ''
  if (op === 'key') await enter(s)
  else if (op === 'text') await s.send('Input.insertText', { text: arg })
  else if (op === 'all') { await s.eval(`document.querySelector('.quick-input-widget input').select()`); await s.send('Input.insertText', { text: arg }) }
  else if (op === 'click' || op === 'see') {
    const i = arg.indexOf(':'), at = await s.eval(`(() => { const n = [...document.querySelectorAll(${JSON.stringify(arg.slice(0, i))})].find(n => n.offsetParent !== null && n.textContent.includes(${JSON.stringify(say(arg.slice(i + 1)))})); if (!n) return null; const r = n.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()`)
    got = at ? 'yes' : 'no'
    if (at && op === 'click') for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await s.send('Input.dispatchMouseEvent', { type, x: at[0], y: at[1], button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 })
  } else if (op === 'open' || op === 'starts') { // open:CSS — mở một <details> hay bấm một nút rồi cuộn tới; starts:CHỮ — bấm nút có chữ bắt đầu như vậy
    for (const t of all.filter(t => t.type === 'iframe' && /vscode-webview/.test(t.url))) {
      const w = await session(t); got = await w.eval(`(() => { const d = document.getElementById('active-frame')?.contentDocument, n = ${op === 'open'} ? d?.querySelector(${JSON.stringify(arg)}) : [...(d?.querySelectorAll('button') || [])].find(b => b.textContent.startsWith(${JSON.stringify(say(arg))})); if (!n) return ''; ${op === 'open'} ? (n.tagName === 'DETAILS' ? n.open = true : n.click(), n.scrollIntoView()) : n.click(); return 'yes' })()`) || got; w.close(); if (got) break
    }
  } else if (op === 'has') { // has:CHỮ — trang nào đang mở có chữ đó không, trả về mã ngôn ngữ của trang
    for (const t of all.filter(t => t.type === 'iframe' && /vscode-webview/.test(t.url))) {
      const w = await session(t); got = await w.eval(`(() => { const d = document.getElementById('active-frame')?.contentDocument; return d?.body?.innerText.includes(${JSON.stringify(arg)}) ? d.documentElement.lang : '' })()`) || got; w.close(); if (got) break
    }
  } else if (op === 'tab') { // nhấn Tab trong ô soạn: trả về chữ mờ trước đó và chữ trong ô sau đó, rồi để ô trống lại
    for (const t of all.filter(t => t.type === 'iframe' && /vscode-webview/.test(t.url))) {
      const w = await session(t); got = await w.eval(`(() => { const f = document.getElementById('active-frame'), t = f?.contentDocument?.querySelector('#box textarea'); if (!t) return ''; const was = t.placeholder; t.dispatchEvent(new f.contentWindow.KeyboardEvent('keydown', { key: 'Tab', cancelable: true, bubbles: true })); const now = t.value; t.value = ''; t.dispatchEvent(new f.contentWindow.Event('input')); return was + '|' + now })()`) || got; w.close(); if (got) break
    }
  } else if (op === 'type') { // gõ vào ô nhập của khung chat rồi Enter
    for (const t of all.filter(t => t.type === 'iframe' && /vscode-webview/.test(t.url))) {
      const w = await session(t); got = await w.eval(`(() => { const f = document.getElementById('active-frame'), t = f?.contentDocument?.querySelector('#box textarea'); if (!t) return ''; t.value = ${JSON.stringify(arg)}; t.dispatchEvent(new f.contentWindow.Event('input')); t.dispatchEvent(new f.contentWindow.KeyboardEvent('keydown', { key: 'Enter', cancelable: true })); return t.value ? 'still there' : 'yes' })()`) || got
      w.close(); if (got) break
    }
  } else if (op === 'foot') { // huy hiệu agent, tên model, vòng ngữ cảnh; rồi các nút còn lại trên đầu trang
    for (const t of all.filter(t => t.type === 'iframe' && /vscode-webview/.test(t.url))) {
      const w = await session(t); got = await w.eval(`(() => { const d = document.getElementById('active-frame')?.contentDocument, q = x => d.querySelector(x); if (!d || !q('#bar .who')) return ''; return [q('#bar .who').textContent, q('#bar .who').title, q('#picks .model').selectedOptions[0].text, q('#bar .ring').textContent, q('#bar .ring .arc').getAttribute('stroke-dasharray'), [...d.querySelectorAll('header button')].map(b => b.textContent)].join('|') })()`) || got; w.close(); if (got) break
    }
  } else if (op === 'shield') { // khiên trên thanh nói mức nào; mở danh sách ra thì mỗi mức một màu tô riêng
    for (const t of all.filter(t => t.type === 'iframe' && /vscode-webview/.test(t.url))) {
      const w = await session(t); got = await w.eval(`(() => { const d = document.getElementById('active-frame')?.contentDocument, m = d?.querySelector('#bar .mode'); if (!m) return ''; const fill = n => d.defaultView.getComputedStyle(n).fill, was = d.getElementById('modes').hidden; if (was) m.click(); const all = [...d.querySelectorAll('#modes .shield')], on = m.querySelector('.shield'); const r = on.getAttribute('class').replace('shield lv-', '') + ', ' + all.length + ' levels, ' + new Set(all.map(fill).filter(c => c !== 'none')).size + ' colours'; if (was) m.click(); return r })()`) || got; w.close(); if (got) break
    }
  } else if (op === 'bar') { // bar:RỘNG — thu khung chat còn chừng đó, trả về thanh dưới ô nhập có nằm trên một hàng và không tràn không
    for (const t of all.filter(t => t.type === 'iframe' && /vscode-webview/.test(t.url))) {
      const w = await session(t); // Ép trạng thái đang gõ thay vì bấm chuột: cửa sổ thử nằm dưới cửa sổ khác thì trình duyệt không vẽ focus.
      const pick = q => w.send('Runtime.evaluate', { expression: `document.getElementById('active-frame')?.contentDocument.querySelector('${q}')` }), frame = () => w.eval(`(() => { const d = document.getElementById('active-frame')?.contentDocument, b = d?.getElementById('box'); if (!b) return ''; const c = x => d.defaultView.getComputedStyle(x); return c(b.querySelector('textarea')).outlineStyle + ' ' + c(b).borderColor + ' ' + c(b).outlineStyle })()`)
      const calm = await frame(); if (!calm) { w.close(); continue }
      await w.send('DOM.enable'); await w.send('CSS.enable'); await w.send('DOM.getDocument', { depth: 0 }); let forced = 0
      for (const [q, on] of [['#box', ['focus-within']], ['#box textarea', ['focus', 'focus-visible']]]) { const { nodeId } = await w.send('DOM.requestNode', { objectId: (await pick(q)).result.objectId }); if (await w.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: on })) forced++ }
      await nap(200); const lit = await frame()
      got = await w.eval(`(async () => { const d = document.getElementById('active-frame')?.contentDocument, b = d?.getElementById('bar'); if (!b) return ''
        d.body.style.width = ${+arg} ? '${+arg}px' : ''; await new Promise(r => setTimeout(r, 300))
        const edge = b.getBoundingClientRect(), kids = [...b.querySelectorAll('select, button')].filter(n => n.offsetParent).map(n => ({ n: n.getAttribute('aria-label'), r: n.getBoundingClientRect() }))
        const bad = kids.filter(({ r }, i) => r.width < 20 || r.left < edge.left - 1 || r.right > edge.right + 1 || Math.abs((r.top + r.bottom) - (kids[0].r.top + kids[0].r.bottom)) > 2 || i && r.left < kids[i - 1].r.right - 1)
        return kids.length < 4 ? 'only ' + kids.map(k => k.n) : bad.length || edge.height > 36 ? 'bad ' + edge.height + ' ' + bad.map(k => k.n + ' ' + Math.round(k.r.left) + '-' + Math.round(k.r.right)) : 'one row' })()`) || got
      if (forced !== 2) got = 'could not force focus'; else if (!lit.startsWith('none ') || lit !== calm) got = `the frame changes while typing: ${calm} -> ${lit}`
      w.close(); if (got) break
    }
  } else if (op === 'paste' || op === 'send' || op === 'web') {
    for (const t of all.filter(t => t.type === 'iframe' && /vscode-webview/.test(t.url))) {
      const w = await session(t)
      const done = await w.eval(op === 'web' ? `(() => { const b = [...(document.getElementById('active-frame')?.contentDocument.querySelectorAll('button') || [])].find(b => b.textContent === ${JSON.stringify(say(arg))} || !b.textContent && b.getAttribute('aria-label') === ${JSON.stringify(say(arg))}); b?.click(); return !!b })()` : op === 'send' ? `(() => { const d = document.getElementById('active-frame')?.contentDocument, b = d && [...d.querySelectorAll('#bar button')].find(b => b.textContent === 'Send'); if (!b || !d.querySelector('#shots img')) return false; b.click(); return true })()`
        : `(async () => { const f = document.getElementById('active-frame'), d = f?.contentDocument, t = d?.querySelector('textarea'); if (!t || d.querySelector('.user')) return false
            const c = d.createElement('canvas'); c.width = 420; c.height = 160; const g = c.getContext('2d'); g.fillStyle = '#ffe600'; g.fillRect(0, 0, 420, 160); g.fillStyle = '#000'; g.font = 'bold 90px Helvetica'; g.fillText('MANGO', 30, 110)
            const b = await new Promise(r => c.toBlob(r, 'image/png')), x = new f.contentWindow.DataTransfer(); x.items.add(new f.contentWindow.File([b], 'a.png', { type: 'image/png' }))
            t.value = ${JSON.stringify(arg)}; t.dispatchEvent(new f.contentWindow.ClipboardEvent('paste', { clipboardData: x, bubbles: true, cancelable: true })); return true })()`)
      w.close(); if (done) { got = 'yes'; break }
    }
  }
  s.close(); fs.writeFileSync(log + '.got', got)
}
const shoot = async name => {
  const t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page' && /workbench/.test(t.url)), w = new WebSocket(t.webSocketDebuggerUrl)
  await new Promise(r => { w.onopen = r }); w.send(JSON.stringify({ id: 1, method: 'Page.captureScreenshot', params: { format: 'png' } }))
  const d = await new Promise(r => { w.onmessage = m => { const x = JSON.parse(m.data); if (x.id === 1) r(x) } }); fs.writeFileSync(path.join(out, `${which}-${name}.png`), Buffer.from(d.result.data, 'base64')); w.close()
}
;(async () => {
  for (let i = 0; i < 1500 && !over; i++) {
    if (fs.existsSync(log + '.want')) { const n = fs.readFileSync(log + '.want', 'utf8'); if (n) { try { await (/^[a-z]+:/.test(n) ? press(n) : shoot(n)) } catch (e) { console.log('no screenshot', n, e.message) } fs.rmSync(log + '.want', { force: true }) } }
    await nap(200)
  }
  if (!over) p.kill(); console.log(fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : 'no log')
})()
