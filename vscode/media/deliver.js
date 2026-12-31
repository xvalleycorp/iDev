// Hai tab Spec và Delivery của trang Plan. Chạy sau plan.js và dùng el, button, post, jump… của nó; chữ cũng chỉ vào DOM bằng textContent.
const TABS = { now: 'For You', plan: 'All Items', specs: 'Spec', delivery: 'Delivery' }
const seenViews = {} // dữ liệu lần đọc trước, để đổi tab không phải chờ
let view = TABS[kept.view] && kept.view !== 'plan' ? kept.view : 'now' // danh sách đầy đủ chỉ hiện khi chủ tìm tới nó

function tabs() {
  const n = el('div', 'tabs', ...Object.entries(TABS).map(([k, w]) => { const b = button(w, '', () => go(k)); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(k === view)); return b }))
  n.setAttribute('role', 'tablist'); return n
}
function go(to) { view = to; kept.view = to; keep(); post('view', { view: to }); draw(); document.scrollingElement.scrollTop = 0 }
const day = s => new Date(s + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
const itemLink = i => button(i.title, 'link', () => { go('plan'); jump(i.ref) })

// ------------------------------------------------------------------ Spec
const PART = { covered: ['covered', 'Has an item'], wide: ['wide', 'Whole spec only'], none: ['gap', 'No item'], out: ['out', 'Left out'] }

function part(f, s) {
  const [dot, word] = s.changed.length ? ['moved', 'Changed after its check'] : PART[s.got], ref = `${f.file}#${s.key}`
  return el('div', 'part', el('i', `dot ${dot}`), el('div', 'body', el('div', '', button(s.title, 'link name', () => post('file', { path: f.file, line: s.line }))),
    ...(s.got === 'none' || s.got === 'wide' || s.changed.length ? [el('div', 'soft', s.text)] : []),
    ...(s.got === 'none' ? [] : s.items.map(i => el('div', '', itemLink(i), el('span', 'tag', s.changed.includes(i.ref) ? 'checked against the old wording' : WORD[i.state] || i.state)))),
    ...(s.got === 'none' || s.got === 'wide' ? [el('div', 'row', button('Add Item…', 'small', () => post('from', { ref, into: f.into, title: s.title })), button('Leave Out', 'small', () => post('leave', { ref })))] : [])), el('span', 'state', word))
}

function idea(f, r) {
  return el('div', 'idea', el('b', '', r.title),
    r.real ? '' : el('div', 'warn', 'The words it quotes are not in the spec. Check before you add it.'), r.like ? el('div', 'warn', `The plan may already have this: ${r.like}`) : '',
    r.quote ? el('blockquote', '', r.quote) : '', r.must.length ? el('ul', '', ...r.must.map((m, n) => el('li', '', m, r.checks[n] ? el('div', '', el('code', '', r.checks[n])) : ''))) : '',
    r.loose?.length ? el('div', 'soft', `Its check ${r.loose.join(', ')} is not specific to this, so it is left out. Add one once there is a test for it.`) : '',
    ...r.asks.map(q => el('div', '', el('b', '', 'Asks you: '), q)), el('div', 'row', button('Add to Plan', r.real && !r.like ? 'main' : '', () => post('take', { id: f.draft.id, n: String(r.n) })), button('Dismiss', '', () => post('skip', { id: f.draft.id, n: String(r.n) }))))
}

function ideas(f) {
  const d = f.draft; if (!d) return ''
  if (d.state === 'running') return el('p', 'soft', `${AGENTS[d.agent]} is reading this spec, started ${ago(d.when)}.`)
  if (d.state !== 'done') return el('p', 'soft', `The last proposal did not finish: ${d.error}`)
  const safe = d.rows.filter(r => r.real && !r.like)
  return el('section', 'you', el('h2', '', d.rows.length ? `${AGENTS[d.agent]} proposes ${plural(d.rows.length, 'item')}` : `${AGENTS[d.agent]} read this spec`), el('p', 'soft', `${ago(d.when)}${d.old ? ', and the spec has changed since' : ''}. Nothing is in the plan until you add it.`),
    ...d.rows.map(r => idea(f, r)), ...(d.gaps.length ? [el('p', '', 'What the spec leaves unclear:'), el('ul', '', ...d.gaps.map(g => el('li', '', g)))] : []),
    el('div', 'row', safe.length > 1 ? button(`Add All ${safe.length} That Quote the Spec`, '', () => post('take', { id: d.id, n: safe.map(r => r.n).join() })) : '', d.rows.length ? button('Dismiss All', 'quiet', () => post('skip', { id: d.id, n: d.rows.map(r => r.n).join() })) : ''))
}

// ---- spec dựng từ mã: từng vùng của app, mỗi vùng là một tệp trong docs/specs/built/
const STEPS = { map: () => 'is dividing the app into areas', read: r => `is reading ${r.area}`, refute: r => `is trying to refute what was written about ${r.area}`, mend: r => `is correcting ${r.area}` }
const builtDo = (op, more) => post('built', { op, ...more })

function area(a, free) {
  const [dot, word] = !a.file ? ['gap', 'Not written yet'] : a.asks ? ['moved', plural(a.asks, 'question')] : a.todo ? ['wide', 'Code changed'] : ['covered', 'Up to date']
  const say = [a.file ? `${plural(a.n, 'line')}${a.fine ? `, ${a.fine} confirmed by you` : ''}${a.wrong ? `, ${a.wrong} where the code is wrong` : ''}` : plural(a.files, 'code file'), a.file && a.old ? `${a.old} to read again` : ''].filter(Boolean).join('. ')
  const left = a.left?.length ? el('details', '', el('summary', 'soft', `${plural(a.left.length, 'line')} left out, the AIs do not agree`), el('ul', '', ...a.left.map(x => el('li', '', x.text, el('div', 'soft', x.says), el('div', 'places', ...x.at.map(p => path(`${p.file}${p.line ? ':' + p.line : ''}`, p.file, p.line || undefined))))))) : ''
  return el('div', 'part', el('i', `dot ${dot}`), el('div', 'body', el('div', '', a.file ? button(a.title, 'link name', () => post('file', { path: a.file })) : el('span', 'name', a.title)), a.what ? el('div', 'soft', a.what) : '', el('div', 'soft', say), left,
    a.todo && free ? el('div', 'row', button(a.file ? 'Update' : 'Write It', 'small', () => builtDo('read', { area: a.slug }))) : ''), el('span', 'state', word))
}

function built(b) {
  const r = b.running, done = b.areas.filter(a => a.file), todo = b.areas.filter(a => a.todo), lines = done.reduce((n, a) => n + a.n, 0), old = done.filter(a => a.todo).length, key = 'built areas'
  const sync = el('input'); sync.type = 'checkbox'; sync.checked = b.auto; sync.onchange = () => builtDo('auto', { on: sync.checked })
  const title = !b.areas.length ? 'No spec was written from the code yet' : !done.length ? `${plural(b.areas.length, 'area')} found, none written yet` : `${done.length} of ${plural(b.areas.length, 'area')} written, ${old ? `${old} behind the code` : 'none behind the code'}`
  const acts = r ? [button('Stop', '', () => builtDo('stop', { id: r.id }))] : [!b.areas.length ? button('Write Specs from Code…', 'main', () => builtDo('read', { first: true })) : todo.length > 3 ? button('Write the Next 3…', done.length ? '' : 'main', () => builtDo('read')) : '', todo.length && todo.length <= 3 ? button(`Write the Last ${plural(todo.length, 'Area')}…`, '', () => builtDo('read')) : '', todo.length > 3 ? button(`All ${todo.length}…`, '', () => builtDo('read', { all: todo.length })) : '', b.areas.length && b.loose ? button('Find More Areas', 'quiet', () => builtDo('map')) : '']
  const say = r ? `${AGENTS[r.agent]} ${STEPS[r.step](r)}, started ${ago(r.since)}.${r.more ? ` ${r.more} more after it.` : ''} You can leave this page.` : b.failed ? `It stopped${b.failed.area ? ` at ${b.failed.area}` : ''}: ${b.failed.error}`
    : !b.areas.length ? 'One AI reads the code and writes down what the app does, area by area. The other one tries to refute it, and only what both agree on is kept. When the code changes, only the lines it touches are read again.'
      : [lines ? `${plural(lines, 'line')}, each with its place in the code.` : '', b.loose ? `${plural(b.loose, 'code file')} belong${b.loose === 1 ? 's' : ''} to no area.` : ''].filter(Boolean).join(' ')
  const bar = b.areas.length ? (() => {
    const up = done.length - old, notDone = b.areas.length - done.length, wrap = el('div', 'bar')
    const seg = (cls, n) => { if (!n) return ''; const i = el('i', cls); i.style.flexGrow = n; return i }
    wrap.append(seg('ok', up), seg('you', old), seg('todo', notDone))
    wrap.setAttribute('aria-hidden', 'true')
    return wrap
  })() : ''
  return el('section', 'gate', el('div', 'row', el('h2', '', 'What the app does today'), el('span', 'gap'), ...acts), el('p', '', title), bar, say ? el('p', 'soft', say) : '',
    done.length ? el('label', 'sync', sync, el('span', '', 'Keep up with the code by itself'), el('span', 'soft', 'Ten minutes after a commit, at most 6 areas a day')) : '', b.areas.length ? el('div', '', ...some(key, b.areas, 12, a => area(a, !r))) : '')
}

function drawSpecs(v) {
  const used = v.files.filter(f => f.used || f.draft), rest = v.files.filter(f => !used.includes(f)), parts = used.filter(f => f.used).flatMap(f => f.sections).filter(s => s.got !== 'out')
  const none = parts.filter(s => s.got === 'none').length, wide = parts.filter(s => s.got === 'wide').length, own = parts.length - none - wide, moved = parts.filter(s => s.changed.length).length
  const lead = [none ? `${plural(none, 'part')} ${none === 1 ? 'has' : 'have'} no item.` : '', wide ? `${plural(wide, 'part')} ${wide === 1 ? 'is' : 'are'} only covered by an item for the whole spec, so nothing says ${wide === 1 ? 'it was' : 'they were'} read.` : '', parts.length && own === parts.length ? 'Nothing in them is left without an item.' : '', moved ? `${plural(moved, 'part')} changed after the work on ${moved === 1 ? 'it' : 'them'} was checked.` : ''].filter(Boolean).join(' ')
  const propose = (f, cls) => button('Propose Items…', cls, () => post('draft', { file: f.file }))
  const other = v.others.length ? button('Use Another File…', '', () => post('another', { files: v.others })) : ''
  const covSeg = (cls, n) => { if (!n) return ''; const i = el('i', cls); i.style.flexGrow = n; return i }
  const specSummary = parts.length ? el('section', 'vis-box',
    el('div', 'kpis',
      el('div', 'kpi ok', el('b', '', `${Math.round(own / parts.length * 100)}%`), el('span', '', `${own}/${parts.length} own item`)),
      el('div', 'kpi', el('b', '', String(wide)), el('span', '', 'Whole-spec only')),
      el('div', `kpi ${none ? 'warn' : 'ok'}`, el('b', '', String(none)), el('span', '', 'No item (gaps)')),
      el('div', `kpi ${moved ? 'warn' : ''}`, el('b', '', String(moved)), el('span', '', 'Changed after check'))),
    el('div', 'bar', covSeg('ok', Math.max(0, own - moved)), covSeg('you', moved), covSeg('work', wide), covSeg('gap', none))) : ''
  return [
    built(P.plan.built),
    el('header', '', el('div', '', el('p', 'soft', 'From the spec to the plan'), el('h1', '', parts.length ? `${own} of ${plural(parts.length, 'part')} of the specs ${own === 1 ? 'has its' : 'have their'} own item` : 'No plan item points to a spec yet'),
      el('p', 'lead', lead || 'An AI can read a spec and propose items. Each one quotes the words it rests on, and you choose which go into the plan.')), el('div', 'row', other)),
    specSummary,
    ...used.map(f => {
      const d = el('details', 'book'), fill = el('div', '', ideas(f), ...f.sections.map(s => part(f, s)))
      d.append(el('summary', '', el('h2', '', f.title), el('span', 'soft', f.file)), el('div', 'row', propose(f, f.sections.some(s => s.got === 'none') && !f.draft?.rows.length ? 'main' : '')), fill); d.open = kept.closed?.includes(f.file) !== true
      d.ontoggle = () => { kept.closed = (kept.closed || []).filter(x => x !== f.file).concat(d.open ? [] : [f.file]); keep() }
      return d
    }),
    rest.length ? el('section', '', el('h2', '', 'Specs no plan uses'), ...rest.slice(0, 40).map(f => el('div', 'part', el('i', 'dot out'), el('div', 'body', button(f.title, 'link', () => post('file', { path: f.file })), el('span', 'soft', `${f.file}, ${plural(f.sections.length, 'part')}`)), propose(f, 'small')))) : '',
    !v.files.length ? el('p', 'soft', 'iDev looks in docs/specs/ and at the files named on the “from:” line of plan items. Any other Markdown file can be used too.') : '']
}

// ------------------------------------------------------------------ Delivery
const LINES = [['total', 'In scope', '--s-total'], ['done', 'Ticked', '--s-done'], ['checked', 'Passed a check at least once', '--s-checked']]
const svg = (tag, at, ...kids) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(at)) n.setAttribute(k, v); n.append(...kids); return n }

