// Plan: một tab cho mỗi dự án. Dữ liệu là `idev plan --json`, tính lại từ Markdown, git và sổ task mỗi lần mở; tab không giữ gì riêng.
const vscode = require('vscode')
const crypto = require('crypto')
const chat = require('./chat')

let ctx, o
const tabs = new Map()
const text = s => s.trim().replace(/^-+/, '') // idev hiểu dấu gạch đầu là tuỳ chọn

class Plan {
  constructor(p, panel) {
    Object.assign(this, { p, panel, sig: '', at: 0, turn: 0, tries: 0 })
    tabs.set(p.host + p.path, this)
    const w = panel.webview, media = vscode.Uri.joinPath(ctx.extensionUri, 'media'), at = f => w.asWebviewUri(vscode.Uri.joinPath(media, f)), nonce = crypto.randomBytes(16).toString('hex')
    w.options = { enableScripts: true, localResourceRoots: [media] }
    panel.title = `Plan: ${p.name}`; panel.iconPath = vscode.Uri.joinPath(media, 'icon.png')
    w.html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${w.cspSource}; script-src 'nonce-${nonce}'">
<link rel="stylesheet" href="${at('plan.css')}"><link rel="stylesheet" href="${at('deliver.css')}"><link rel="stylesheet" href="${at('now.css')}"></head><body><script nonce="${nonce}" src="${at('plan.js')}"></script><script nonce="${nonce}" src="${at('deliver.js')}"></script><script nonce="${nonce}" src="${at('now.js')}"></script></body></html>`
    w.onDidReceiveMessage(m => this.take(m).catch(e => { o.out.appendLine(e.stack || String(e)); this.post({ ev: 'oops', text: chat.cutOff(e) ? `That did not go through: ${p.host} is not connected. Try again once it is back.` : e.message }); if (chat.cutOff(e)) this.miss(e) }))
    panel.onDidDispose(() => { clearTimeout(this.timer); this.turn++; tabs.delete(p.host + p.path) })
    panel.onDidChangeViewState(() => { if (panel.visible && Date.now() - this.at > 15000) this.load() })
  }

  post(m) { this.panel.webview.postMessage(m) }
  idev(...rest) { return o.idev(o.at('plan', this.p, ...rest)) }

  async load() {
    this.at = Date.now(); clearTimeout(this.timer)
    // Chỉ lần đọc mới nhất được nói: lần cũ có khi còn chờ ssh hơn một phút rồi mới báo hỏng.
    const turn = ++this.turn, slow = setTimeout(() => { if (turn === this.turn && !chat.links.get(this.p.host)?.up) this.post({ ev: 'away', host: this.p.host, trying: true }) }, 3000)
    try { const got = JSON.parse(await this.idev('--json')); if (turn !== this.turn) return; this.away = false; this.tries = 0; this.post({ ev: 'plan', name: this.p.name, host: this.p.host, path: this.p.path, plan: got }); if (this.focus) this.post({ ev: 'focus', ref: this.focus }); this.focus = '' }
    catch (e) { return turn === this.turn && this.miss(e) } finally { clearTimeout(slow) }
    if (this.view) await this.look()
  }

  // Máy chưa lên, hay mạng chưa có sau khi mở máy: nói vậy, rồi tự đọc lại. Hub vừa nối được thì đọc ngay (back).
  miss(e) {
    if (!chat.cutOff(e)) return this.post({ ev: 'oops', load: true, text: e.message })
    this.away = true; this.post({ ev: 'away', host: this.p.host, why: e.message.split('\n').pop() })
    clearTimeout(this.timer); this.timer = setTimeout(() => this.load(), Math.min(5 * 2 ** this.tries++, 60) * 1000)
    chat.reach(this.p.host).catch(() => {})
  }

  // Tab Spec hay Delivery đang mở: chỉ đọc khi cần, vì chúng phải xem lại lịch sử git.
  async look() {
    const view = this.view
    try { this.post({ ev: 'view', view, data: JSON.parse(await this.idev(view, '--json')) }) } catch (e) { this.miss(e) }
  }

  async draft(file) {
    const a = await o.pickAgent(`Propose Items from ${file}: Which Agent?`); if (!a) return
    return this.work(`${chat.AGENTS[a]} is reading ${file}. This can take several minutes…`, () => this.idev('draft', file, a))
  }

  // Báo cáo mở thành tệp chưa lưu, để chủ đọc và sửa trước khi gửi. iDev không tự gửi đi đâu.
  async report(kind, files) {
    if (!kind) kind = (await vscode.window.showQuickPick([{ label: 'Today', k: 'today' }, { label: 'This Week', k: 'week' }, { label: 'This Week, for the Client', k: 'client', description: 'without agents and internal decisions' }], { title: 'Which Report?' }))?.k
    if (!kind) return
    let more = ''
    if (kind === 'handover' && files.length > 1) more = (await vscode.window.showQuickPick([{ label: 'All Plans', k: '-' }, ...files.map(f => ({ label: f, k: f }))], { title: 'Hand Over Which Plan?' }))?.k
    else if (kind !== 'handover') more = (await vscode.window.showQuickPick([{ label: 'Facts Only', k: '-', description: 'computed by iDev, no AI' }, ...Object.entries(chat.AGENTS).map(([k, label]) => ({ label: `Facts and a Summary by ${label}`, k, description: 'uses one turn; sentences that do not match the facts are held back' }))], { title: 'Who Writes It?' }))?.k
    if (more === undefined) return
    const got = await this.work('Writing the report…', () => this.idev('report', kind, ...(more && more !== '-' ? [more] : [])))
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument({ language: 'markdown', content: got }), { preview: false })
    await vscode.commands.executeCommand('markdown.showPreviewToSide')
  }

  // Một lệnh dài: báo trên trang, xong thì đọc lại.
  async work(what, f) { this.post({ ev: 'busy', text: what }); try { return await f() } finally { this.post({ ev: 'busy', text: '' }); await this.load() } }

  async take(m) {
    const p = this.p, call = (...a) => this.idev(...a).then(() => this.load())
    if (m.do === 'ready') this.view = ['specs', 'delivery'].includes(m.view) ? m.view : ''
    if (m.do === 'ready' || m.do === 'refresh') return this.load()
    if (m.do === 'reconnect') { this.tries = 0; this.post({ ev: 'away', host: p.host, trying: true }); await chat.reach(p.host, true); return this.load() }
    if (m.do === 'view') { this.view = ['specs', 'delivery'].includes(m.view) ? m.view : ''; return this.view && this.look() }
    if (m.do === 'draft') return this.draft(m.file)
    if (m.do === 'another') { const f = await vscode.window.showQuickPick(m.files, { title: 'Which File Is the Spec?', placeHolder: 'Markdown files in this project' }); return f && this.draft(f) }
    if (m.do === 'take' || m.do === 'skip') return call(m.do, m.id, m.n)
    if (m.do === 'leave') return call('leave', m.ref)
    if (m.do === 'from') {
      const t = await vscode.window.showInputBox({ title: 'New Plan Item', prompt: `For “${m.title}”. What will be true when it is done?`, ignoreFocusOut: true }); if (!t || !text(t)) return
      await this.idev('from', (await this.idev('add', m.into, text(t))).trim(), m.ref); return this.load()
    }
    if (m.do === 'sweep') {
      if (m.op === 'start' && m.all) {
        const n = Number(m.all), k = Number(m.rounds); if (!Number.isInteger(n) || !Number.isInteger(k) || n < 1) return
        if (await vscode.window.showWarningMessage(`Read all ${n} plans?`, { modal: true, detail: `About ${k} rounds, one Claude and one Antigravity turn each, up to 8 minutes a round (${k > 7 ? `as long as ${Math.ceil(k * 8 / 60)} hours` : 'about an hour at most'}). They only read. It goes on while VS Code is closed, stops at the first failure, and you can stop it here.` }, 'Read All') !== 'Read All') return
        return this.work('Starting…', async () => { await this.idev('sweep', 'start', String(n)); await o.refresh() })
      }
      if (m.op === 'start') return this.work('Starting…', async () => { await this.idev('sweep', 'start', ...(m.file ? [m.file] : [])); await o.refresh() })
      if (m.op === 'stop') { await o.idev(o.at('stop', p, m.id)); await o.refresh(); return this.load() }
      if (m.op === 'answer') return text(m.text) && call('sweep', 'answer', m.id, String(m.n), text(m.text))
      return ['ok', 'done', 'drop', 'keep'].includes(m.op) && this.work('Updating the plan file…', () => this.idev('sweep', m.op, m.id, String(m.n)))
    }
    if (m.do === 'built') { // spec dựng từ mã
      if (m.op === 'read') {
        const all = Number(m.all) || 0, k = all || 3
        if (!m.area && await vscode.window.showWarningMessage(all ? `Write or update all ${all} areas?` : 'Write specs from the code?', { modal: true, detail: `${m.first ? 'Claude first divides the app into areas. Then, for' : 'For'} ${all ? 'each area' : 'the next areas, up to 3'}, Claude writes down what the code does and Antigravity tries to refute it: two or three turns and about 15 minutes an area${k > 4 ? `, so about ${Math.ceil(k / 4)} hours` : ''}. The result goes into docs/specs/built/ in this project, not committed. It goes on while VS Code is closed and you can stop it here.` }, 'Start') !== 'Start') return
        return this.work('Starting…', async () => { await this.idev('built', 'read', ...(m.area ? [m.area] : all ? [String(all)] : [])); await o.refresh() })
      }
      if (m.op === 'map') return this.work('Starting…', async () => { await this.idev('built', 'map'); await o.refresh() })
      if (m.op === 'stop') { await o.idev(o.at('stop', p, m.id)); await o.refresh(); return this.load() }
      if (m.op === 'auto') return call('built', 'auto', m.on ? 'on' : 'off')
      if (m.op === 'fine') return call('built', 'fine', m.ref)
      return m.op === 'wrong' && call('built', 'wrong', m.ref, ...(m.text && text(m.text) ? [text(m.text)] : []))
    }
    if (m.do === 'goalgive') { // mục tiêu AI gộp: vào plan trước, rồi giao như mọi mục khác
      const a = await o.pickAgent('New Task: Which Agent?'); if (!a) return
      return this.work('Starting…', async () => { const ref = (await this.idev('sweep', 'goal', m.id, String(m.n))).trim(); await o.idev(o.at('task', p, a, '--plan', ref, '-'), ''); await o.refresh() })
    }
    if (m.do === 'report') return this.report(m.kind, m.files)
    if (m.do === 'file') return chat.openFile({ host: p.host, path: p.path }, m.path, m.line)
    if (m.do === 'done' || m.do === 'undo') return call(m.do, m.ref)
    if (['note', 'must', 'check', 'add'].includes(m.do)) return text(m.text) && call(m.do, m.ref, text(m.text))
    if (m.do === 'goal') {
      const cmd = await vscode.window.showInputBox({ title: 'Command That Checks This', prompt: m.text, placeHolder: 'npm test -- auth', ignoreFocusOut: true }); return cmd && text(cmd) && call('check', `${m.ref}@${m.n}`, text(cmd))
    }
    if (m.do === 'answer') return text(m.text) && this.work('Sending your answer…', async () => { await this.idev('answer', m.ref, text(m.text)); await o.refresh() })
    if (m.do === 'give') {
      const a = await o.pickAgent('New Task: Which Agent?'); if (!a) return
      const note = await vscode.window.showInputBox({ title: `Give to ${chat.AGENTS[a]}: ${m.title}`, prompt: 'Anything to add? It already gets the item, its conditions and its decisions. Leave empty to start.', ignoreFocusOut: true }); if (note === undefined) return
      return this.work('Starting…', async () => { await o.idev(o.at('task', p, a, '--plan', m.ref, '-'), note); await o.refresh() })
    }
    if (m.do === 'prove') return this.work('Running checks on today\'s code…', () => this.idev('prove', ...(m.ref ? [m.ref] : [])).catch(e => { if (!e.text?.trim()) throw e }))
    if (m.do === 'challenge') {
      const a = await vscode.window.showQuickPick([{ label: 'Whoever Did Not Write It', k: '' }, ...Object.entries(chat.AGENTS).map(([k, label]) => ({ label, k }))], { title: 'Challenge: Which AI?', placeHolder: 'It only reads. Uses one turn of that plan\'s quota.' }); if (!a) return
      return this.work('An independent AI is trying to refute what is claimed as done. This can take several minutes…', () => this.idev('challenge', ...(a.k ? [a.k] : []), ...(m.ref ? [m.ref] : [])))
    }
    if (m.do === 'task') { // View Changes, Review, Merge…: đúng các lệnh của cây bên trái
      if (!['show', 'diff', 'check', 'review', 'merge', 'reply', 'stop', 'drop'].includes(m.op)) return
      const t = o.tasks().find(t => t.host === p.host && t.id === m.id); if (!t) throw new Error('That task was cleaned up. Its evidence is still listed here.')
      await vscode.commands.executeCommand('idev.' + m.op, { data: t })
      return this.load()
    }
    if (m.do === 'stake') { const t = o.tasks().find(t => t.host === p.host && t.id === m.id); if (t && await o.stake(t, await o.facts(t))) return this.load() }
    if (m.do === 'saw') {
      const known = o.tasks().find(t => t.host === p.host && t.id === m.id)
      return o.show(known || { host: p.host, project: p.name, call: p.name, root: p.path, id: m.id })
    }
  }
}

function open(p, ref = '') {
  const t = tabs.get(p.host + p.path)
  if (t) { t.focus = ref; t.panel.reveal(); return t.load() }
  const fresh = new Plan({ host: p.host, name: p.call || p.name, path: p.path }, vscode.window.createWebviewPanel('idev.plan', 'Plan', vscode.ViewColumn.Active, { enableScripts: true, retainContextWhenHidden: true, enableFindWidget: true }))
  fresh.focus = ref
}

// Có task đổi trạng thái thì đọc lại ngay; không thì mỗi phút một lần, vì mã và plan có thể đổi ngoài iDev.
function poke(tasks) {
  for (const t of tabs.values()) {
    const sig = tasks.filter(x => x.host === t.p.host && x.root === t.p.path).map(x => x.id + x.state + x.updated).join()
    if (t.panel.visible && (sig !== t.sig || Date.now() - t.at > 60000)) t.load()
    t.sig = sig
  }
}

const back = host => { for (const t of tabs.values()) if (t.p.host === host && (t.away || !t.tries && Date.now() - t.at > 3000)) t.load() }

function activate(context, tools) {
  ctx = context; o = tools
  ctx.subscriptions.push(vscode.window.registerWebviewPanelSerializer('idev.plan', { deserializeWebviewPanel: async (panel, s) => { if (s?.host && s?.path) new Plan(s, panel); else panel.dispose() } }))
}

module.exports = { activate, open, poke, back, tabs }
