// Trang xem Task / Challenge / Review / Sweep / Ask.
// Nội dung Markdown được render an toàn bằng markdown-it (html: false), còn nhãn/siêu dữ liệu chỉ đưa qua textContent.
const api = acquireVsCodeApi()
const el = (tag, cls, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; n.append(...kids.filter(k => k != null && k !== '')); return n }
const button = (text, cls, f) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = f; return b }
const post = (what, more) => api.postMessage({ do: what, ...more })
const md = window.markdownit ? window.markdownit({ html: false, linkify: false, breaks: false }).disable('image') : null
const AGENTS = { claude: 'Claude Code', agy: 'Antigravity', codex: 'Codex' }
const KIND = { task: 'Task', review: 'Review', challenge: 'Challenge', doubt: 'Second Opinion', sweep: 'Plan Sweep', ask: 'Ask' }
const ago = t => { if (!t) return ''; const m = Math.max(0, Date.now() / 1000 - t) / 60; return m < 1 ? 'just now' : m < 60 ? `${m | 0}m ago` : m < 1440 ? `${m / 60 | 0}h ago` : `${m / 1440 | 0}d ago` }

let T = null, filter = 'all'
const unticked = new Set(), addedGaps = new Set()
const busy = el('div', 'busy'), oops = el('div', 'oops'), main = el('main')
busy.setAttribute('role', 'status'); oops.setAttribute('role', 'alert'); busy.hidden = oops.hidden = true
document.body.append(busy, oops, main)

