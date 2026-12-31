// Trang Plan. Mọi chữ tới từ repo và từ agent nên chỉ đưa vào DOM bằng textContent.
const api = acquireVsCodeApi()
const el = (tag, cls, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; n.append(...kids.filter(k => k != null && k !== '')); return n }
const button = (text, cls, f) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = e => { e.stopPropagation(); f(e) }; return b }
const post = (what, more) => api.postMessage({ do: what, ...more })
const AGENTS = { claude: 'Claude Code', agy: 'Antigravity', idev: 'iDev', you: 'You' }
const WORD = { asked: 'Your answer', decide: 'Your decision', stuck: 'Stuck', broken: 'Broken', disputed: 'Disputed', stale: 'Out of date', open: 'Open goals', merged: 'Merged', holds: 'Holds', claimed: 'No evidence', working: 'Working', doing: 'In progress', todo: 'To do', cut: 'Dropped' }
const YOU = ['asked', 'decide', 'stuck', 'broken', 'disputed', 'merged']
const GROUPS = [['Needs you', YOU, 'you'], ['Working', ['working', 'doing'], 'work'], ['Holds', ['holds'], 'ok'], ['Out of date', ['stale'], 'old'], ['Open goals', ['open'], 'gap'], ['No evidence', ['claimed'], 'none'], ['To do', ['todo'], 'todo']]
const GATES = { check: 'Check', review: 'Review', challenge: 'Challenge', owner: 'You' }
const GOT = { pass: 'passed', fail: 'failed', unclear: 'unclear', none: 'none yet', forced: 'merged against a warning', hidden: 'hidden until you say what breaks' }
const OWN = { owner: { pass: 'You merged it', forced: 'You merged it against a warning' }, challenge: { pass: 'Challenge: could not refute it', fail: 'Challenge: refuted', unclear: 'Challenge: could not tell' } }
const said = h => OWN[h.name]?.[h.got] || `${GATES[h.name]} ${GOT[h.got]}`
// Thứ đang đỡ một điều phải đúng.
const BEHIND = { check: { pass: 'its check passes', fail: 'its check fails' }, review: { pass: 'only read by', fail: 'refuted by', hidden: 'review hidden' }, challenge: { pass: 'only read by' } }
const behind = g => { const w = BEHIND[g.by]?.[g.got]; return !w ? g.check ? 'its check has not run' : 'nothing checks this' : `${w}${/by$/.test(w) ? ` ${AGENTS[g.who] || g.who}` : ''}${g.old.length ? ', before the code changed' : ''}` }
const MORE = 150

let P = null, only = null, busyText = '', kept = api.getState() || {}
const openFiles = new Set(kept.files || []), openItems = new Set(kept.items || []), typed = new Map(), shown = new Map()
const keep = () => api.setState({ ...kept, files: [...openFiles], items: [...openItems] })
const ago = t => { const m = Math.max(0, Date.now() / 1000 - t) / 60; return m < 1 ? 'just now' : m < 60 ? `${m | 0} min ago` : m < 1440 ? `${m / 60 | 0} h ago` : `${m / 1440 | 0} d ago` }
const hours = h => h == null ? '' : h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `${h} h` : `${Math.round(h / 24)} days`
const plural = (n, w, ws = w + 's') => `${n} ${n === 1 ? w : ws}`

const busy = el('div', 'busy'), oops = el('div', 'oops'), main = el('main')
busy.setAttribute('role', 'status'); oops.setAttribute('role', 'alert'); busy.hidden = oops.hidden = true
const away = el('div', 'away'), awaySays = el('span'), awayWhy = el('span', 'soft'), again = button('Reconnect', 'main', () => { again.disabled = true; post('reconnect') }); away.append(awaySays, awayWhy, again); away.setAttribute('role', 'status'); away.hidden = true
document.body.append(busy, away, oops, main)

const all = () => P.plan.books.flatMap(b => b.items)
const match = i => !only || (only.refs ? only.refs.has(i.ref) : only.states.includes(i.state))

// Bốn khâu của một mục. Đạt mà mã đã đổi thì vạch chỉ còn viền: đã từng đạt, giờ chưa biết.
function track(i) {
  if (!i.gates?.check) return el('span', 'track')
  const say = Object.entries(GATES).map(([k, w]) => `${OWN[k]?.[i.gates[k].got] || `${w}: ${GOT[i.gates[k].got]}`}${i.gates[k].old.length ? ', before the code changed' : ''}`).join('\n')
  const n = el('span', 'track', ...Object.keys(GATES).map(k => el('i', `${i.gates[k].got}${i.gates[k].old.length ? ' old' : ''}`)))
  n.title = say; n.setAttribute('role', 'img'); n.setAttribute('aria-label', say.replace(/\n/g, '. '))
  return n
}

