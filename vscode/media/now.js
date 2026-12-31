// Tab For You: chỉ những chỗ cần chủ quyết. AI đọc các mục còn mở, AI kia soát lại; chủ duyệt, trả lời, hoặc quyết phần đã làm xong.
// Chạy sau plan.js và deliver.js, dùng el, button, field, row… của chúng; chữ của agent chỉ vào DOM bằng textContent.
const openCards = new Set(), more = new Map()
const GOTTEN = { done: tr('Already in the code'), dropped: tr('No longer needed') }
const sweep = (op, x, n, rest) => post('sweep', { op, id: x.id, n, ...rest })
const and = L10N.list
const some = (key, all, most, f) => { const n = more.get(key) || most; return [...all.slice(0, n).map(f), all.length > n ? button(tr('Show {0} more of {1}', Math.min(most, all.length - n), all.length - n), 'quiet', () => { more.set(key, n + most); draw() }) : ''] }

function finding(c, r, how) {
  const places = r.at.filter(x => x.real).map(x => path(`${x.file}${x.line ? ':' + x.line : ''}`, x.file, x.line || undefined)), s = r.second, by = AGENTS[c.agent], other = c.second && AGENTS[c.second.agent]
  const acts = how === 'agreed' ? [button(tr('Keep Open'), 'quiet small', () => sweep('keep', c, r.n))]
    : how === 'split' ? [button(tr('Close It'), 'small', () => sweep('ok', c, r.n)), button(tr('Keep Open'), 'small', () => sweep('keep', c, r.n))]
      : [button(tr('Done'), 'small', () => sweep('done', c, r.n)), button(tr('Drop'), 'small', () => sweep('drop', c, r.n)), button(tr('Keep Open'), 'small', () => sweep('keep', c, r.n))]
  return el('li', '', el('div', 'what', el('b', '', r.title), el('div', '', how === 'agreed' ? r.why : el('span', '', el('span', 'soft', `${by}: `), r.why)),
    how === 'split' && s ? el('div', '', el('span', 'soft', s.got === 'disagree' ? tr('{0} disagrees: ', other) : tr('{0} could not tell: ', other)), s.why) : '', places.length ? el('div', 'places', ...places) : ''), el('div', 'acts', ...acts))
}

function card(c) {
  const kinds = Object.keys(GOTTEN).map(k => [k, c.agreed.filter(r => r.got === k)]).filter(x => x[1].length), n = c.agreed.length
  const d = el('details', 'card'), alone = c.second?.state === 'failed'
  const say = [kinds.length ? tr('{0}. Both AIs agree.', and(kinds.map(([k, x]) => k === 'done' ? tr('{0} already in the code', x.length) : tr('{0} no longer needed', x.length)))) : '', c.split.length ? alone ? tr('{0} read by one AI only.', c.split.length) : tr('{0} they do not agree on.', c.split.length) : '', c.unsure.length ? tr('{0} unclear.', c.unsure.length) : ''].filter(Boolean).join(' ')
  const s = el('summary', '', el('div', '', el('h3', '', c.title), el('div', '', say), el('div', 'soft', `${c.file}, ${ago(c.when)}`)), n ? button(tr('Close {0}', plural(n, 'Item')), 'main', () => sweep('ok', c, c.agreed.map(r => r.n).join())) : '')
  const list = (title, rows, how) => rows.length ? [el('h4', '', title), el('ul', 'found', ...some(c.id + title, rows, 20, r => finding(c, r, how)))] : []
  const body = () => [...kinds.flatMap(([k, x]) => list(GOTTEN[k], x, 'agreed')), ...list(alone ? tr('Only {0} read these', AGENTS[c.agent]) : tr('They do not agree'), c.split, 'split'), ...list(tr('Could not tell'), c.unsure, 'unsure')]
  d.append(s); d.open = openCards.has(c.id); if (d.open) d.append(...body())
  d.ontoggle = () => { if (d.open === openCards.has(c.id)) return; d.open ? openCards.add(c.id) : openCards.delete(c.id); if (d.open && d.childNodes.length === 1) d.append(...body()) }
  return d
}