const pill = (text, cls = '') => el('span', `pill ${cls}`, text)
const PATH_CODE_RE = /^([A-Za-z0-9_./-]+\.[A-Za-z0-9]{1,8})(?::(\d+))?$/
const PATH_TEXT_RE = /\b([A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*\.[A-Za-z0-9]{1,8}):(\d+)\b/g

function linkifyPaths(root) {
  for (const c of root.querySelectorAll(':not(pre) > code')) {
    const mm = PATH_CODE_RE.exec(c.textContent.trim())
    if (mm && (mm[1].includes('/') || mm[2])) {
      c.classList.add('path')
      c.title = `Open ${mm[1]}${mm[2] ? ':' + mm[2] : ''}`
      c.onclick = () => post('file', { file: mm[1], line: Number(mm[2] || 1) })
    }
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const nodes = []
  let cur
  while ((cur = walker.nextNode())) {
    if (!cur.parentElement?.closest('pre, code, button, a') && PATH_TEXT_RE.test(cur.nodeValue || '')) nodes.push(cur)
    PATH_TEXT_RE.lastIndex = 0
  }
  for (const tn of nodes) {
    const text = tn.nodeValue || '', frag = document.createDocumentFragment()
    let last = 0, m
    PATH_TEXT_RE.lastIndex = 0
    while ((m = PATH_TEXT_RE.exec(text)) !== null) {
      if (m.index > last) frag.append(text.slice(last, m.index))
      const file = m[1], line = Number(m[2])
      frag.append(button(`${file}:${line}`, 'link', () => post('file', { file, line })))
      last = PATH_TEXT_RE.lastIndex
    }
    if (last < text.length) frag.append(text.slice(last))
    tn.replaceWith(frag)
  }
}

function richInline(text, tag = 'p', cls = '') {
  const box = el(tag, cls)
  if (md) {
    box.innerHTML = md.renderInline(String(text || ''))
    linkifyPaths(box)
  } else {
    box.textContent = String(text || '')
  }
  return box
}

function richBlock(text, cls = 'md-body') {
  const box = el('div', cls)
  if (md) {
    box.innerHTML = md.render(String(text || ''))
    linkifyPaths(box)
  } else {
    box.textContent = String(text || '')
  }
  return box
}

function diffVisual(stat) {
  const lines = String(stat || '').split('\n').map(l => l.trim()).filter(Boolean)
  const summary = lines.at(-1)?.includes('changed') ? lines.pop() : ''
  const rows = lines.map(l => {
    const m = /^(.+?)\s*\|\s*(\d+)\s*([+-]*)$/.exec(l)
    if (!m) return null
    const file = m[1].trim(), n = Number(m[2]), marks = m[3] || ''
    const adds = (marks.match(/\+/g) || []).length, dels = (marks.match(/-/g) || []).length
    return { file, n, adds, dels }
  }).filter(Boolean)
  if (!rows.length) return ''
  const max = Math.max(...rows.map(r => r.adds + r.dels), 1)
  return el('section', '', el('h2', '', 'Changed files'), summary ? el('p', 'soft', summary) : '',
    el('div', 'diff-rows', ...rows.map(r => {
      const a = el('i', 'add'), d = el('i', 'del')
      a.style.width = `${r.adds / max * 100}%`; d.style.width = `${r.dels / max * 100}%`
      return el('div', 'diff-row', button(r.file, 'link', () => post('file', { file: r.file, line: 1 })), el('span', 'soft', String(r.n)), el('div', 'diff-bar', a, d))
    })))
}

function challengeSection(parsed) {
  const rank = { refuted: 0, unproven: 1, holds: 2 }
  const rows = [...(parsed.rows || [])].sort((a, b) => (rank[a.got] ?? 9) - (rank[b.got] ?? 9))
  const gaps = parsed.gaps || []
  const count = k => rows.filter(r => r.got === k).length
  const holds = count('holds'), unproven = count('unproven'), refuted = count('refuted')
  const seg = (k, n) => { if (!n) return ''; const i = el('i', k); i.style.flex = String(n); return i }
  const chips = [
    ['all', `All (${rows.length})`],
    ...(refuted ? [['refuted', `Refuted (${refuted})`]] : []),
    ...(unproven ? [['unproven', `Unproven (${unproven})`]] : []),
    ...(holds ? [['holds', `Holds (${holds})`]] : []),
    ...(gaps.length ? [['gaps', `Gaps (${gaps.length})`]] : []),
  ]
  if (!chips.some(([k]) => k === filter)) filter = 'all'
  const shown = filter === 'all' || filter === 'gaps' ? rows : rows.filter(r => r.got === filter)
  const word = { holds: 'HOLDS', unproven: 'UNPROVEN', refuted: 'REFUTED' }
  return el('section', '',
    el('div', 'stats',
      el('div', 'stat refuted', el('b', '', String(refuted)), el('span', '', 'Refuted')),
      el('div', 'stat unproven', el('b', '', String(unproven)), el('span', '', 'Unproven')),
      el('div', 'stat holds', el('b', '', String(holds)), el('span', '', 'Holds')),
      el('div', 'stat', el('b', '', String(gaps.length)), el('span', '', 'Gaps found'))),
    el('div', 'stackbar', seg('refuted', refuted), seg('unproven', unproven), seg('holds', holds)),
    el('div', 'chips', ...chips.map(([k, label]) => {
      const b = button(label, 'chip', () => { filter = k; draw() })
      b.setAttribute('aria-pressed', String(filter === k)); return b
    })),
    filter !== 'gaps' ? el('div', 'claims', ...shown.map((r, i) => {
      const ref = r.plan ? `${r.plan.file}#${r.plan.key}` : ''
      const isUnticked = ref && unticked.has(ref)
      const untickBtn = r.got === 'refuted' && ref
        ? (() => { const b = button(isUnticked ? 'Unticked ✓' : 'Untick in Plan', isUnticked ? 'small quiet' : 'small main', () => post('untick', { ref })); b.disabled = isUnticked; return b })()
        : ''
      return el('article', `tcard ${r.got}`,
        el('div', 'tcard-head',
          el('div', 'tcard-title', pill(word[r.got] || r.got, r.got), el('span', '', r.plan?.title || `Claim ${i + 1}`)),
          el('div', 'row', r.own ? pill('same agent', 'warn') : '', untickBtn, ref ? button('Open in Plan', 'small', () => post('plan', { ref })) : '')),
        richInline(r.why || 'No explanation provided.'),
        r.files?.length ? el('div', 'files', ...r.files.slice(0, 8).map(f => button(f, 'link', () => post('file', { file: f, line: 1 })))) : '')
    })) : '',
    gaps.length && (filter === 'all' || filter === 'gaps') ? el('section', '',
      el('h2', '', `Gaps (${gaps.length})`),
      el('div', 'gaps', ...gaps.map((g, idx) => {
        const added = addedGaps.has(idx)
        const b = button(added ? 'Added ✓' : 'Add to Plan', added ? 'small quiet' : 'small', () => post('addGap', { text: g, idx }))
        b.disabled = added
        return el('div', 'gap-row', richInline(g), b)
      }))) : '')
}

function sweepSection(T) {
  const rank = { done: 0, dropped: 1, unsure: 2, keep: 3 }
  const rows = [...(T.rows || [])].sort((a, b) => (rank[a.got] ?? 9) - (rank[b.got] ?? 9))
  const count = k => rows.filter(r => r.got === k).length
  const done = count('done'), dropped = count('dropped'), unsure = count('unsure'), keep = count('keep')
  const seg = (k, n) => { if (!n) return ''; const i = el('i', k); i.style.flex = String(n); return i }
  const chips = [
    ['all', `All (${rows.length})`],
    ...(done ? [['done', `Already done (${done})`]] : []),
    ...(dropped ? [['dropped', `Dropped (${dropped})`]] : []),
    ...(unsure ? [['unsure', `Unclear (${unsure})`]] : []),
    ...(keep ? [['keep', `Keep open (${keep})`]] : []),
  ]
  if (!chips.some(([k]) => k === filter)) filter = 'all'
  const shown = filter === 'all' ? rows : rows.filter(r => r.got === filter)
  const tone = { done: 'holds', dropped: 'refuted', unsure: 'unproven', keep: '' }
  const word = { done: 'ALREADY DONE', dropped: 'DROP', unsure: 'UNCLEAR', keep: 'KEEP OPEN' }
  return el('section', '',
    el('div', 'stats',
      el('div', 'stat holds', el('b', '', String(done)), el('span', '', 'Already in code')),
      el('div', 'stat refuted', el('b', '', String(dropped)), el('span', '', 'No longer needed')),
      el('div', 'stat unproven', el('b', '', String(unsure)), el('span', '', 'Unclear')),
      el('div', 'stat', el('b', '', String(keep)), el('span', '', 'Keep open'))),
    el('div', 'stackbar', seg('holds', done), seg('refuted', dropped), seg('unproven', unsure), seg('keep', keep)),
    el('div', 'chips', ...chips.map(([k, label]) => {
      const b = button(label, 'chip', () => { filter = k; draw() })
      b.setAttribute('aria-pressed', String(filter === k)); return b
    })),
    el('div', 'claims', ...shown.map((r, i) => {
      const ref = T.file && r.key ? `${T.file}#${r.key}` : ''
      const places = (r.at || []).filter(p => p && p.file)
      return el('article', `tcard ${tone[r.got] || ''}`,
        el('div', 'tcard-head',
          el('div', 'tcard-title', pill(word[r.got] || r.got, tone[r.got] || ''), el('span', '', r.title || `Item ${r.n || i + 1}`)),
          el('div', 'row', ref ? button('Open in Plan', 'small', () => post('plan', { ref })) : '')),
        richInline(r.why || 'No explanation provided.'),
        r.ask ? el('p', 'soft', `Question: ${r.ask}`) : '',
        places.length ? el('div', 'files', ...places.slice(0, 8).map(p => button(`${p.file}${p.line ? ':' + p.line : ''}`, 'link', () => post('file', { file: p.file, line: p.line || 1 })))) : '')
    })))
}

function mustSection(rows) {
  if (!rows?.length) return ''
  return el('section', '', el('h2', '', 'Acceptance criteria'),
    el('div', 'musts', ...rows.map((r, n) => {
      const k = r.got === 'pass' ? 'pass' : r.got === 'fail' ? 'fail' : 'unsure'
      return el('div', `tcard ${k}`,
        el('div', 'tcard-head', el('div', 'tcard-title', pill(r.got, k), el('span', '', `${n + 1}. ${r.text || r.title || ''}`))),
        r.why ? richInline(r.why, 'p', 'soft') : '')
    })))
}

function turnsSection(turns, collapseByDefault) {
  if (!turns?.length) return ''
  return el('section', 'turns', el('h2', '', collapseByDefault ? `Raw turns (${turns.length})` : turns.length === 1 ? 'Response' : `Conversation (${turns.length} turns)`),
    ...turns.map((t, idx) => {
      const d = el('details', '', el('summary', '', `Turn ${t.n}${t.auto ? ' · automatic retry after check failed' : ''}`))
      d.open = !collapseByDefault && idx === turns.length - 1
      if (t.answer) d.append(richBlock(t.answer, 'answer md-body'))
      if (t.prompt) {
        const pd = el('details', 'prompt-box', el('summary', 'soft', 'Prompt sent to AI'), el('pre', 'log', t.prompt))
        d.append(pd)
      }
      return d
    }))
}

function draw() {
  if (!T) return
  const st = T.merged ? 'merged' : T.state
  const isSweep = T.kind === 'sweep' && Array.isArray(T.rows) && T.rows.length > 0
  const structured = !!T.parsed || isSweep
  const lastAnswer = T.turn_list?.at(-1)?.answer || ''
  const verdict = /VERDICT:\s*(PASS|FAIL|UNSURE)\b/i.exec(lastAnswer)?.[1]?.toUpperCase() || ''
  const act = (label, cls, what) => button(label, cls, () => post(what))
  const actions = [
    act('Refresh', '', 'refresh'),
    ...(T.branch ? [act('View Diff', '', 'diff')] : []),
    ...(T.state === 'running' ? [act('Stop', '', 'stop')] : []),
    ...(T.branch && T.state !== 'running' ? [act('Check', '', 'check')] : []),
    ...(T.write && !T.merged && T.state !== 'running' ? [act('Review', '', 'review'), act('Merge', 'main', 'merge')] : []),
    ...(T.state !== 'running' ? [act('Reply', '', 'reply')] : []),
    ...(T.file ? [button('Open Plan', '', () => post('plan', { ref: '' }))] : []),
    act('Raw Markdown', 'quiet', 'raw'),
  ]
  const cards = []
  if (verdict) cards.push(el('div', `stat ${verdict === 'PASS' ? 'holds' : verdict === 'FAIL' ? 'refuted' : 'unproven'}`, el('b', '', verdict), el('span', '', 'Verdict')))
  if (T.check) cards.push(el('div', `stat ${T.check_rc === 0 ? 'holds' : T.check_rc ? 'refuted' : ''}`, el('b', '', T.check_rc == null ? '—' : T.check_rc === 0 ? 'PASS' : `EXIT ${T.check_rc}`), el('span', '', `Check: ${T.check}`)))
  if (T.risk) cards.push(el('div', `stat ${T.risk === 'high' ? 'refuted' : ''}`, el('b', '', T.risk === 'high' ? 'HIGH' : 'Normal'), el('span', '', 'Risk')))
  if (T.files != null && T.branch) cards.push(el('div', 'stat', el('b', '', String(T.files)), el('span', '', 'Files changed')))
  if (T.turns) cards.push(el('div', 'stat', el('b', '', String(T.turns)), el('span', '', T.turns === 1 ? 'Turn' : 'Turns')))

  const warns = [
    ...(T.error ? [T.error] : []),
    ...(T.warn || []),
    ...(T.blind ? ['The check also passes without this change, so it does not prove the change did anything.'] : []),
    ...(T.touched?.length ? [`Changed existing test/build files: ${T.touched.join(', ')}`] : []),
    ...(T.skipped ? [`Main checkout has ${T.skipped} uncommitted files not in this branch.`] : []),
    ...(T.sandbox ? [T.sandbox] : []),
  ]

  main.replaceChildren(
    el('header', '',
      el('div', '',
        el('div', 'meta',
          pill(KIND[T.kind] || 'Task', ''),
          pill(st, st),
          verdict ? pill(`VERDICT: ${verdict}`, verdict.toLowerCase()) : '',
          el('span', 'soft', `${AGENTS[T.agent] || T.agent}${T.model ? ` · ${T.model}` : ''}`),
          el('span', 'soft', `${T.project} on ${T.host}`),
          T.updated ? el('span', 'soft', ago(T.updated)) : ''),
        el('h1', '', T.title || T.id),
        T.branch ? el('p', 'soft', `Branch: ${T.branch}`) : T.file ? el('p', 'soft', `Plan file: ${T.file}`) : ''),
      el('div', 'row', ...actions)),
    ...warns.map(w => el('div', 'warn-box', w)),
    T.parsed ? challengeSection(T.parsed) : '',
    !T.parsed && isSweep ? sweepSection(T) : '',
    !structured && cards.length ? el('div', 'stats', ...cards) : '',
    !structured && T.rows?.length ? mustSection(T.rows) : '',
    T.check_tail ? el('section', '', el('h2', '', 'Check output (end)'), el('pre', 'log', T.check_tail)) : '',
    T.diff_stat ? diffVisual(T.diff_stat) : '',
    turnsSection(T.turn_list, structured))
}

window.addEventListener('message', ({ data: m }) => {
  if (m.ev === 'busy') { busy.textContent = m.text; busy.hidden = !m.text; if (m.text) oops.hidden = true }
  else if (m.ev === 'oops') { oops.textContent = m.text; oops.hidden = false }
  else if (m.ev === 'done') {
    if (m.kind === 'untick' && m.ref) unticked.add(m.ref)
    if (m.kind === 'gap' && m.idx != null) addedGaps.add(m.idx)
    draw()
  }
  else if (m.ev === 'task') { T = m.task; oops.hidden = true; draw() }
})
post('ready')
