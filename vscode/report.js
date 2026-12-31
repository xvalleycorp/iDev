// Visual Report Viewer: trình bày báo cáo AI (Ask, Review, Cost AI, Audit AI, Dependencies) dễ đọc thay vì Markdown thô.
const vscode = require('vscode')
const crypto = require('crypto')
const chat = require('./chat')

let ctx, o
const tabs = new Map()

class ReportView {
  constructor(panel, meta) {
    Object.assign(this, { panel, meta }); tabs.set(meta.title, this)
    const w = panel.webview, media = vscode.Uri.joinPath(ctx.extensionUri, 'media'), at = f => w.asWebviewUri(vscode.Uri.joinPath(media, f)), nonce = crypto.randomBytes(16).toString('hex')
    w.options = { enableScripts: true, localResourceRoots: [media] }
    panel.title = meta.title.replace(/\.md$/i, '')
    panel.iconPath = vscode.Uri.joinPath(media, 'icon.png')
    w.html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${w.cspSource}; script-src 'nonce-${nonce}'">
<link rel="stylesheet" href="${at('plan.css')}"><link rel="stylesheet" href="${at('report.css')}"></head><body>
<script nonce="${nonce}" src="${at('markdown-it.min.js')}"></script>
<script nonce="${nonce}" src="${at('report.js')}"></script></body></html>`
    w.onDidReceiveMessage(m => this.take(m).catch(e => o.out.appendLine(e.stack || String(e))))
    panel.onDidDispose(() => { tabs.delete(meta.title) })
    this.send()
  }

  send() { this.panel.webview.postMessage({ ev: 'report', ...this.meta }) }

  async take(m) {
    if (m.do === 'ready') return this.send()
    if (m.do === 'copy') { await vscode.env.clipboard.writeText(this.meta.text); vscode.window.setStatusBarMessage('Copied report Markdown.', 4000) }
    if (m.do === 'raw') return o.pageRaw(this.meta.title, this.meta.text)
    if (m.do === 'file' && this.meta.project) {
      const p = this.meta.project
      return chat.openFile({ host: p.host, path: p.path, project: p.name }, `${p.path}/${m.file}`, m.line || 1)
    }
    if (m.do === 'plan' && this.meta.project) return o.plan(this.meta.project)
  }
}

function open(title, text, project = null, kind = '') {
  const inferred = kind || (/^Review/i.test(title) ? 'Review' : /^Cost/i.test(title) ? 'Cost Analysis' : /^(Security|Operations)/i.test(title) ? 'Audit Review' : /^Dependencies/i.test(title) ? 'Dependencies' : 'AI Report')
  const meta = { title, text: String(text || ''), kind: inferred, project: project ? { host: project.host, name: project.name, path: project.path } : null }
  const got = tabs.get(title)
  if (got) { got.meta = meta; got.panel.reveal(); return got.send() }
  new ReportView(vscode.window.createWebviewPanel('idev.report', title.replace(/\.md$/i, ''), vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true, enableFindWidget: true }), meta)
}

function activate(context, tools) { ctx = context; o = tools }

module.exports = { activate, open }
