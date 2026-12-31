// Overview Dashboard: một màn hình tổng quan gom Hosts, AI Quotas (Claude + Antigravity), Projects/Plans và Tasks/Challenges.
const vscode = require('vscode')
const crypto = require('crypto')

let ctx, o, tab = null

class Dashboard {
  constructor(panel) {
    this.panel = panel; tab = this
    const w = panel.webview, media = vscode.Uri.joinPath(ctx.extensionUri, 'media'), at = f => w.asWebviewUri(vscode.Uri.joinPath(media, f)), nonce = crypto.randomBytes(16).toString('hex')
    w.options = { enableScripts: true, localResourceRoots: [media] }
    panel.title = 'iDev Overview'
    panel.iconPath = vscode.Uri.joinPath(media, 'icon.png')
    w.html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${w.cspSource}; script-src 'nonce-${nonce}'">
<link rel="stylesheet" href="${at('plan.css')}"><link rel="stylesheet" href="${at('dashboard.css')}"></head><body><script nonce="${nonce}" src="${at('dashboard.js')}"></script></body></html>`
    w.onDidReceiveMessage(m => this.take(m).catch(e => o.out.appendLine(e.stack || String(e))))
    panel.onDidDispose(() => { if (tab === this) tab = null })
  }

  send() { this.panel.webview.postMessage({ ev: 'dash', data: o.snapshot() }) }

  async take(m) {
    if (m.do === 'ready') return this.send()
    if (m.do === 'refresh') { o.refreshQuotas(); await o.refresh(); return this.send() }
    if (m.do === 'cost') return vscode.commands.executeCommand('idev.cost')
    if (m.do === 'audit') return vscode.commands.executeCommand('idev.audit')
    if (m.do === 'plan') {
      const p = o.projects().find(x => x.host === m.host && x.path === m.path)
      if (p) return o.plan(p)
    }
    if (m.do === 'task') {
      const t = o.tasks().find(x => x.host === m.host && x.id === m.id)
      if (t) return o.show(t)
    }
    if (m.do === 'chat') return vscode.commands.executeCommand('idev.openSession', { data: { host: m.host, id: m.id } })
    if (m.do === 'switchAccount') return vscode.commands.executeCommand('idev.switchAccount', { data: { host: m.host, agent: m.agent } })
  }
}

function open() {
  if (tab) { tab.panel.reveal(); return tab.send() }
  new Dashboard(vscode.window.createWebviewPanel('idev.dashboard', 'iDev Overview', vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true, enableFindWidget: true }))
}

const poke = () => { if (tab) tab.send() }
function activate(context, tools) { ctx = context; o = tools }

module.exports = { activate, open, poke }
