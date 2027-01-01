// Khung chat chung cho Claude Code và Antigravity. Nội dung agent trả về không đáng tin: chỉ đưa vào DOM bằng
// textContent hoặc qua markdown-it với html tắt; CSP chặn mọi thứ tải từ ngoài.
const api = acquireVsCodeApi(), { tr, plural, heard } = L10N
const el = (tag, cls, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; n.append(...kids.filter(k => k != null)); return n }
const button = (text, cls, f) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = f; return b }
const post = (what, more) => api.postMessage({ do: what, ...more })

const md = window.markdownit({ html: false, linkify: true, breaks: false }).disable('image')
md.linkify.set({ fuzzyLink: false, fuzzyEmail: false })
const draw = (node, text) => {
  node.innerHTML = md.render(text)
  for (const p of node.querySelectorAll('pre')) {
    const box = el('div', 'code'); p.replaceWith(box)
    box.append(p, button(tr('Copy'), 'quiet', e => { post('copy', { text: p.textContent }); e.target.textContent = tr('Copied'); setTimeout(() => { e.target.textContent = tr('Copy') }, 1200) }))
  }
  for (const c of node.querySelectorAll(':not(pre) > code')) if (/^[\w@.~/ -]*[\w-]+\.[A-Za-z]\w{0,9}(:\d+)?(-\d+)?$/.test(c.textContent) && (c.textContent.includes('/') || /\.(js|jsx|ts|tsx|mjs|cjs|py|swift|md|json|ya?ml|toml|html|css|scss|sh|zsh|go|rs|java|kt|c|h|cpp|hpp|m|mm|rb|php|sql|txt|conf|env|plist|xml|vue|svelte|lock|cfg|ini|csv|log)(:|$)/i.test(c.textContent))) c.classList.add('path')
}

const where = el('span', 'where'), log = el('div'), main = el('main'), foot = el('div'), asks = el('div'), queued = el('ul', 'queued')
const text = el('textarea'), bar = el('div'), picks = el('span'), shots = el('div'), menu = el('div'), offline = el('div'), send = button('', 'main icon', () => submit()), stop = button('', 'icon', () => post('cancel'))
log.id = 'log'; foot.id = 'foot'; bar.id = 'bar'; shots.id = 'shots'; menu.id = 'menu'; offline.id = 'link'; menu.hidden = offline.hidden = queued.hidden = true
// Mất nối: nói rõ đang chờ máy nào và vì sao. Lượt bị đứt vì máy khởi động lại: một nút để làm tiếp.
const linkSays = el('span', 'says'), linkWhy = el('span', 'why'), again = button(tr('Reconnect'), 'main', () => { again.disabled = true; post('reconnect') }); offline.append(linkSays, linkWhy, el('span', 'gap'), again); offline.setAttribute('role', 'status')
const cut = el('div', '', el('span', '', tr('The last turn did not finish.')), el('span', 'gap'), button(tr('Resume'), 'main', e => { e.target.disabled = true; post('resume') })); cut.id = 'cut'; cut.hidden = true
text.rows = 1; text.setAttribute('aria-label', tr('Message'))
const icon = d => { const n = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(n.namespaceURI, 'path'); n.setAttribute('viewBox', '0 0 16 16'); n.setAttribute('aria-hidden', 'true'); p.setAttribute('d', d); n.append(p); return n }
const named = (b, name, tip = name) => { b.title = tip; b.setAttribute('aria-label', name) }
send.append(icon('M8 13V3.5M3.8 7.5 8 3.3l4.2 4.2')); stop.append(icon('M4.5 4.5h7v7h-7z')); stop.classList.add('stop'); named(send, tr('Send')); named(stop, tr('Stop'), tr('Stop (Esc)'))
const box = el('div', '', shots, text, bar); box.id = 'box'
// Màu khiên theo mức tự chủ, để nhận ra cả khi tên chế độ bị ẩn vì chật: chỉ lập kế hoạch, hỏi từng việc, tự sửa tệp, tự động, bỏ mọi câu hỏi.
const level = v => /bypass|yolo|dangerous/i.test(v) ? 'free' : /plan/i.test(v) ? 'plan' : /accept.?edits/i.test(v) ? 'edits' : /auto|dont.?ask/i.test(v) ? 'auto' : /default|manual|ask/i.test(v) ? 'asks' : ''
// Chế độ kiểm soát là chế độ gốc của chính agent, tên và mô tả do agent đưa ra: hỏi từng việc, tự nhận sửa tệp, tự động, chỉ lập kế hoạch…
const modeName = el('span'), mode = button('', 'mode', () => modes.hidden ? showModes() : hideModes()), modes = el('div'); shield = v => { const n = icon('M8 1.8 13 3.7v4c0 3.1-2 5.4-5 6.5-3-1.1-5-3.4-5-6.5v-4z'); n.setAttribute('class', `shield lv-${level(v)}`); return n }; mode.append(shield(''), modeName); modes.id = 'modes'; modes.hidden = mode.hidden = true
modes.setAttribute('role', 'menu'); mode.setAttribute('aria-haspopup', 'menu')
// Vòng tròn cho biết ngữ cảnh đã đầy bao nhiêu; bấm vào mở bảng thống kê context kiểu Claude và cấu hình AutoCompact.
const full100 = el('span'), compact = button('', 'ring', () => ctxPop.hidden ? openContext() : hideContext()), who = el('span', 'who')
const ctxPop = el('div'); ctxPop.id = 'ctx-pop'; ctxPop.hidden = true; ctxPop.setAttribute('role', 'dialog'); ctxPop.setAttribute('aria-label', tr('Context usage and AutoCompact'))
compact.setAttribute('aria-haspopup', 'dialog'); compact.setAttribute('aria-expanded', 'false')
{ const s = icon(''), c = cls => { const n = document.createElementNS(s.namespaceURI, 'circle'); for (const [k, v] of Object.entries({ class: cls, cx: 8, cy: 8, r: 6, pathLength: 100 })) n.setAttribute(k, v); return n }; s.replaceChildren(c('track'), c('arc')); compact.append(s, full100) }
who.setAttribute('role', 'img')
picks.id = 'picks'; bar.append(who, picks, el('span', 'gap'), compact, mode, stop, send) // một hàng duy nhất: chật thì tên dài bị cắt, không xuống dòng
main.append(log)
const unsent = el('ul', 'queued unsent'); unsent.hidden = true
// Gợi ý model trước tin đầu tiên. Bấm thì đổi, không bấm thì cứ gửi như thường.
const hint = el('div'), hintSays = el('span', 'says'), hintUse = button('', '', () => { const x = hint.pick; done(); if (x.cold) return moveOn(); post('suggested', { model: x.model, effort: x.effort }); text.focus() }), hintKeep = button('', 'quiet', () => { done(); text.focus() })
const done = () => { hint.over = true; hint.hidden = true }
hint.id = 'hint'; hint.hidden = true; hintSays.setAttribute('role', 'status'); hint.append(hintSays, el('span', 'acts', hintUse, hintKeep))
// Quay lại phiên dài sau hơn một giờ: cache đã hết hạn, tin tới phải nạp lại tất cả. Phiên mới mang theo lời dẫn ngắn, chữ đang gõ cũng đi theo.
const cold = () => S.usage?.used >= 1e5 && Date.now() / 1000 - S.chat.updated > 3600 ? { cold: true, why: tr('This session holds {0} tokens, and Claude has to load them all again after the break. For a new topic, a new session uses less of your limit.', fmtTok(S.usage.used)) } : null
const moveOn = () => { post('continue', { text: text.value }); text.value = ''; size(); hide() }
function advise() {
  const calm = S && S.suggests && S.chat.agent === 'claude' && S.state === 'idle' && !held.length && !S.queue?.length && !hint.over
  const x = !calm ? null : S.events.some(e => e.t === 'user') ? cold() : window.suggest(text.value, S.options)
  hint.pick = x; hint.hidden = !x; if (!x) return
  if (hintSays.textContent !== x.why) hintSays.textContent = x.why
  hintUse.textContent = x.cold ? tr('New Session') : tr('Use {0}, {1}', x.name, x.effort); hintKeep.textContent = x.cold ? tr('Keep Going') : tr('Keep {0}', x.now[0].toUpperCase() + x.now.slice(1))
}
foot.append(asks, cut, queued, unsent, menu, modes, ctxPop, hint, box)
// Đánh dấu session để mở nhanh từ nhóm Favorites trên cây, ngang hàng với các máy.
const fav = button('', 'quiet fav', () => post('star', { on: fav.getAttribute('aria-pressed') !== 'true' })); fav.append(icon('M8 1.9l1.9 3.9 4.2.6-3 3 .7 4.2L8 11.6l-3.8 2 .7-4.2-3-3 4.2-.6z'), tr('Favorite')); fav.disabled = true
const starred = on => { fav.disabled = false; fav.setAttribute('aria-pressed', String(on)); fav.title = on ? tr('Remove from Favorites') : tr('Add to Favorites, at the top of the iDev panel') }
const AGENT_LABEL = { claude: 'Claude Code', agy: 'Antigravity', codex: 'Codex' }
const agentPick = el('select', 'agent-pick')
agentPick.setAttribute('aria-label', tr('Switch agent'))
agentPick.title = tr('Switch agent in this session (keeps history and sends a context summary). Works even while a turn is running.')
agentPick.onchange = () => {
  if (!S || !agentPick.value || agentPick.value === S.chat.agent) return
  post('switchAgent', { agent: agentPick.value })
}
const hybridBtn = button(tr('Hybrid'), 'quiet hybrid', () => { if (!S) return; post('hybrid', { on: hybridBtn.getAttribute('aria-pressed') !== 'true' }) }); hybridBtn.disabled = true; hybridBtn.title = tr('Hybrid Auto: automatically switch to another installed agent if one hits a quota or auth limit. Prefix a message with /claude, /agy, or /codex to route one turn.')
document.body.append(el('header', '', where, el('span', 'gap'), hybridBtn, agentPick, fav, button(tr('New Session'), 'quiet', () => post('new'))), offline, main, foot)