const question = a => el('div', 'ask', el('p', '', a.ask), el('p', 'soft', tr('{0}, in {1}', a.title, a.book)), field(`sweep${a.id}${a.n}`, tr('Your answer'), tr('Answer'), text => sweep('answer', a, a.n, { text }), true),
  el('div', 'row', button(tr('Drop This Item'), 'quiet small', () => sweep('drop', a, a.n)), button(tr('Keep Open'), 'quiet small', () => sweep('keep', a, a.n))))

// Agent đang làm dở mà dừng lại hỏi: trả lời xong nó làm tiếp.
const halted = i => { const t = i.tasks.at(-1); return el('div', 'ask', ...i.asks.map(q => el('p', '', q)), el('p', 'soft', `${i.title}${t && !t.merged && t.questions?.length ? tr('. {0} continues when you answer', AGENTS[t.agent]) : ''}`), field('answer' + i.ref, tr('Your answer'), tr('Answer'), text => post('answer', { ref: i.ref, text }), true), el('div', 'row', button(tr('Show the Item'), 'quiet small', () => jump(i.ref)))) }

const target = g => el('div', 'idea', el('b', '', g.title), g.must.length ? el('ul', '', ...g.must.map((m, n) => el('li', '', m, g.checks[n] ? el('div', '', el('code', '', g.checks[n])) : ''))) : '',
  el('div', 'soft', g.items.length > 1 || g.items[0].title !== g.title ? tr('Covers: {0}', g.items.map(i => i.title).join('; ')) : g.file), el('div', 'row', button(tr('Give to Agent'), '', () => post('goalgive', { id: g.id, n: g.n }))))

function reading(s) {
  const left = s.left.reduce((a, x) => a + x.n, 0), read = s.open - left, r = s.running, bar = el('div', 'bar'), seg = (cls, n) => { const i = el('i', cls); i.style.flexGrow = n; return i }
  if (!s.open) return ''
  bar.setAttribute('aria-hidden', 'true'); if (read) bar.append(seg('ok', read)); if (left) bar.append(seg('todo', left))
  return el('section', 'reading', el('div', 'row', el('h2', '', left ? L10N.first(tr("{0} of {1} read against today's code", read, plural(s.open, 'open item'))) : tr("All {0} read against today's code", plural(s.open, 'open item'))), el('span', 'gap'),
    r ? button(tr('Stop'), '', () => post('sweep', { op: 'stop', id: r.id })) : left ? button(s.left.length > 5 ? tr('Read the Next 5 Plans') : tr('Read the Last {0}', plural(s.left.length, 'Plan')), read ? '' : 'main', () => post('sweep', { op: 'start' })) : '', !r && s.left.length > 5 ? button(tr('Read All {0}', s.left.length), '', () => post('sweep', { op: 'start', all: s.left.length, rounds: s.left.reduce((a, x) => a + Math.ceil(x.n / 40), 0) })) : ''), bar,
    el('p', 'soft', r ? tr('{0}, started {1}.{2} You can leave this page.', r.second ? tr('{0} is trying to refute what was found in {1}', AGENTS[r.agent], r.file) : tr('{0} is reading {1}', AGENTS[r.agent], r.file), ago(r.since), r.more ? tr(' {0} more after it.', r.more) : '')
      : s.failed ? tr('It stopped at {0}: {1}', s.failed.file, s.failed.error) : left ? tr('An AI looks up every open item in the code, then the other one tries to refute what it found. They only read; each plan takes about two turns.') : tr('When the code an answer rests on changes, that item is read again.')))
}