function field(key, hint, label, go, many) { // giữ chữ đang gõ khi trang vẽ lại
  const f = el('form', 'say'), t = el(many ? 'textarea' : 'input')
  t.placeholder = hint; t.setAttribute('aria-label', hint); t.value = typed.get(key) || ''; t.dataset.key = key
  if (many) t.rows = 2
  t.oninput = () => typed.set(key, t.value)
  const b = el('button', many ? 'main' : '', label); b.type = 'submit'
  f.onsubmit = e => { e.preventDefault(); if (!t.value.trim()) return t.focus(); go(t.value); typed.delete(key); t.value = '' }
  f.append(t, b); return f
}

const line = (name, ...kids) => el('div', 'line', el('span', 'name', name), el('div', '', ...kids))
const path = (text, file, at) => button(text, 'link', () => post('file', { path: file, line: at }))

function evidence(h) {
  const when = `${h.name === 'owner' ? '' : `${AGENTS[h.by] || h.by}, `}${ago(h.when)}${h.at ? `, on ${h.at.slice(0, 7)}` : ''}`
  const old = h.old.length ? el('div', 'soft', `Since then: ${h.old.slice(0, 6).join(', ')}${h.old.length > 6 ? ` and ${h.old.length - 6} more` : ''}`) : ''
  return el('li', '', el('i', `dot ${h.got}${h.old.length ? ' old' : ''}`), el('div', '', el('b', '', said(h)), el('span', 'soft', ` ${when}${h.old.length ? ', out of date' : ''}`), h.note ? el('div', '', h.note) : '', old))
}

function actions(i, t) {
  const live = t && !t.merged, go = (op, label, cls) => button(label, cls || '', () => post('task', { op, id: t.id })), got = []
  if (i.state === 'working') { if (live && t.state === 'running') got.push(go('stop', 'Stop')); return got }
  if (live && i.state !== 'asked') {
    if (t.sealed) got.push(button('Say What Breaks If This Is Wrong', 'main', () => post('stake', { id: t.id })))
    if (t.branch) got.push(go('diff', 'View Changes', t.sealed ? '' : 'main'), go('review', 'Review'), go('check', 'Check Again'), go('merge', 'Merge…'))
    got.push(go('reply', 'Reply to Agent'))
  }
  if (!live && ['todo', 'doing', 'broken', 'disputed', 'stale', 'open', 'claimed'].includes(i.state)) got.push(button(['todo', 'doing'].includes(i.state) ? 'Give to Agent' : 'Have an Agent Fix It', i.state === 'todo' ? 'main' : '', () => post('give', { ref: i.ref, title: i.title })))
  if (['stale', 'open', 'broken', 'claimed', 'holds', 'merged', 'disputed'].includes(i.state)) {
    if (i.check || Object.keys(i.own).length || i.history.some(h => h.name === 'check')) got.push(button('Check Again', i.state === 'stale' || i.state === 'broken' ? 'main' : '', () => post('prove', { ref: i.ref })))
    got.push(button('Challenge', '', () => post('challenge', { ref: i.ref })))
  }
  if (i.mark === 'cut') got.push(button('Reopen', '', () => post('undo', { ref: i.ref })))
  else got.push(button(i.mark === 'done' ? 'Untick' : 'Tick', i.state === 'merged' ? 'main' : '', () => post(i.mark === 'done' ? 'undo' : 'done', { ref: i.ref })))
  return got
}