let S = null, nodes = [], images = [], wants = new Map(), pin = true
const keep = more => api.setState({ ...api.getState(), ...more })

// ---------------------------------------------------------------- nhật ký

const lines = (a, b) => { // so dòng gọn: bỏ đầu và đuôi giống nhau, phần giữa dùng LCS nếu đủ nhỏ
  a = a ? a.split('\n') : []; b = b ? b.split('\n') : []
  let s = 0, e = 0
  while (s < a.length && s < b.length && a[s] === b[s]) s++
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++
  const x = a.slice(s, a.length - e), y = b.slice(s, b.length - e), got = []
  if (x.length * y.length < 400000) {
    const t = Array.from({ length: x.length + 1 }, () => new Uint32Array(y.length + 1))
    for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) t[i][j] = x[i] === y[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1])
    let i = 0, j = 0
    while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && x[i] === y[j]) { got.push([' ', x[i++]]); j++ }
      else if (i < x.length && (j >= y.length || t[i + 1][j] >= t[i][j + 1])) got.push(['-', x[i++]])
      else got.push(['+', y[j++]])
    }
  } else got.push(...x.map(l => ['-', l]), ...y.map(l => ['+', l]))
  const all = [...a.slice(Math.max(0, s - 3), s).map(l => [' ', l]), ...got, ...a.slice(a.length - e, a.length - e + 3).map(l => [' ', l])]
  return { all, add: got.filter(g => g[0] === '+').length, del: got.filter(g => g[0] === '-').length }
}

const short = p => S && p.startsWith(S.chat.path + '/') ? p.slice(S.chat.path.length + 1) : p