// Điều app đang làm mà AI thấy lạ, hoặc mã đã đổi mà không ai nói là cố ý: chủ chọn mã đúng hay spec đúng.
function intent(q) {
  const places = q.at.map(x => path(`${x.file}${x.line ? ':' + x.line : ''}`, x.file, x.line || undefined)), yes = button(q.now ? tr('The Code Is Right') : tr('Intended'), '', () => post('built', { op: 'fine', ref: q.ref }))
  return el('div', 'ask', q.now ? el('div', 'pair', el('span', 'soft', q.intended ? tr('You confirmed') : tr('The spec says')), el('span', '', q.text), el('span', 'soft', tr('The code now')), el('span', '', q.now)) : el('p', '', el('b', '', q.text)), el('p', '', q.ask), el('p', 'soft', q.area), places.length ? el('div', 'places', ...places) : '',
    q.now ? el('div', 'row', yes, button(tr('The Spec Is Right'), '', () => post('built', { op: 'wrong', ref: q.ref }))) : el('div', 'row', yes, field('built' + q.ref, tr('Not intended: what should it do?'), tr('It Is a Mistake'), text => post('built', { op: 'wrong', ref: q.ref, text }))))
}

function small(rows) {
  const d = el('details', 'card minor', el('summary', '', el('div', '', el('h3', '', tr('{0} in the code', plural(rows.length, 'small oddity', 'small oddities'))), el('div', 'soft', tr('No money, privacy or lost data in them. They can wait.')))), ...some('minor', rows, 10, intent))
  d.open = openCards.has('minor'); d.ontoggle = () => { d.open ? openCards.add('minor') : openCards.delete('minor') }; return d
}

function drawNow() {
  const s = P.plan.sweep, meant = P.plan.built.asks.filter(q => !q.small), minor = P.plan.built.asks.filter(q => q.small), all_ = all(), asked = all_.filter(i => i.state === 'asked'), decide = all_.filter(i => YOU.includes(i.state) && i.state !== 'asked'), cards = s.cards, at = document.scrollingElement.scrollTop, on = document.activeElement?.dataset?.key, pos = document.activeElement?.selectionStart
  const close = cards.reduce((n, c) => n + c.agreed.length, 0), judge = cards.reduce((n, c) => n + c.split.length + c.unsure.length, 0), asks = asked.length + s.asks.length
  const wait = [close ? tr('{0} to close', plural(close, 'item')) : '', judge ? tr('{0} unclear', judge) : '', asks ? plural(asks, 'question') : '', decide.length ? tr('{0} to judge', plural(decide.length, 'result')) : '', meant.length ? tr('{0} to confirm', plural(meant.length, 'behaviour')) : ''].filter(Boolean)
  const part = (title, say, ...kids) => el('section', 'gate', el('h2', '', title), say ? el('p', 'soft', say) : '', ...kids)
  main.replaceChildren(tabs(), el('header', '', el('div', '', el('p', 'soft', tr('{0} on {1}', P.name, P.host)), el('h1', '', wait.length ? L10N.first(and(wait)) : s.left.length || P.plan.built.running ? tr('Nothing needs you yet') : tr('Nothing needs you'))), el('div', 'row', button(tr('Refresh'), '', () => post('refresh')))),
    ...[stopped(P.plan.built), reading(s),
      decide.length ? part(tr('Judge finished work'), '', ...some('decide', decide, 8, row)) : '',
      asks ? part(tr('Answer'), tr('Your answer goes into the plan as a decision, so no one has to ask again.'), ...asked.map(halted), ...some('asks', s.asks, 5, question)) : '',
      meant.length ? part(tr('Intended, or a mistake?'), tr('Read from the code. “Intended” makes it part of the spec. A mistake goes into the plan, and the spec says what is right.'), ...some('meant', meant, 5, intent)) : '',
      minor.length ? small(minor) : '',
      cards.length ? part(tr('Close what is over'), tr('Closing ticks or crosses out the items in the plan file, with the reason. Nothing is deleted or committed.'), ...some('cards', cards, 10, card)) : '',
      s.goals.length ? part(tr('Ready for an agent'), tr('What is still wanted and clear enough to start. It works on its own branch and comes back to you with evidence.'), ...some('goals', s.goals, 5, target)) : '',
      P.plan.numbers.total ? '' : nextUp(P.plan.built)].filter(x => x !== ''))
  document.scrollingElement.scrollTop = at
  if (on) { const t = [...document.querySelectorAll('[data-key]')].find(n => n.dataset.key === on); if (t) { t.focus(); if (pos != null) t.setSelectionRange(pos, pos) } }
}