function chart(line) {
  const W = Math.max(320, Math.min(984, main.clientWidth - 56)), H = 240, L = 40, R = 44, T = 12, B = 26, top = Math.max(1, ...line.map(d => d.total)), raw = top / 4, mag = 10 ** Math.floor(Math.log10(raw)), step = Math.max(1, [1, 2, 5, 10].map(k => k * mag).find(k => k >= raw)), max = Math.ceil(top / step) * step
  const x = n => L + (line.length < 2 ? 0 : n / (line.length - 1) * (W - L - R)), y = v => T + (1 - v / max) * (H - T - B)
  const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Items over time. ${LINES.map(([k, w]) => `${w}: ${line.at(-1)[k]}`).join(', ')}. The table below has every day.` })
  for (let v = 0; v <= max; v += step) s.append(svg('line', { class: 'grid', x1: L, x2: W - R, y1: y(v), y2: y(v) }), svg('text', { x: L - 8, y: y(v) + 4, 'text-anchor': 'end' }, String(v)))
  const ticks = Math.min(line.length - 1, W < 560 ? 3 : 6); for (const n of new Set(Array.from({ length: ticks + 1 }, (_, k) => Math.round(k / ticks * (line.length - 1))))) s.append(svg('text', { x: x(n), y: H - 6, 'text-anchor': !n ? 'start' : n === line.length - 1 ? 'end' : 'middle' }, day(line[n].day)))
  // Plan đổi theo từng lần sửa, không trôi đều giữa hai ngày: vẽ bậc thang.
  for (const [k, , c] of LINES) { const p = svg('path', { d: line.map((d, n) => n ? `H${x(n).toFixed(1)}V${y(d[k]).toFixed(1)}` : `M${x(0)},${y(d[k]).toFixed(1)}`).join('') }); p.style.stroke = `var(${c})`; s.append(p) }
  const last = line.at(-1), taken = []; for (const [k] of LINES) { const at = y(last[k]) + 4; if (taken.every(t => Math.abs(t - at) > 12)) { taken.push(at); s.append(svg('text', { x: W - R + 8, y: at }, String(last[k]))) } }
  const hair = svg('line', { class: 'hair', y1: T, y2: H - B, visibility: 'hidden' }), tip = el('div', 'tip'), box = el('div', 'chart', s, tip); s.append(hair); tip.hidden = true
  const show = n => { const d = line[n]; hair.setAttribute('x1', x(n)); hair.setAttribute('x2', x(n)); hair.setAttribute('visibility', 'visible'); tip.replaceChildren(el('div', 'soft', day(d.day)), ...LINES.map(([k, w]) => el('div', '', el('b', '', String(d[k])), ` ${w.toLowerCase()}`))); tip.hidden = false; const f = x(n) / W; tip.style.left = f > .6 ? '' : `calc(${f * 100}% + 10px)`; tip.style.right = f > .6 ? `calc(${(1 - f) * 100}% + 10px)` : '' }
  const hide = () => { tip.hidden = true; hair.setAttribute('visibility', 'hidden') }
  s.onpointermove = e => { const r = s.getBoundingClientRect(), n = Math.round(((e.clientX - r.left) / r.width * W - L) / (W - L - R) * (line.length - 1)); show(Math.max(0, Math.min(line.length - 1, n || 0))) }; s.onpointerleave = hide
  let at = line.length - 1; s.setAttribute('tabindex', '0'); s.onfocus = () => show(at); s.onblur = hide; s.onkeydown = e => { const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (by) { e.preventDefault(); at = Math.max(0, Math.min(line.length - 1, at + by)); show(at) } }
  const legend = el('div', 'legend', ...LINES.map(([, w, c]) => { const i = el('i', ''); i.style.background = `var(${c})`; return el('span', '', i, w) }))
  const rows = line.filter((d, n) => !n || n === line.length - 1 || LINES.some(([k]) => d[k] !== line[n - 1][k]))
  const table = el('details', '', el('summary', 'soft', 'Show as a table'), el('table', 'days', el('thead', '', el('tr', '', el('th', '', 'Day'), ...LINES.map(([, w]) => el('th', '', w)))), el('tbody', '', ...rows.map(d => el('tr', '', el('td', '', day(d.day)), ...LINES.map(([k]) => el('td', '', String(d[k]))))))))
  return el('section', '', el('h2', '', 'Items over time'), legend, box, table)
}

function drawDelivery(v) {
  const f = v.forecast, n = v.numbers, report = kind => post('report', { kind, files: P.plan.books.map(b => b.file) })
  if (!v.total) return [el('div', 'empty', el('h1', '', 'Nothing to deliver yet'), el('p', '', 'Add items to the plan, or start from a spec.'), button('Start from a Spec', 'main', () => go('specs')))]
  const [big, small] = { done: ['Every item is ticked', ''], far: ['More than a year at this pace', `${plural(f.finished, 'item')} finished in the last ${f.days} days, ${f.left} left.`],
    thin: ['Too early to say when it is done', `${plural(f.finished, 'item')} finished in the last ${plural(f.days, 'day')}. A date needs at least 5 in a week or more of history.`] }[f.why] || [`Likely done around ${day(f.likely)}, ${day(f.late)} if it goes slowly`, `${f.left} left, ${f.finished} finished in the last ${f.days} days. This assumes nothing is added.`]
  const facts = [`${v.holds} of ${v.done} ticked ${v.holds === 1 ? 'item has' : 'items have'} a check that passes on today's code.`, v.added ? `${plural(v.added, 'item')} added to the scope in the last 4 weeks.` : '', n.ran ? `${n.first} of ${n.ran} passed their check the first time.` : '',
    n.merged ? `Agents take ${hours(n.agent_h)}, then work waits ${hours(n.wait_h)} for you (median of ${n.merged} merged).` : '', v.forced ? `${v.forced} of ${v.merged} merged against a warning.` : '',
    v.drills.total ? `Of ${plural(v.drills.total, 'planted flaw')}, checks caught ${v.drills.check} and reviewers ${v.drills.review}.` : 'No planted flaws yet, so nobody knows how much the checks and reviews miss. In a terminal: idev drill PROJECT TASK'].filter(Boolean)
  const stuck = el('section', 'you', el('h2', '', v.stuck.length ? `${plural(v.stuck.length, 'item')} waiting for you` : 'Nothing is waiting for you'),
    el('ul', 'waits', ...v.stuck.slice(0, 10).map(s => el('li', '', itemLink(s), el('span', 'tag', WORD[s.state] || s.state), el('div', 'soft', [s.say, s.blocks ? `Holds up ${plural(s.blocks, 'other item')}` : '', s.since ? `Last change ${ago(s.since)}` : ''].filter(Boolean).join('. ').replace('?.', '?'))))))
  const donePct = Math.round(v.done / v.total * 100)
  const holdPct = v.done ? Math.round(v.holds / v.done * 100) : 0
  const passPct = n.ran ? Math.round(n.first / n.ran * 100) : null
  const kpis = el('section', 'kpis',
    el('div', `kpi ${donePct >= 80 ? 'ok' : ''}`, el('b', '', `${donePct}%`), el('span', '', `${v.done}/${v.total} ticked`)),
    el('div', `kpi ${v.done && holdPct >= 70 ? 'ok' : v.done ? 'warn' : ''}`, el('b', '', v.done ? `${holdPct}%` : '—'), el('span', '', `${v.holds}/${v.done} holds today`)),
    ...(passPct != null ? [el('div', `kpi ${passPct >= 75 ? 'ok' : 'warn'}`, el('b', '', `${passPct}%`), el('span', '', `${n.first}/${n.ran} first-try pass`))] : []),
    ...(n.merged ? [el('div', 'kpi', el('b', '', hours(n.wait_h) || '—'), el('span', '', `wait · agent ${hours(n.agent_h)}`))] : []),
    el('div', `kpi ${v.stuck.length ? 'warn' : 'ok'}`, el('b', '', String(v.stuck.length)), el('span', '', 'Waiting for you')))
  return [el('header', '', el('div', '', el('p', 'soft', `${P.name} on ${P.host}`), el('h1', '', big), el('p', 'lead', small)), el('div', 'row', button('Write a Report…', '', () => report('')), button('Handover…', 'main', () => report('handover')))),
    kpis,
    v.line.length > 1 ? chart(v.line) : '', stuck, el('section', '', el('h2', '', 'How far to trust it'), el('ul', '', ...facts.map(x => el('li', '', x))))]
}

function drawView() {
  if (view === 'now') return drawNow()
  const v = seenViews[view]
  main.replaceChildren(tabs(), ...(v ? (view === 'specs' ? drawSpecs(v) : drawDelivery(v)).filter(x => x !== '') : [el('p', 'soft', 'Reading…')]))
}
let wide = 0; new ResizeObserver(() => { if (view !== 'delivery' || !P || Math.abs(main.clientWidth - wide) < 8) return; wide = main.clientWidth; drawView() }).observe(main)
window.addEventListener('message', ({ data: m }) => {
  if (m.ev !== 'view') return
  const same = JSON.stringify(m.data) === JSON.stringify(seenViews[m.view]); seenViews[m.view] = m.data
  if (view === m.view && P && !same) { const at = document.scrollingElement.scrollTop; drawView(); document.scrollingElement.scrollTop = at }
})