const MAKE = {
  user: e => el('div', 'user', e.text || '', e.images ? `${e.text ? '\n' : ''}[${plural(e.images, 'image')}]` : ''),
  note: e => el('div', 'note', e.text),
  error: e => el('div', 'error', e.text, e.signin ? el('div', 'row', button(tr('Sign In'), 'main', () => post('signin'))) : null),
  app: e => el('div', 'note', tr('{0} is ready. ', e.path.split('/').pop()), button(tr('Run Here'), 'main', () => post('run', { path: e.path }))),
  say: e => { const n = el('div', 'md'); draw(n, e.text); return n },
  think: (e, old) => { const n = el('details', 'think', el('summary', '', tr('Thinking'))), b = el('div', 'md'); draw(b, e.text); n.append(b); n.open = old?.open || false; return n },
  plan: e => el('div', 'plan', ...e.entries.map(x => el('div', x.status, el('span', '', { completed: '✓', in_progress: '→' }[x.status] || '○'), el('span', '', x.text)))),
  tool: (e, old) => {
    const diffs = e.diffs.map(d => ({ ...d, ...lines(d.old, d.new) })), title = e.kind === 'edit' && diffs.length ? diffs.map(d => short(d.path)).join(', ') : e.title || e.kind || tr('Tool')
    const n = el('details', 'tool ' + e.status, el('summary', '', el('span', 'dot'), el('span', '', { execute: tr('Run'), edit: tr('Edit'), read: tr('Read'), search: tr('Search'), fetch: tr('Fetch'), delete: tr('Delete'), move: tr('Move'), think: tr('Agent') }[e.kind] || tr('Tool')), el('span', 'name', title.split('\n')[0]),
      diffs.length ? el('span', 'count', `+${diffs.reduce((s, d) => s + d.add, 0)} −${diffs.reduce((s, d) => s + d.del, 0)}`) : null, e.status === 'stopped' ? el('span', 'count', tr('stopped')) : null))
    const fill = () => {
      if (n.querySelector('.body')) return
      const b = el('div', 'body')
      for (const d of diffs) b.append(button(short(d.path), 'file', () => post('file', { path: d.path })), el('pre', 'diff', ...d.all.slice(0, 600).map(([m, l]) => el('div', m === '+' ? 'add' : m === '-' ? 'del' : '', m + ' ' + l)), d.all.length > 600 ? el('div', 'cut', tr('… {0} more lines', d.all.length - 600)) : null))
      if (!diffs.length) {
        for (const a of e.at || []) if (a.path) b.append(button(short(a.path) + (a.line ? ':' + a.line : ''), 'file', () => post('file', { path: a.path, line: a.line })))
        if (e.input && e.input !== '{}') b.append(el('pre', '', e.input))
      }
      if (e.out && !(diffs.length && e.status === 'completed')) b.append(el('pre', '', e.out.replace(/^```\w*\n([\s\S]*?)\n?```$/, '$1')))
      n.append(b)
    }
    n.addEventListener('toggle', () => { n.touched = true; if (n.open) fill() })
    // Sửa tệp thì hiện sẵn, còn lại gập; người dùng đã tự mở hay gập thì giữ nguyên.
    const want = old?.touched ? old.open : diffs.length > 0 && diffs.reduce((s, d) => s + d.all.length, 0) <= 60
    if (want) { fill(); n.open = true }
    return n
  },
}

function put(i, e) {
  S.events[i] = e
  const old = nodes[i], n = (MAKE[e.t] || MAKE.note)(e, old)
  if (old) { const t = old.touched; old.replaceWith(n); if (t) n.touched = t } else { log.querySelector('.empty')?.remove(); log.insertBefore(n, busy) }
  nodes[i] = n
}

const busy = el('div', 'busy', el('i'), el('span', '', tr('Working…')))

function later(i) { // gộp các mẩu chữ tới dồn dập vào một lần vẽ
  if (wants.has(i)) return
  wants.set(i, requestAnimationFrame(() => { wants.delete(i); const e = S.events[i]; if (!e) return; const b = e.t === 'say' ? nodes[i] : nodes[i]?.querySelector('.md'); if (b) { draw(b, e.text); down() } }))
}

const down = () => { if (pin) main.scrollTop = main.scrollHeight }
main.addEventListener('scroll', () => { pin = main.scrollHeight - main.scrollTop - main.clientHeight < 40 })
new ResizeObserver(down).observe(log)

function full(m) {
  if (S?.id !== m.id) hint.over = false
  S = m; nodes = []; fixing = null; queued.sig = ''; keep({ host: m.host, id: m.id })
  log.replaceChildren(busy)
  if (!m.events.length) log.insertBefore(el('div', 'empty', tr('{0} in {1} on {2}', m.agentName, m.chat.project, m.host)), busy)
  m.events.forEach((e, i) => put(i, e))
  where.replaceChildren(el('b', '', m.chat.project), ` · ${m.agentName} · ${m.host}`)
  who.className = `who ${m.chat.agent}`; who.textContent = m.agentName[0]; who.title = m.agentName; who.setAttribute('aria-label', m.agentName)
  starred(!!m.chat.star); offline.hidden = true; pin = true; for (const x of held) push(x) // vừa nối lại: gửi nốt những tin còn giữ
  if (m.draft) { text.value = [text.value, m.draft].filter(Boolean).join('\n'); size() }
  if (m.focus) text.focus() // chỉ khi chủ vừa mở, đừng giành con trỏ lúc VS Code khôi phục tab
  state({ ...m, state: m.chat.state }); usage(m.usage); down()
}

function usage(u) {
  S.usage = u; const p = u?.size ? Math.round(100 * u.used / u.size) : null
  const ac = S.autocompact
  full100.textContent = p === null ? '' : `${p}%`; compact.classList.toggle('high', p >= warnAt(ac))
  compact.querySelector('.arc').setAttribute('stroke-dasharray', `${Math.min(p || 0, 100)} 100`)
  const acTip = ac ? tr(' · AutoCompact {0}', !ac.enabled ? 'OFF' : ac.limit ? tr('ON ({0} tokens)', fmtTok(ac.limit)) : tr('ON ({0}%)', ac.threshold)) : ''
  named(compact, p === null ? tr('Context') : tr('Context {0}% full', p), (p === null ? tr('Context usage') : tr('Context {0}% full: {1} of {2} tokens', p, u.used.toLocaleString(L10N.locale()), u.size.toLocaleString(L10N.locale()))) + acTip + tr('. Click for breakdown and AutoCompact settings'))
  if (!ctxPop.hidden) post('context')
}

