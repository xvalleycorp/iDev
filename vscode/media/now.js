// Tab For You: chỉ những chỗ cần chủ quyết. AI đọc các mục còn mở, AI kia soát lại; chủ duyệt, trả lời, hoặc quyết phần đã làm xong.
// Chạy sau plan.js và deliver.js, dùng el, button, field, row… của chúng; chữ của agent chỉ vào DOM bằng textContent.
const openCards = new Set(), more = new Map()
const GOTTEN = { done: 'Already in the code', dropped: 'No longer needed' }
const sweep = (op, x, n, rest) => post('sweep', { op, id: x.id, n, ...rest })
const and = xs => xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`
const some = (key, all, most, f) => { const n = more.get(key) || most; return [...all.slice(0, n).map(f), all.length > n ? button(`Show ${Math.min(most, all.length - n)} more of ${all.length - n}`, 'quiet', () => { more.set(key, n + most); draw() }) : ''] }

function finding(c, r, how) {
  const places = r.at.filter(x => x.real).map(x => path(`${x.file}${x.line ? ':' + x.line : ''}`, x.file, x.line || undefined)), s = r.second, by = AGENTS[c.agent], other = c.second && AGENTS[c.second.agent]
  const acts = how === 'agreed' ? [button('Keep Open', 'quiet small', () => sweep('keep', c, r.n))]
    : how === 'split' ? [button('Close It', 'small', () => sweep('ok', c, r.n)), button('Keep Open', 'small', () => sweep('keep', c, r.n))]
      : [button('Done', 'small', () => sweep('done', c, r.n)), button('Drop', 'small', () => sweep('drop', c, r.n)), button('Keep Open', 'small', () => sweep('keep', c, r.n))]
  return el('li', '', el('div', 'what', el('b', '', r.title), el('div', '', how === 'agreed' ? r.why : el('span', '', el('span', 'soft', `${by}: `), r.why)),
    how === 'split' && s ? el('div', '', el('span', 'soft', `${other} ${s.got === 'disagree' ? 'disagrees' : 'could not tell'}: `), s.why) : '', places.length ? el('div', 'places', ...places) : ''), el('div', 'acts', ...acts))
}

function card(c) {
  const kinds = Object.keys(GOTTEN).map(k => [k, c.agreed.filter(r => r.got === k)]).filter(x => x[1].length), n = c.agreed.length
  const d = el('details', 'card'), alone = c.second?.state === 'failed'
  const say = [kinds.length ? `${and(kinds.map(([k, x]) => `${x.length} ${k === 'done' ? 'already in the code' : 'no longer needed'}`))}. Both AIs agree.` : '', c.split.length ? `${c.split.length} ${alone ? 'read by one AI only' : 'they do not agree on'}.` : '', c.unsure.length ? `${c.unsure.length} unclear.` : ''].filter(Boolean).join(' ')
  const s = el('summary', '', el('div', '', el('h3', '', c.title), el('div', '', say), el('div', 'soft', `${c.file}, ${ago(c.when)}`)), n ? button(`Close ${plural(n, 'Item')}`, 'main', () => sweep('ok', c, c.agreed.map(r => r.n).join())) : '')
  const list = (title, rows, how) => rows.length ? [el('h4', '', title), el('ul', 'found', ...some(c.id + title, rows, 20, r => finding(c, r, how)))] : []
  const body = () => [...kinds.flatMap(([k, x]) => list(GOTTEN[k], x, 'agreed')), ...list(alone ? `Only ${AGENTS[c.agent]} read these` : 'They do not agree', c.split, 'split'), ...list('Could not tell', c.unsure, 'unsure')]
  d.append(s); d.open = openCards.has(c.id); if (d.open) d.append(...body())
  d.ontoggle = () => { if (d.open === openCards.has(c.id)) return; d.open ? openCards.add(c.id) : openCards.delete(c.id); if (d.open && d.childNodes.length === 1) d.append(...body()) }
  return d
}

const question = a => el('div', 'ask', el('p', '', a.ask), el('p', 'soft', `${a.title}, in ${a.book}`), field(`sweep${a.id}${a.n}`, 'Your answer', 'Answer', text => sweep('answer', a, a.n, { text }), true),
  el('div', 'row', button('Drop This Item', 'quiet small', () => sweep('drop', a, a.n)), button('Keep Open', 'quiet small', () => sweep('keep', a, a.n))))

// Agent đang làm dở mà dừng lại hỏi: trả lời xong nó làm tiếp.
const halted = i => { const t = i.tasks.at(-1); return el('div', 'ask', ...i.asks.map(q => el('p', '', q)), el('p', 'soft', `${i.title}${t && !t.merged && t.questions?.length ? `. ${AGENTS[t.agent]} continues when you answer` : ''}`), field('answer' + i.ref, 'Your answer', 'Answer', text => post('answer', { ref: i.ref, text }), true), el('div', 'row', button('Show the Item', 'quiet small', () => jump(i.ref)))) }

const target = g => el('div', 'idea', el('b', '', g.title), g.must.length ? el('ul', '', ...g.must.map((m, n) => el('li', '', m, g.checks[n] ? el('div', '', el('code', '', g.checks[n])) : ''))) : '',
  el('div', 'soft', g.items.length > 1 || g.items[0].title !== g.title ? `Covers: ${g.items.map(i => i.title).join('; ')}` : g.file), el('div', 'row', button('Give to Agent', '', () => post('goalgive', { id: g.id, n: g.n }))))

function reading(s) {
  const left = s.left.reduce((a, x) => a + x.n, 0), read = s.open - left, r = s.running, bar = el('div', 'bar'), seg = (cls, n) => { const i = el('i', cls); i.style.flexGrow = n; return i }
  if (!s.open) return ''
  bar.setAttribute('aria-hidden', 'true'); if (read) bar.append(seg('ok', read)); if (left) bar.append(seg('todo', left))
  return el('section', 'reading', el('div', 'row', el('h2', '', left ? `${read} of ${plural(s.open, 'open item')} read against today's code` : `All ${plural(s.open, 'open item')} read against today's code`), el('span', 'gap'),
    r ? button('Stop', '', () => post('sweep', { op: 'stop', id: r.id })) : left ? button(s.left.length > 5 ? 'Read the Next 5 Plans' : `Read the Last ${plural(s.left.length, 'Plan')}`, read ? '' : 'main', () => post('sweep', { op: 'start' })) : '', !r && s.left.length > 5 ? button(`Read All ${s.left.length}`, '', () => post('sweep', { op: 'start', all: s.left.length, rounds: s.left.reduce((a, x) => a + Math.ceil(x.n / 40), 0) })) : ''), bar,
    el('p', 'soft', r ? `${AGENTS[r.agent]} is ${r.second ? 'trying to refute what was found in' : 'reading'} ${r.file}, started ${ago(r.since)}.${r.more ? ` ${r.more} more after it.` : ''} You can leave this page.`
      : s.failed ? `It stopped at ${s.failed.file}: ${s.failed.error}` : left ? 'An AI looks up every open item in the code, then the other one tries to refute what it found. They only read; each plan takes about two turns.' : 'When the code an answer rests on changes, that item is read again.'))
}

// Điều app đang làm mà AI thấy lạ, hoặc mã đã đổi mà không ai nói là cố ý: chủ chọn mã đúng hay spec đúng.
function intent(q) {
  const places = q.at.map(x => path(`${x.file}${x.line ? ':' + x.line : ''}`, x.file, x.line || undefined)), yes = button(q.now ? 'The Code Is Right' : 'Intended', '', () => post('built', { op: 'fine', ref: q.ref }))
  return el('div', 'ask', q.now ? el('div', 'pair', el('span', 'soft', q.intended ? 'You confirmed' : 'The spec says'), el('span', '', q.text), el('span', 'soft', 'The code now'), el('span', '', q.now)) : el('p', '', el('b', '', q.text)), el('p', '', q.ask), el('p', 'soft', q.area), places.length ? el('div', 'places', ...places) : '',
    q.now ? el('div', 'row', yes, button('The Spec Is Right', '', () => post('built', { op: 'wrong', ref: q.ref }))) : el('div', 'row', yes, field('built' + q.ref, 'Not intended: what should it do?', 'It Is a Mistake', text => post('built', { op: 'wrong', ref: q.ref, text }))))
}

function small(rows) {
  const d = el('details', 'card minor', el('summary', '', el('div', '', el('h3', '', `${plural(rows.length, 'small oddity', 'small oddities')} in the code`), el('div', 'soft', 'No money, privacy or lost data in them. They can wait.'))), ...some('minor', rows, 10, intent))
  d.open = openCards.has('minor'); d.ontoggle = () => { d.open ? openCards.add('minor') : openCards.delete('minor') }; return d
}

function drawNow() {
  const s = P.plan.sweep, meant = P.plan.built.asks.filter(q => !q.small), minor = P.plan.built.asks.filter(q => q.small), all_ = all(), asked = all_.filter(i => i.state === 'asked'), decide = all_.filter(i => YOU.includes(i.state) && i.state !== 'asked'), cards = s.cards, at = document.scrollingElement.scrollTop, on = document.activeElement?.dataset?.key, pos = document.activeElement?.selectionStart
  const close = cards.reduce((n, c) => n + c.agreed.length, 0), judge = cards.reduce((n, c) => n + c.split.length + c.unsure.length, 0), asks = asked.length + s.asks.length
  const wait = [close ? `${plural(close, 'item')} to close` : '', judge ? `${judge} unclear` : '', asks ? plural(asks, 'question') : '', decide.length ? `${plural(decide.length, 'result')} to judge` : '', meant.length ? `${plural(meant.length, 'behaviour')} to confirm` : ''].filter(Boolean)
  const part = (title, say, ...kids) => el('section', 'gate', el('h2', '', title), say ? el('p', 'soft', say) : '', ...kids)
  main.replaceChildren(tabs(), el('header', '', el('div', '', el('p', 'soft', `${P.name} on ${P.host}`), el('h1', '', wait.length ? and(wait).replace(/^./, c => c.toUpperCase()) : s.left.length ? 'Nothing needs you yet' : 'Nothing needs you')), el('div', 'row', button('Refresh', '', () => post('refresh')))),
    ...[reading(s),
      decide.length ? part('Judge finished work', '', ...some('decide', decide, 8, row)) : '',
      asks ? part('Answer', 'Your answer goes into the plan as a decision, so no one has to ask again.', ...asked.map(halted), ...some('asks', s.asks, 5, question)) : '',
      meant.length ? part('Intended, or a mistake?', 'Read from the code. “Intended” makes it part of the spec. A mistake goes into the plan, and the spec says what is right.', ...some('meant', meant, 5, intent)) : '',
      minor.length ? small(minor) : '',
      cards.length ? part('Close what is over', 'Closing ticks or crosses out the items in the plan file, with the reason. Nothing is deleted or committed.', ...some('cards', cards, 10, card)) : '',
      s.goals.length ? part('Ready for an agent', 'What is still wanted and clear enough to start. It works on its own branch and comes back to you with evidence.', ...some('goals', s.goals, 5, target)) : ''].filter(x => x !== ''))
  document.scrollingElement.scrollTop = at
  if (on) { const t = [...document.querySelectorAll('[data-key]')].find(n => n.dataset.key === on); if (t) { t.focus(); if (pos != null) t.setSelectionRange(pos, pos) } }
}