function detail(i) {
  const t = i.tasks.at(-1), box = el('div', 'detail'), file = i.ref.slice(0, i.ref.lastIndexOf('#'))
  if (i.asks.length) box.append(el('div', 'ask', ...i.asks.map(q => el('p', '', q)), field('answer' + i.ref, 'Your answer', 'Answer', text => post('answer', { ref: i.ref, text }), true), el('p', 'soft', t && !t.merged && t.questions?.length ? `Goes into the plan as a decision, and ${AGENTS[t.agent]} continues.` : 'Goes into the plan as a decision.')))
  if (i.from.length) box.append(line('From', ...i.from.map(f => el('div', '', /^[\w./ -]+\.\w+(#.*)?$/.test(f) ? path(f, f.split('#')[0]) : f))))
  if (i.goals.length) box.append(line('Must hold', ...i.goals.map((g, n) => el('div', 'must', el('i', `dot ${g.got}${g.old.length ? ' old' : ''}`), el('div', '', g.text, el('span', `tag ${g.got}`, behind(g)), g.check ? el('div', '', el('code', '', g.check)) : '', g.note ? el('div', 'soft', g.note) : ''),
    i.kind === 'box' && !g.check ? button('Add Check', 'small', () => post('goal', { ref: i.ref, n: n + 1, text: g.text })) : ''))))
  const rows = (t?.rows || []).filter(r => !i.must.includes(r.text)) // điều chủ chỉ dặn riêng cho lần giao này
  if (rows.length) box.append(line(i.goals.length ? 'For this task' : 'Must hold', ...rows.map(r => el('div', '', r.text, r.got ? el('span', `tag ${r.got}`, { pass: 'reviewer: holds', fail: 'reviewer: fails', hidden: 'review hidden', unchecked: 'reviewer: not checked', unclear: 'reviewer: unclear' }[r.got] || r.got) : '', r.why ? el('div', 'soft', r.why) : ''))))
  if (i.check && !(i.goals.length === 1 && i.goals[0].check === i.check)) box.append(line('Check', el('code', '', i.check)))
  if (i.rests.length) box.append(line('Rests on', ...i.rests.map(r => el('div', '', r.ref ? button(r.title, 'link', () => jump(r.ref)) : r.text, el('span', 'tag', r.ref ? WORD[r.state] || r.state : 'not in the plans')))))
  if (i.trust.length) box.append(line('On trust', ...i.trust.map(x => el('div', '', x))))
  const made = i.tasks.flatMap(t => (t.decided || []).map(d => ({ d, by: t.agent }))).filter(x => !i.said.some(s => s.includes(x.d)))
  if (i.said.length || made.length) box.append(line('Decided', ...i.said.map(s => el('div', '', s)), ...made.map(x => el('div', 'chose', el('span', '', x.d, el('span', 'soft', ` ${AGENTS[x.by]} chose this`)), i.kind === 'box' ? button('Accept', 'small', () => post('note', { ref: i.ref, text: x.d })) : ''))))
  if (i.notes.length) box.append(line('Notes', ...i.notes.map(n => el('div', '', n))))
  if (t?.why?.length || t?.touched?.length || t?.stake) box.append(line('Risk', t.why?.length ? el('div', '', `High, it touches ${t.why.slice(0, 5).join(', ')}`) : '', t.stake ? el('div', '', `If this is wrong: ${t.stake}`) : '', t.touched?.length ? el('div', '', `Changed tests or build files that were there before: ${t.touched.join(', ')}`) : ''))
  if (i.history.length) box.append(line('Evidence', el('ul', 'proof', ...[...i.history].reverse().map(evidence))))
  if (i.tasks.length) box.append(line('Work', ...i.tasks.map(t => el('div', '', button(`${AGENTS[t.agent]}, ${t.state === 'done' && t.merged ? 'merged' : t.state}`, 'link', () => post('saw', { id: t.id })), el('span', 'soft', ` ${ago(t.updated)}, ${plural(t.turns, 'turn')}${t.files !== undefined && !t.merged ? `, ${plural(t.files, 'file')} changed` : ''}`)))))
  if (i.kind === 'box') box.append(field('note' + i.ref, 'Record a decision', 'Add', text => post('note', { ref: i.ref, text })), ...(i.must.length ? [] : [field('must' + i.ref, 'What must be true when this is done?', 'Add', text => post('must', { ref: i.ref, text }))]), ...(i.check ? [] : [field('check' + i.ref, 'Command that checks it, for example npm test -- auth', 'Add', text => post('check', { ref: i.ref, text }))]))
  box.append(el('div', 'row', ...actions(i, t), path('Open in Editor', file, i.line)))
  return box
}

function row(i) {
  const d = el('details', `item ${i.state}`), s = el('summary', '', track(i), el('span', 'title', i.title), el('span', `state ${i.state}`, WORD[i.state] || i.state))
  if (i.depth) d.style.marginLeft = `${Math.min(i.depth, 4) * 18}px`
  if (i.say && !['claimed', 'holds'].includes(i.state)) s.append(el('span', 'why', i.say))
  d.dataset.ref = i.ref; d.append(s); d.open = openItems.has(i.ref); if (d.open) d.append(detail(i))
  d.ontoggle = () => { if (d.open === openItems.has(i.ref)) return; d.open ? openItems.add(i.ref) : openItems.delete(i.ref); keep(); if (d.open && !d.querySelector('.detail')) d.append(detail(i)) }
  return d
}

function book(b) {
  const items = b.items.filter(match); if (!items.length) return ''
  const d = el('details', 'book'), n = b.items.filter(i => i.mark === 'done').length, holds = b.items.filter(i => i.state === 'holds').length, body = el('div', '')
  const head = el('summary', '', el('h2', '', b.title), el('span', 'soft', `${b.file}, ${n} of ${b.items.length} ticked${holds ? `, ${holds} ${holds === 1 ? 'holds' : 'hold'} today` : ''}`))
  const fill = () => {
    let last = null; const most = shown.get(b.file) || MORE
    const kids = []
    for (const i of items.slice(0, most)) { if (i.section !== last) { last = i.section; if (last) kids.push(el('h3', '', last)) } kids.push(row(i)) }
    if (items.length > most) kids.push(button(`Show ${Math.min(items.length - most, MORE)} more of ${items.length - most}`, 'quiet', () => { shown.set(b.file, most + MORE); fill() }))
    if (!only) { const end = [...b.items].reverse().find(i => i.kind === 'box' && !i.depth); if (end) kids.push(field('add' + b.file, 'Add an item', 'Add', text => post('add', { ref: end.ref, text }))) }
    body.replaceChildren(...kids)
  }
  d.append(head, body); d.open = !!only || openFiles.has(b.file) || (P.plan.books.length <= 3 && !kept.shut?.includes(b.file))
  if (d.open) fill()
  d.ontoggle = () => { if (d.open && !body.childNodes.length) fill(); if (only) return; d.open ? openFiles.add(b.file) : openFiles.delete(b.file); kept.shut = (kept.shut || []).filter(f => f !== b.file).concat(d.open ? [] : [b.file]); keep() }
  return d
}

function headline(c, total) {
  const n = s => s.reduce((a, k) => a + (c[k] || 0), 0), ticked = all().filter(i => i.mark === 'done').length, you = n(YOU)
  return [ticked ? `${ticked} of ${total} ticked, ${n(['holds'])} ${n(['holds']) === 1 ? 'holds' : 'hold'} on today's code` : `${plural(total, 'item')}, none ticked yet`, you ? `${you === 1 ? '1 needs' : `${you} need`} you.` : 'Nothing needs you right now.']
}

function jump(ref) {
  view = kept.view = 'plan'; only = null; openItems.add(ref); openFiles.add(ref.slice(0, ref.lastIndexOf('#'))); keep(); draw()
  const n = [...document.querySelectorAll('#plan .item')].find(n => n.dataset.ref === ref); n?.scrollIntoView({ block: 'center' }); return n
}

// Điều các kết luận ở trên đang dựa vào mà không ai kiểm.
function trusted(all) {
  const box = el('section', '', el('h2', '', 'Taken on trust'), el('p', 'soft', 'What the results here lean on without any check.')), list = el('ul', '')
  const fill = most => { list.replaceChildren(...all.slice(0, most).map(x => el('li', '', x.ref ? button(x.say, 'link', () => jump(x.ref)) : x.say))); if (all.length > most) list.append(el('li', '', button(`${all.length - most} more`, 'link', () => fill(1e9)))) }
  fill(5); box.append(list); return box
}

function draw() {
  if (view !== 'plan' && !(view === 'now' && !P.plan.numbers.total)) return drawView()
  const { plan } = P, c = plan.numbers.states, total = plan.numbers.total, at = document.scrollingElement.scrollTop, on = document.activeElement?.dataset?.key, pos = document.activeElement?.selectionStart
  if (!total) return main.replaceChildren(tabs(), el('div', 'empty', el('h1', '', `${P.name} has no plan yet`), el('p', '', 'iDev reads the plans already in the project: “- [ ]” lists and ✅ / ⬜ tables in files such as docs/ROADMAP.md, docs/plans/ or backlogs/.'), field('first', 'First item', 'Start docs/plans/plan.md', text => post('add', { ref: 'docs/plans/plan.md', text })), el('p', '', button('Start from a Spec', '', () => go('specs')))))
  const [big, small] = headline(c, total), n = plan.numbers
  const bar = el('div', 'bar'); bar.setAttribute('aria-hidden', 'true')
  const chips = el('div', 'chips')
  for (const [name, states, cls] of GROUPS) {
    const k = states.reduce((a, s) => a + (c[s] || 0), 0); if (!k) continue
    const seg = el('i', cls); seg.style.flexGrow = k; bar.append(seg)
    const b = button('', 'chip', () => { only = only?.name === name ? null : { name, states }; draw() }); b.append(el('i', `key ${cls}`), `${name} ${k}`); b.setAttribute('aria-pressed', String(only?.name === name)); chips.append(b)
  }
  if (only && !GROUPS.some(g => g[0] === only.name)) chips.append(button(`Showing ${plural(only.refs.size, 'item')}, show all`, 'chip on', () => { only = null; draw() }))
  const first = plan.books.flatMap(b => b.items).filter(i => YOU.includes(i.state)), ch = plan.challenge
  const facts = [n.merged ? `Agents take ${hours(n.agent_h)}, then work waits ${hours(n.wait_h)} for you (median of ${n.merged} merged).` : '', n.ran ? `${n.first} of ${n.ran} passed their check the first time.` : '', plan.dirty ? `${plural(plan.dirty, 'file')} not committed: evidence only covers commits.` : ''].filter(Boolean)
  const seen = el('section', '', el('h2', '', 'Worth a look'), plan.insights.length ? el('ul', 'insights', ...plan.insights.map(x => el('li', x.kind, x.refs.length ? button(x.say, 'link', () => { only = { name: x.say, refs: new Set(x.refs) }; draw(); document.getElementById('plan').scrollIntoView() }) : x.view ? button(x.say, 'link', () => go(x.view === 'spec' ? 'specs' : x.view)) : x.say))) : el('p', 'soft', 'Nothing stands out.'), ...facts.map(f => el('p', 'soft', f)))
  const doubt = el('section', '', el('h2', '', 'Independent challenge'), el('p', '', !ch ? 'No AI has tried to refute this plan yet.' : ch.state === 'running' ? `${AGENTS[ch.agent]} is on it, started ${ago(ch.when)}.` : ch.state !== 'done' ? `The last one did not finish: ${ch.error}` : `${AGENTS[ch.agent]}, ${ago(ch.when)}. ${ch.old ? `${plural(ch.old, 'code file')} changed since.` : 'The code has not changed since.'}`),
    ...(ch?.gaps?.length ? [el('p', '', 'It says no item covers:'), el('ul', '', ...ch.gaps.map(g => el('li', '', g)))] : []),
    el('div', 'row', button('Challenge Now', '', () => post('challenge')), ch ? button('What It Was Given and Said', 'link', () => post('saw', { id: ch.id })) : ''))
  main.replaceChildren(tabs(),
    el('header', '', el('div', '', el('p', 'soft', `${P.name} on ${P.host}${plan.head ? `, at ${plan.head.slice(0, 7)}` : ''}`), el('h1', '', big), el('p', 'lead', small)), el('div', 'row', c.stale || c.broken ? button('Check Again', 'main', () => post('prove')) : '', button('Refresh', '', () => post('refresh')))),
    bar, chips,
    ...(first.length && !only ? [el('section', 'you', el('h2', '', 'Needs you'), ...first.slice(0, 12).map(row), first.length > 12 ? button(`All ${first.length}`, 'link', () => { only = { name: 'Needs you', states: YOU }; draw() }) : '')] : []),
    ...(only ? [] : [el('div', 'two', seen, doubt, ...(plan.trust.length ? [trusted(plan.trust)] : []))]), el('div', '', ...plan.books.map(book)))
  main.lastChild.id = 'plan'
  document.scrollingElement.scrollTop = at
  if (on) { const t = [...document.querySelectorAll('[data-key]')].find(n => n.dataset.key === on); if (t) { t.focus(); if (pos != null) t.setSelectionRange(pos, pos) } }
}

window.addEventListener('message', ({ data: m }) => {
  if (m.ev === 'busy') { busyText = m.text; busy.textContent = m.text; busy.hidden = !m.text; if (m.text) oops.hidden = true }
  else if (m.ev === 'oops') { oops.textContent = m.text; oops.hidden = false; oops.load = !!m.load; if (!P) main.replaceChildren() }
  else if (m.ev === 'away') { away.hidden = false; awaySays.textContent = m.trying ? `Connecting to ${m.host}…` : `Not connected to ${m.host}.${P ? ' This is what was read last.' : ''}`; awayWhy.textContent = awayWhy.title = m.trying ? '' : m.why || ''; again.disabled = !!m.trying; if (!P) main.replaceChildren() }
  else if (m.ev === 'focus') {
    if (!P || !all().some(i => i.ref === m.ref)) return
    const n = jump(m.ref); (n?.querySelector('.ask textarea') || n?.querySelector('summary'))?.focus({ preventScroll: true })
  } else if (m.ev === 'plan') {
    away.hidden = true; if (oops.load) oops.hidden = true
    // Không có gì đổi thì đừng vẽ lại dưới tay người đang đọc.
    const { at, ...now } = m.plan, sig = JSON.stringify(now); if (P?.sig === sig) return
    P = { ...m, sig }; kept = { ...kept, host: m.host, name: m.name, path: m.path }; keep(); oops.hidden = true; draw()
  }
})
main.append(el('p', 'soft', 'Reading the plan…'))
post('ready', { view: kept.view })