// Claude Code nén theo số token (limit), agent khác theo phần trăm (threshold).
const warnAt = ac => !ac?.enabled || ac.limit ? 80 : ac.threshold
const fmtTok = n => n >= 1e6 ? `${+(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(n >= 1e5 ? 0 : 1)}k` : String(n || 0)
const fmtPct = (v, tot) => !tot ? '0%' : (v / tot * 100) >= 10 ? `${Math.round(v / tot * 100)}%` : (v / tot * 100) >= 0.1 ? `${(v / tot * 100).toFixed(1)}%` : v > 0 ? '<0.1%' : '0%'

let ctxData = null
function localContextFallback() {
  const u = S?.usage || {}, size = u.size || (S?.chat?.agent === 'agy' ? 1000000 : 200000), ac = S?.autocompact || { enabled: true, threshold: 85, scope: 'host' }
  let msg = 0, tools = 0, think = 0, turns = 0, calls = 0
  const est = s => s ? Math.ceil(String(s).length / 4) : 0
  for (const e of S?.events || []) {
    if (e.t === 'user') { turns++; msg += est(e.text) + (e.images || 0) * 1200 }
    else if (e.t === 'say') msg += est(e.text)
    else if (e.t === 'think') think += est(e.text)
    else if (e.t === 'tool') { calls++; tools += est(e.input) + est(e.out) }
  }
  const exact = !!(u.size && u.used > 0), used = exact ? u.used : (msg + tools + think)
  const sys = exact ? Math.max(0, used - msg - tools - think) : 0
  const buffer = !ac.enabled ? 0 : ac.limit ? 33000 : Math.round(size * (100 - ac.threshold) / 100)
  const free = Math.max(0, size - used - buffer)
  return {
    used, size, pct: size ? Math.round(1000 * used / size) / 10 : 0, exact,
    agent: S?.chat?.agent || 'claude',
    model: picks.querySelector('.model')?.selectedOptions?.[0]?.text || '',
    categories: [
      { id: 'system', label: tr('System & tools'), tokens: sys, color: 'system' },
      { id: 'messages', label: tr('Messages'), tokens: msg, color: 'messages', detail: turns ? plural(turns, 'turn') : '' },
      { id: 'tools', label: tr('Tool calls & outputs'), tokens: tools, color: 'tools', detail: calls ? plural(calls, 'call') : '' },
      ...(think > 0 ? [{ id: 'thinking', label: tr('Thinking'), tokens: think, color: 'thinking' }] : []),
    ],
    memoryFiles: [], buffer, free, turns, toolCalls: calls, compactions: 0, autocompact: ac,
  }
}

function hideContext(back) {
  ctxPop.hidden = true; compact.setAttribute('aria-expanded', 'false')
  if (back) text.focus()
}

function openContext() {
  if (!S) return
  hide(); hideModes()
  ctxPop.hidden = false; compact.setAttribute('aria-expanded', 'true')
  paintContext(ctxData || localContextFallback())
  post('context')
}

