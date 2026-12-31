// Ngôn ngữ của giao diện: đọc cài đặt idev.displayLanguage, nạp từ điển, và dựng lại các trang đang mở khi chủ đổi. Việc tra chữ nằm ở media/l10n.js.
// Tên lệnh trong menu và trang Settings là của package.json: VS Code chỉ dịch chúng theo ngôn ngữ của chính nó (package.nls.*.json).
const vscode = require('vscode')
const crypto = require('crypto')
const fs = require('fs')
const path = require('path')
const l10n = require('./media/l10n')

const CODES = ['en', 'vi', 'zh-cn', 'zh-tw', 'ja', 'ko', 'th', 'id', 'es', 'pt-br', 'fr', 'de']
const file = name => path.join(__dirname, 'l10n', name + '.json'), read = name => JSON.parse(fs.readFileSync(file(name), 'utf8'))
let dict = {}, hosts = []

// Auto là theo VS Code: đúng mã trước, rồi tới mã cùng tiếng (pt → pt-br, zh-hk → zh-tw).
function pick(want, editor) {
  if (CODES.includes(want)) return want
  const e = String(editor || '').toLowerCase(), base = e.split('-')[0]
  return CODES.includes(e) ? e : base === 'zh' ? /hant|hk|mo/.test(e) ? 'zh-tw' : 'zh-cn' : CODES.find(c => c.split('-')[0] === base) || 'en'
}
function load() {
  const code = pick(vscode.workspace.getConfiguration('idev').get('displayLanguage'), vscode.env.language), was = l10n.now()
  try { hosts = read('hosts'); dict = code === 'en' ? {} : read(code); l10n.use(code, dict, hosts) } catch { dict = {}; l10n.use('en') } // từ điển hỏng thì vẫn dùng được, bằng tiếng Anh
  return l10n.now() !== was
}

// Mọi trang dựng ở đây: cùng một CSP, cùng cách đưa chữ vào. name() đặt lại tên tab.
const pages = new Set()
function page(panel, media, { css, js, name, images }) {
  const w = panel.webview, at = f => w.asWebviewUri(vscode.Uri.joinPath(media, f))
  w.options = { enableScripts: true, localResourceRoots: [media] }
  const draw = () => {
    const nonce = crypto.randomBytes(16).toString('hex'), code = l10n.now(), run = f => `<script nonce="${nonce}" src="${at(f)}"></script>`
    const data = code === 'en' ? '' : `<script type="application/json" id="l10n">${JSON.stringify({ code, words: dict, hosts }).replace(/</g, '\\u003c')}</script>`
    name?.()
    w.html = `<!DOCTYPE html><html lang="${code}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; ${images ? 'img-src data:; ' : ''}style-src ${w.cspSource}; script-src 'nonce-${nonce}'">
${css.map(f => `<link rel="stylesheet" href="${at(f)}">`).join('')}</head><body>${data}${['l10n.js', ...js].map(run).join('')}</body></html>`
  }
  pages.add(draw); panel.onDidDispose(() => pages.delete(draw)); draw()
}

load()
function activate(ctx, changed) {
  ctx.subscriptions.push(vscode.workspace.onDidChangeConfiguration(e => { if (e.affectsConfiguration('idev.displayLanguage') && load()) { for (const draw of pages) draw(); changed() } }))
}

module.exports = { ...l10n, activate, page, pick, CODES }
