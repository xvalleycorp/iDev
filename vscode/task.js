// Task / Challenge / Review / Ask: trình bày trực quan, dễ đọc và thao tác thay vì đổ cả trang Markdown thô.
// Số liệu lấy từ `idev show ID --json`.
const vscode = require('vscode')
const chat = require('./chat')
const words = require('./words')
const { tr } = words

let ctx, o
const tabs = new Map()
const key = t => `${t.host}\n${t.id}`
const kind = k => ({ review: tr('Review'), challenge: tr('Challenge'), doubt: tr('Second Opinion'), sweep: tr('Plan Sweep'), loophole: tr('Loopholes'), weigh: tr('Evidence') })[k]

class TaskView {
  constructor(panel, t) {
    Object.assign(this, { panel, t, info: null }); tabs.set(key(t), this)
    const w = panel.webview, media = vscode.Uri.joinPath(ctx.extensionUri, 'media')
    panel.iconPath = vscode.Uri.joinPath(media, 'icon.png')
    words.page(panel, media, { css: ['plan.css', 'task.css'], js: ['markdown-it.min.js', 'task.js'], name: () => { panel.title = `${kind(t.kind) || tr('Task')}: ${t.call || t.project || t.id}` } })
    w.onDidReceiveMessage(m => this.take(m).catch(e => { o.out.appendLine(e.stack || String(e)); this.post({ ev: 'oops', text: e.message }) }))
    panel.onDidDispose(() => { tabs.delete(key(t)) })
  }

  post(m) { this.panel.webview.postMessage(m) }
  async work(what, f) { this.post({ ev: 'busy', text: what }); try { return await f() } finally { this.post({ ev: 'busy', text: '' }) } }

  async load() {
    await this.work(tr('Loading task…'), async () => {
      const info = JSON.parse(await o.idev(o.at('show', this.t, this.t.id, '--json')))
      this.info = info
      this.panel.title = `${kind(info.kind) || info.title || this.t.id} · ${this.t.call || info.project}`
      this.post({ ev: 'task', task: { ...this.t, ...info } })
    })
  }

  async take(m) {
    const t = { ...this.t, ...(this.info || {}) }
    if (m.do === 'ready' || m.do === 'refresh') return this.load()
    if (m.do === 'diff') return o.run.diff({ data: t })
    if (m.do === 'review') return o.run.review({ data: t })
    if (m.do === 'check') { await o.run.check({ data: t }); return this.load() }
    if (m.do === 'merge') { await o.run.merge({ data: t }); return this.load() }
    if (m.do === 'reply') { await o.run.reply({ data: t }); return this.load() }
    if (m.do === 'stop') { await o.run.stop({ data: t }); return this.load() }
    if (m.do === 'raw') return (o.pageRaw || o.page)(`${t.call || t.project} ${t.id}.md`, await o.idev(o.at('show', t, t.id)))
    if (m.do === 'plan') {
      const p = o.projects().find(p => p.host === t.host && p.path === t.root) || { host: t.host, name: t.call || t.project, path: t.root }
      return o.plan(p, m.ref || '')
    }
    if (m.do === 'untick') {
      const p = o.projects().find(p => p.host === t.host && p.path === t.root)
      if (!p) throw new Error(tr('{0} on {1} is not in iDev.', t.project, t.host))
      await this.work(tr('Updating plan…'), () => o.idev(o.at('plan', p, 'undo', m.ref)))
      this.post({ ev: 'done', kind: 'untick', ref: m.ref })
      vscode.window.showInformationMessage(tr("Unticked item in {0}'s plan (not committed).", p.name), tr('Open Plan')).then(x => x && o.plan(p, m.ref))
      return
    }
    if (m.do === 'file') {
      const p = o.projects().find(p => p.host === t.host && p.path === t.root) || { host: t.host, name: t.call || t.project, path: t.root }
      return chat.openFile({ host: p.host, path: p.path, project: p.name }, `${p.path}/${m.file}`, m.line || 1)
    }
    if (m.do === 'addGap') {
      const p = o.projects().find(p => p.host === t.host && p.path === t.root)
      if (!p) throw new Error(tr('{0} on {1} is not in iDev.', t.project, t.host))
      const ref = await o.idev(o.at('plan', p, 'add', 'docs/plans/gaps.md', String(m.text || '').trim().replace(/^-+/, '')))
      this.post({ ev: 'done', kind: 'gap', idx: m.idx })
      vscode.window.showInformationMessage(tr('Added gap to the plan of {0}, not committed.', p.name), tr('Open Plan')).then(x => x && o.plan(p, ref.trim()))
    }
  }
}

async function open(t) {
  if (t.write || t.about) {
    const i = await o.facts(t.write ? t : { ...t, id: t.about }).catch(() => ({}))
    if (i.reviews?.length && !await o.stake(t.write ? t : { ...t, id: t.about }, i)) return
  }
  const k = key(t), got = tabs.get(k)
  if (got) { got.panel.reveal(); return got.load() }
  new TaskView(vscode.window.createWebviewPanel('idev.task', `${t.call || t.project || t.id}`, vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true, enableFindWidget: true }), t)
}

function activate(context, tools) { ctx = context; o = tools }

module.exports = { activate, open, tabs }