function paintContext(d) {
  ctxData = d
  if (d?.autocompact && S) { S.autocompact = d.autocompact; compact.classList.toggle('high', d.size && (100 * d.used / d.size) >= warnAt(d.autocompact)) }
  const ac = d.autocompact || { enabled: true, threshold: 85, scope: 'host' }
  const size = d.size || 200000, used = d.used || 0, buf = d.buffer || 0, free = Math.max(0, d.free ?? (size - used - buf))
  const cats = d.categories || []

  // Lưới 50 ô (25 × 2, mỗi ô = 2% cửa sổ ngữ cảnh) kiểu lệnh /context của Claude Code
  const CELLS = 50
  const slices = [
    ...cats.filter(c => c.tokens > 0).map(c => ({ cls: c.color, label: `${heard(c.label)}: ${fmtTok(c.tokens)} (${fmtPct(c.tokens, size)})`, tokens: c.tokens })),
    ...(buf > 0 ? [{ cls: 'buffer', label: tr('Autocompact buffer: {0} ({1})', fmtTok(buf), fmtPct(buf, size)), tokens: buf }] : []),
    { cls: 'free', label: tr('Free space: {0} ({1})', fmtTok(free), fmtPct(free, size)), tokens: free },
  ]
  const rawCounts = slices.map(s => s.tokens > 0 ? (s.tokens / size * CELLS) : 0)
  const counts = rawCounts.map(v => Math.floor(v))
  let rem = CELLS - counts.reduce((a, b) => a + b, 0)
  const order = rawCounts.map((v, i) => [v - counts[i], i]).sort((a, b) => b[0] - a[0])
  for (let k = 0; k < rem && k < order.length; k++) counts[order[k][1]]++
  const cells = []
  slices.forEach((s, i) => {
    for (let k = 0; k < counts[i]; k++) {
      const sq = el('i', `sq ${s.cls}`); sq.title = s.label; cells.push(sq)
    }
  })

  const row = (cls, label, detail, tokens) => el('div', 'ctx-row',
    el('i', `sq ${cls}`),
    el('span', 'ctx-lbl', label, detail ? el('span', 'soft', ` · ${detail}`) : null),
    el('span', 'ctx-tok', fmtTok(tokens)),
    el('span', 'ctx-pct soft', fmtPct(tokens, size)))

  const memDetails = d.memoryFiles?.length ? el('details', 'ctx-files',
    el('summary', 'soft', tr('Memory & rules files ({0})', d.memoryFiles.length)),
    el('ul', '', ...d.memoryFiles.map(f => el('li', '', el('code', '', f.name), el('span', 'soft', fmtTok(f.tokens)))))) : null

  // Điều khiển AutoCompact
  const saveAc = (enabled, threshold, scope, limit = ac.limit) => {
    const next = { ...ac, enabled, threshold, scope, limit }, top = d.max || size, nextSize = !limit ? size : enabled ? Math.min(top, limit) : top
    const nextBuf = !enabled ? 0 : limit ? 33000 : Math.round(size * (100 - threshold) / 100)
    paintContext({ ...d, autocompact: next, size: nextSize, pct: null, buffer: nextBuf, free: Math.max(0, nextSize - used - nextBuf) })
    post('autocompact', { enabled, threshold, scope, limit })
  }
  const toggle = el('input'); toggle.type = 'checkbox'; toggle.checked = !!ac.enabled; toggle.setAttribute('aria-label', tr('Enable AutoCompact'))
  toggle.onchange = () => saveAc(toggle.checked, ac.threshold, ac.scope)
  const slider = el('input'); slider.type = 'range'; slider.min = '50'; slider.max = '95'; slider.step = '5'; slider.value = String(ac.threshold)
  slider.setAttribute('aria-label', tr('AutoCompact threshold percentage'))
  const thrVal = el('b', 'ctx-thr-num', `${ac.threshold}%`)
  slider.oninput = () => { thrVal.textContent = `${slider.value}%` }
  slider.onchange = () => saveAc(ac.enabled, Number(slider.value), ac.scope)

  const chip = (label, on, go) => { const b = button(label, `ctx-chip${on ? ' on' : ''}`, go); b.setAttribute('aria-pressed', String(on)); return b }
  const presets = el('div', 'ctx-presets', ...ac.limit
    ? [...new Set([150e3, 200e3, 300e3, 400e3, 1e6, ac.limit])].sort((a, b) => a - b).map(v => chip(fmtTok(v), ac.limit === v, () => saveAc(true, ac.threshold, ac.scope, v)))
    : [75, 80, 85, 90].map(v => chip(`${v}%`, ac.threshold === v, () => saveAc(true, v, ac.scope))))

  const scopeBar = el('div', 'ctx-scope',
    button(tr('Host default'), `ctx-chip${ac.scope !== 'session' ? ' on' : ''}`, () => saveAc(ac.enabled, ac.threshold, 'host')),
    button(tr('This session'), `ctx-chip${ac.scope === 'session' ? ' on' : ''}`, () => saveAc(ac.enabled, ac.threshold, 'session')),
    el('span', 'soft', ac.scope === 'session' ? tr('Override for this session only') : ac.claudeSynced ? tr('Synced with Claude Code settings') : tr('Applies to all sessions on this host')))

  const focusInput = el('input', 'ctx-focus')
  focusInput.placeholder = tr('Optional focus for /compact (e.g. keep API decisions)…')
  focusInput.setAttribute('aria-label', tr('Optional focus for compact'))
  const idle = S?.state === 'idle'
  const canCompact = idle && (S?.events?.length > 0)
  const runCompact = () => {
    if (!canCompact) return
    const f = focusInput.value.trim()
    hideContext(true)
    give(f ? `/compact ${f}` : '/compact', [])
  }
  focusInput.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); runCompact() } else if (e.key === 'Escape') { e.stopPropagation(); hideContext(true) } }
  const compactBtn = button(tr('Compact Now'), 'main', runCompact); compactBtn.disabled = !canCompact

  const onward = button(tr('Continue in New Session'), 'quiet', () => { hideContext(); moveOn() }); onward.disabled = !idle || !S?.events?.some(e => e.t === 'user')
  onward.title = tr('Opens a new session that starts with a short summary of this one. This one stays as it is.')

  ctxPop.replaceChildren(...[
    el('div', 'ctx-head',
      el('div', 'ctx-title', el('b', '', tr('Context Usage')), d.model ? el('span', 'ctx-pill', d.model) : null, !d.exact ? el('span', 'ctx-pill soft', tr('est.')) : null),
      el('div', 'ctx-head-right',
        el('span', 'ctx-total', `${fmtTok(used)} / ${fmtTok(size)} (${d.pct != null ? `${d.pct}%` : fmtPct(used, size)})`),
        button('×', 'quiet ctx-close', () => hideContext(true)))),
    el('div', 'ctx-grid', ...cells),
    el('div', 'ctx-table',
      ...cats.map(c => row(c.color, heard(c.label), heard(c.detail), c.tokens)),
      ac.enabled ? row('buffer', tr('Autocompact buffer'), ac.limit ? tr('kept for the summary') : tr('reserved above {0}%', ac.threshold), buf) : null,
      row('free', tr('Free space'), d.compactions ? tr('{0}× compacted', d.compactions) : '', free)),
    memDetails,
    el('div', 'ctx-ac',
      el('div', 'ctx-ac-head',
        el('label', 'ctx-toggle', toggle, el('b', '', tr('AutoCompact')), el('span', `ctx-pill ${ac.enabled ? 'on' : ''}`, !ac.enabled ? 'OFF' : ac.limit ? tr('ON · {0} tokens', fmtTok(ac.limit)) : tr('ON · at {0}%', ac.threshold))),
        ac.enabled ? presets : null),
      !ac.enabled ? null : ac.limit ? el('p', 'ctx-why soft', tr('Claude reads the whole session again at every step. It sums it up shortly before this size: smaller costs less, larger keeps more detail.')) : el('div', 'ctx-slider-row', el('span', 'soft', tr('Trigger threshold')), slider, thrVal),
      scopeBar),
    el('div', 'ctx-foot',
      focusInput,
      compactBtn, onward,
      button(tr('Refresh'), 'quiet', () => post('context')))].filter(Boolean))
}

// Tin đang xếp hàng: sửa tại chỗ, xoá, hoặc gửi ngay. Hub giữ hàng; ở đây chỉ vẽ lại, và không vẽ đè lên dòng đang sửa.
let fixing = null // { key, node }
const SIGN = { now: 'M8 13V3.5M3.8 7.5 8 3.3l4.2 4.2', edit: 'M3 13l.7-2.9 7.2-7.2 2.2 2.2-7.2 7.2zM9.6 4.2l2.2 2.2', drop: 'M3 4.5h10M6.3 4.5V3h3.4v1.5M4.3 4.5l.6 8.5h6.2l.6-8.5M6.8 7v3.6M9.2 7v3.6' }
const sign = (kind, name, tip, f) => { const b = button('', 'quiet sign', f); b.append(icon(SIGN[kind])); named(b, name, tip ? `${name}: ${tip}` : name); return b } // chỉ có hình, để dành chỗ cho chữ của tin
const rowOf = q => {
  if (!q.key) return el('li', '', el('span', 'what', q)) // hub bản cũ, chưa kịp thay
  const about = q.images ? plural(q.images, 'image') : '', act = (name, act, tip) => sign(act, name, tip, () => post('queue', { key: q.key, act }))
  const idle = S.state === 'idle', soft = S.steer && !q.text.startsWith('/'), what = el('button', 'what', el('span', '', q.text || about), q.text && about ? el('span', 'more', ` ${about}`) : null)
  what.type = 'button'; what.title = tr('Edit'); what.onclick = () => fix(q)
  return el('li', '', what, act(idle ? tr('Send') : tr('Send Now'), 'now', idle ? '' : soft ? tr('{0} reads it at its next step, without stopping', S.agentName) : tr('Stops the current step, then {0} starts on this', S.agentName)), sign('edit', tr('Edit'), '', () => fix(q)), act(tr('Delete'), 'drop', ''))
}
function fix(q) {
  if (fixing) return fixing.node.querySelector('textarea').focus()
  const t = el('textarea'), grow = () => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px' }
  const end = (act, text) => { fixing = null; post('queue', { key: q.key, act, text }); line(); (S.queue.length ? queued.querySelector('.what') : null)?.blur(); document.getElementById('box').querySelector('textarea').focus() }
  const save = () => { const v = t.value.trim(); if (v || q.images) { q.text = v; end('edit', v) } }
  t.value = q.text; t.rows = 1; t.setAttribute('aria-label', tr('Edit queued message')); t.oninput = grow
  t.onkeydown = e => {
    if (e.isComposing || e.keyCode === 229) return
    if (e.key === 'Escape') { e.stopPropagation(); end('free') } else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); save() }
  }
  fixing = { key: q.key, node: el('li', 'fix', t, el('div', 'row', button(tr('Save'), 'main', save), button(tr('Cancel'), '', () => end('free')))) }
  post('queue', { key: q.key, act: 'hold' }); line(); grow(); t.focus()
}
function line() {
  const q = S.queue || []
  if (fixing && !q.some(x => x.key === fixing.key)) { const v = fixing.node.querySelector('textarea').value; fixing = null; if (!text.value) { text.value = v; size() } }
  queued.hidden = !q.length
  const sig = JSON.stringify([q, S.state === 'idle', S.steer, fixing?.key]); if (queued.sig === sig) return
  queued.sig = sig; const was = fixing?.node.contains(document.activeElement)
  queued.replaceChildren(el('li', 'soft', S.state === 'idle' ? tr('Not sent yet') : tr('Sent when this turn ends')), ...q.map(x => fixing?.key === x.key ? fixing.node : rowOf(x)))
  if (was) fixing.node.querySelector('textarea').focus()
}

const modeOf = () => (S?.options || []).find(o => o.id === 'mode' && o.type === 'select'), listOf = o => o.options.flatMap(x => x.options || [x])
const loose = v => /bypass/i.test(v)
function hideModes(back) { modes.hidden = true; mode.setAttribute('aria-expanded', 'false'); if (back) text.focus() }
function setMode(v) { hideModes(true); if (v !== modeOf().currentValue) post('set', { k: 'mode', v }) }
function showModes() {
  const o = modeOf(); hide(); hideContext()
  modes.replaceChildren(...listOf(o).map(x => {
    const b = button('', loose(x.value) ? 'loose' : '', () => setMode(x.value)); b.append(shield(x.value), el('b', '', x.name), el('span', '', x.description || '')); b.setAttribute('role', 'menuitemradio'); b.setAttribute('aria-checked', String(x.value === o.currentValue)); return b
  }), el('div', 'soft', tr("These are {0}'s own modes. Shift+Tab in the message box switches between them.", S.agentName)))
  modes.hidden = false; mode.setAttribute('aria-expanded', 'true'); modes.querySelector('[aria-checked=true]')?.focus()
}
modes.addEventListener('keydown', e => {
  const all = [...modes.querySelectorAll('button')], i = all.indexOf(document.activeElement)
  if (e.key === 'Escape') { e.stopPropagation(); hideModes(true) } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); all[(i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus() }
})
modes.addEventListener('focusout', e => { if (!modes.contains(e.relatedTarget) && e.relatedTarget !== mode) hideModes() })
function paintMode() {
  const o = modeOf(); mode.hidden = !o; if (!o) return hideModes()
  const now = listOf(o).find(x => x.value === o.currentValue)
  mode.querySelector('svg').setAttribute('class', `shield lv-${level(o.currentValue)}`); modeName.textContent = now?.name || o.currentValue; named(mode, tr('Mode: {0}', modeName.textContent), tr('{0}: {1} (Shift+Tab to switch)', modeName.textContent, now?.description || tr('mode'))); mode.classList.toggle('loose', loose(o.currentValue))
}

const ORDER = ['model', 'effort', 'thought_level', 'fast']
function paintAgent(agent, hybrid, agentsList) {
  const list = Array.isArray(agentsList) && agentsList.length ? agentsList : [{ id: 'claude', name: 'Claude Code', ready: true }, { id: 'agy', name: 'Antigravity', ready: true }, { id: 'codex', name: 'Codex', ready: false }]
  const sig = JSON.stringify([agent, list])
  if (agentPick.sig !== sig) {
    agentPick.sig = sig
    agentPick.replaceChildren(...list.map(a => {
      const label = a.id === agent ? a.name : a.ready ? tr('Switch to {0}', a.name) : tr('{0} (not installed)', a.name)
      const opt = new Option(label, a.id)
      opt.disabled = !a.ready && a.id !== agent
      return opt
    }))
    agentPick.value = agent
  }
  agentPick.title = tr('Current agent: {0}. Select another agent to switch (keeps history & sends a context summary).', AGENT_LABEL[agent] || agent)
  agentPick.dataset.agent = agent
  agentPick.disabled = false
  hybridBtn.disabled = false; hybridBtn.setAttribute('aria-pressed', String(!!hybrid)); hybridBtn.textContent = hybrid ? tr('Hybrid: ON') : tr('Hybrid')
}

// Ô soạn trống thì gợi ý câu nên nhắn tiếp, do chính agent đoán (hiện chỉ Claude Code có). Tab hay mũi tên phải để lấy vào ô, sửa được rồi mới gửi.
const ahead = () => S?.state === 'idle' && !S.asks?.length && !S.queue?.length && !held.length ? S.guess || '' : ''
const invite = () => { const g = ahead(); text.placeholder = g ? `${g}   ⇥ Tab` : S.events.some(e => e.t === 'user') ? tr('Message {0}', S.agentName) : tr('Message {0}. @ adds a file, / shows commands', S.agentName) }

function state(m) {
  if (m.agent && S?.chat) {
    S.chat.agent = m.agent; S.agentName = AGENT_LABEL[m.agent] || m.agent
    where.replaceChildren(el('b', '', S.chat.project), ` · ${S.agentName} · ${S.host}`)
    who.className = `who ${m.agent}`; who.textContent = S.agentName[0]; who.title = S.agentName; who.setAttribute('aria-label', S.agentName)
  }
  if (Array.isArray(m.agents)) S.agents = m.agents
  if (m.autocompact) S.autocompact = m.autocompact
  if (S.state && (S.state !== 'idle' || m.state !== 'idle')) S.chat.updated = Date.now() / 1000
  Object.assign(S, { state: m.state, asks: m.asks, queue: m.queue, steer: m.steer, commands: m.commands, options: m.options, hybrid: m.hybrid ?? S.hybrid, guess: m.guess || '' })
  invite()
  cut.hidden = !m.cut; if (m.cut) cut.querySelector('button').disabled = false
  const idle = m.state === 'idle'
  paintAgent(S.chat.agent, S.hybrid, S.agents)
  busy.hidden = m.state !== 'running'; named(send, idle ? tr('Send') : tr('Queue'), idle ? tr('Send') : tr('Queue: sent when this turn ends')); ready(); compact.disabled = false
  if (!ctxPop.hidden && ctxData) paintContext(ctxData)
  line(); paintMode(); advise()
  const sig = JSON.stringify(m.options)
  if (picks.sig !== sig && !picks.contains(document.activeElement)) {
    picks.sig = sig
    picks.replaceChildren(...(m.options || []).filter(o => ORDER.includes(o.id) && o.type === 'select').sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id)).map(o => {
      const s = el('select'); s.className = o.id
      const all = o.options.flatMap(x => x.options || [x])
      for (const x of all) { const t = new Option(o.id === 'fast' ? /^off$/i.test(x.name) ? tr('Fast off') : /^on$/i.test(x.name) ? tr('Fast on') : x.name : o.id === 'model' ? x.name.replace(/^(Claude|Gemini)\s+(?=\S)/, '') : x.name, x.value); t.title = [x.name, x.description].filter(Boolean).join(': '); s.add(t) }
      if (!all.some(x => x.value === o.currentValue)) s.add(new Option(o.currentValue, o.currentValue))
      s.value = o.currentValue; named(s, o.name, `${o.name}: ${all.find(x => x.value === o.currentValue)?.name || o.currentValue}`)
      s.onchange = () => { post('set', { k: o.id, v: s.value }); picks.sig = ''; s.blur(); text.focus() }
      return s
    }))
  }
  asks.replaceChildren(...m.asks.map(a => {
    const n = el('div', 'ask', el('div', '', a.diffs?.length ? tr('Allow {0} to edit {1}?', S.agentName, a.diffs.map(short).join(', ')) : tr('Allow {0} to do this?', S.agentName)), a.diffs?.length ? null : el('pre', '', a.input && a.input !== '{}' ? a.input : a.title))
    n.append(el('div', 'row', ...a.options.map((o, i) => button(o.name, i === 0 ? 'main' : '', e => { for (const b of e.target.parentNode.children) b.disabled = true; post('permit', { key: a.key, option: o.id }) }))))
    return n
  }))
  down()
}

window.addEventListener('message', ({ data: m }) => {
  if (m.ev === 'full') return full(m)
  if (m.ev === 'link') keep({ host: m.host, id: m.id })
  if (m.ev === 'link') return lost(m.trying ? tr('Connecting to {0}…', m.host) : tr('Not connected to {0}.', m.host), m.trying ? '' : m.why, m.trying)
  if (m.ev === 'gone') return lost(tr('Could not open this session.'), m.text)
  if (m.ev === 'sent') { held = held.filter(x => x.key !== m.key); return waits() }
  if (m.ev === 'unsent') { // mất nối thì giữ lại chờ gửi; hub từ chối thì trả về ô nhập
    const x = held.find(x => x.key === m.key); if (!x) return
    if (m.held) x.late = true
    else { held = held.filter(y => y !== x); text.value = [x.text, text.value].filter(Boolean).join('\n'); images = [...x.images, ...images]; paint(); size() }
    return waits()
  }
  if (m.ev === 'oops') { if (S) { agentPick.sig = ''; paintAgent(S.chat.agent, S.hybrid, S.agents); log.insertBefore(el('div', 'error', m.text), busy); down() } return }
  if (!S) return
  if (m.ev === 'star') starred(m.on)
  else if (m.ev === 'event') { put(m.i, m.e); if (m.e.t === 'user') pin = true; down() }
  else if (m.ev === 'more') { if (S.events[m.i]) { S.events[m.i].text += m.text; later(m.i) } }
  else if (m.ev === 'usage') usage(m.usage)
  else if (m.ev === 'context') { if (!ctxPop.hidden) paintContext(m.data); else ctxData = m.data }
  else if (m.ev === 'state') state(m)
  else if (m.ev === 'files' && token()?.[0] === '@' + m.q) offer(m.files.map(f => ({ name: f, put: '@' + f })))
})

// ---------------------------------------------------------------- soạn

// Tin rời ô nhập thì nằm ở đây tới khi hub nhận. Tab đóng hay VS Code tắt trước lúc đó thì chữ quay về ô nhập.
let held = []
const push = x => post('send', { key: x.key, text: x.text, images: x.images })
const waits = () => {
  const late = held.filter(x => x.late); unsent.hidden = !late.length; draft()
  unsent.replaceChildren(el('li', 'soft', tr('Sent when the connection is back')), ...late.map(x => el('li', '', el('span', 'what', x.text || plural(x.images.length, 'image')), sign('drop', tr('Delete'), '', () => { held = held.filter(y => y !== x); waits() }))))
  down()
}
const draft = () => keep({ draft: [...held.map(x => x.text), text.value].filter(Boolean).join('\n') })
function give(t, pics) { const x = { key: crypto.randomUUID(), text: t, images: pics }; held.push(x); draft(); push(x); setTimeout(() => { if (held.includes(x) && !x.late) { x.late = true; waits() } }, 3000) }
function lost(says, why = '', trying = false) { offline.hidden = false; linkSays.textContent = says; linkWhy.textContent = linkWhy.title = why || ''; again.disabled = trying; down() }

function submit() {
  const t = text.value.trim()
  if (!t && !images.length) return
  give(t, images.map(({ data, type }) => ({ data, type })))
  text.value = ''; images = []; paint(); size(); hide(); hint.hidden = true; pin = true; if (S) { S.guess = ''; invite() }
}
// Đang chạy mà ô trống thì chỉ có Stop; gõ chữ thì hiện thêm nút xếp hàng.
const ready = () => { const has = !!text.value.trim() || !!images.length, idle = S?.state === 'idle'; stop.hidden = !S || idle; send.hidden = !has && !stop.hidden; send.disabled = !has }
const size = () => { ready(); text.style.height = 'auto'; text.style.height = text.scrollHeight + 'px'; draft() }
const paint = () => { ready(); shots.replaceChildren(...images.map((x, i) => { const m = el('img'); m.src = `data:${x.type};base64,${x.data}`; m.alt = tr('Attached image'); const b = button('', 'quiet', () => { images.splice(i, 1); paint() }); b.title = tr('Remove image'); b.append(m); return b })) }

let options = [], at = 0
const token = () => /(?:^|\s)([@/][^\s]*)$/.exec(text.value.slice(0, text.selectionStart))?.slice(1)
const hide = () => { menu.hidden = true; options = [] }
function offer(list) {
  options = list.slice(0, 30); at = 0; menu.hidden = !options.length
  menu.replaceChildren(...options.map((o, i) => { const n = el('div', i ? '' : 'on', el('b', '', o.name), el('span', '', o.about || '')); n.onmousedown = e => { e.preventDefault(); take(i) }; return n }))
}
function take(i) {
  const o = options[i], t = token()?.[0]; if (!o || !t) return hide()
  const e = text.selectionStart; text.setRangeText(o.put + ' ', e - t.length, e, 'end'); hide(); size()
}
const move = d => { menu.children[at]?.classList.remove('on'); at = (at + d + options.length) % options.length; menu.children[at].classList.add('on'); menu.children[at].scrollIntoView({ block: 'nearest' }) }

let soon
text.addEventListener('input', () => {
  clearTimeout(soon); soon = setTimeout(advise, 400) // chờ ngừng gõ, để gợi ý không nhấp nháy theo từng chữ
  size(); const t = token()?.[0]
  if (t?.[0] === '/' && text.value.startsWith(t)) offer((S?.commands || []).filter(c => c.name.toLowerCase().includes(t.slice(1).toLowerCase())).sort((a, b) => b.name.startsWith(t.slice(1)) - a.name.startsWith(t.slice(1))).map(c => ({ name: '/' + c.name, about: c.about, put: '/' + c.name })))
  else if (t?.[0] === '@') post('files', { q: t.slice(1) })
  else hide()
})
text.addEventListener('keydown', e => {
  if (e.isComposing || e.keyCode === 229) return // bộ gõ tiếng Việt đang ghép chữ
  if (options.length) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); return move(e.key === 'ArrowDown' ? 1 : -1) }
    if (e.key === 'Tab' || (e.key === 'Enter' && token()?.[0] !== options[at].put)) { e.preventDefault(); return take(at) }
    if (e.key === 'Escape') { e.stopPropagation(); return hide() }
  }
  if ((e.key === 'Tab' || e.key === 'ArrowRight') && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey && !text.value && ahead()) { e.preventDefault(); text.value = ahead(); return size() }
  if (e.key === 'Tab' && e.shiftKey && modeOf()) { // như trong terminal của cả hai agent; chế độ bỏ hỏi thì phải tự chọn trong danh sách
    e.preventDefault(); const o = modeOf(), all = listOf(o).filter(x => !loose(x.value)), i = all.findIndex(x => x.value === o.currentValue); return setMode(all[(i + 1) % all.length].value)
  }
  if (e.key === 'ArrowUp' && !text.value && S?.queue?.length) { e.preventDefault(); return fix(S.queue.at(-1)) } // như Claude Code: mũi tên lên để sửa tin vừa xếp
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); hide(); submit() }
})
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (!ctxPop.hidden) { e.stopPropagation(); return hideContext(true) }
    if (S && S.state !== 'idle') post('cancel')
  }
})
document.addEventListener('mousedown', e => {
  if (!ctxPop.hidden && !ctxPop.contains(e.target) && !compact.contains(e.target)) hideContext()
})
text.addEventListener('blur', hide)
text.addEventListener('paste', e => {
  for (const f of e.clipboardData.files) {
    if (!/^image\/(png|jpeg|gif|webp)$/.test(f.type) || f.size > 5e6) continue
    e.preventDefault()
    const r = new FileReader(); r.onload = () => { images.push({ type: f.type, data: r.result.split(',')[1] }); paint() }; r.readAsDataURL(f)
  }
})
log.addEventListener('click', e => {
  const a = e.target.closest('a'), c = e.target.closest('code.path')
  if (a) {
    e.preventDefault(); const h = a.getAttribute('href') || ''
    if (/^https?:/i.test(h)) return post('link', { url: h })
    const m = /^(?:file:\/\/)?([^#:]+?)(?:(?:#L|:)(\d+).*)?$/.exec(decodeURI(h)); if (m) post('file', { path: m[1], line: Number(m[2]) || undefined })
  } else if (c) { const m = /^(.*?)(?::(\d+).*)?$/.exec(c.textContent); post('file', { path: m[1], line: Number(m[2]) || undefined }) }
})

text.value = api.getState()?.draft || ''
size(); post('ready')
