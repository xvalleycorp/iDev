// Hai tab Spec và Delivery của trang Plan, và dải luồng ở đầu mọi tab. Chạy sau plan.js và dùng el, button, post, jump… của nó; chữ cũng chỉ vào DOM bằng textContent.
const TABS = { now: tr('For You'), plan: tr('All Items'), specs: tr('Spec'), delivery: tr('Delivery') }
const seenViews = {} // dữ liệu lần đọc trước, để đổi tab không phải chờ
let view = TABS[kept.view] && kept.view !== 'plan' ? kept.view : 'now' // danh sách đầy đủ chỉ hiện khi chủ tìm tới nó

function tabs() {
  const n = el('div', 'tabs', ...Object.entries(TABS).map(([k, w]) => { const b = button(w, '', () => go(k)); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(k === view)); return b }))
  n.setAttribute('role', 'tablist'); return el('div', 'top', n, flow())
}
function go(to) { view = to; kept.view = to; keep(); post('view', { view: to }); draw(); document.scrollingElement.scrollTop = 0 }
const day = s => new Date(s + 'T12:00').toLocaleDateString(L10N.locale('en-GB'), { day: 'numeric', month: 'short' })
const itemLink = i => button(i.title, 'link', () => { go('plan'); jump(i.ref) })

// ------------------------------------------------------------------ Spec
const PART = { covered: ['covered', tr('Has an item')], wide: ['wide', tr('Whole spec only')], none: ['gap', tr('No item')], out: ['out', tr('Left out')] }

function part(f, s) {
  const [dot, word] = s.changed.length ? ['moved', tr('Changed after its check')] : PART[s.got], ref = `${f.file}#${s.key}`
  return el('div', 'part', el('i', `dot ${dot}`), el('div', 'body', el('div', '', button(s.title, 'link name', () => post('file', { path: f.file, line: s.line }))),
    ...(s.got === 'none' || s.got === 'wide' || s.changed.length ? [el('div', 'soft', s.text)] : []),
    ...(s.got === 'none' ? [] : s.items.map(i => el('div', '', itemLink(i), el('span', 'tag', s.changed.includes(i.ref) ? tr('checked against the old wording') : WORD[i.state] || i.state)))),
    ...(s.got === 'none' || s.got === 'wide' ? [el('div', 'row', button(tr('Add Item…'), 'small', () => post('from', { ref, into: f.into, title: s.title })), button(tr('Leave Out'), 'small', () => post('leave', { ref })))] : [])), el('span', 'state', word))
}

function idea(f, r) {
  return el('div', 'idea', el('b', '', r.title),
    r.real ? '' : el('div', 'warn', tr('The words it quotes are not in the spec. Check before you add it.')), r.like ? el('div', 'warn', tr('The plan may already have this: {0}', r.like)) : '',
    r.quote ? el('blockquote', '', r.quote) : '', r.must.length ? el('ul', '', ...r.must.map((m, n) => el('li', '', m, r.checks[n] ? el('div', '', el('code', '', r.checks[n])) : ''))) : '',
    r.loose?.length ? el('div', 'soft', tr('Its check {0} is not specific to this, so it is left out. Add one once there is a test for it.', r.loose.join(', '))) : '',
    ...r.asks.map(q => el('div', '', el('b', '', tr('Asks you: ')), q)), el('div', 'row', button(tr('Add to Plan'), r.real && !r.like ? 'main' : '', () => post('take', { id: f.draft.id, n: String(r.n) })), button(tr('Dismiss'), '', () => post('skip', { id: f.draft.id, n: String(r.n) }))))
}

function ideas(f) {
  const d = f.draft; if (!d) return ''
  if (d.state === 'running') return el('p', 'soft', tr('{0} is reading this spec, started {1}.', AGENTS[d.agent], ago(d.when)))
  if (d.state !== 'done') return el('p', 'soft', tr('The last proposal did not finish: {0}', d.error))
  const safe = d.rows.filter(r => r.real && !r.like)
  return el('section', 'you', el('h2', '', d.rows.length ? tr('{0} proposes {1}', AGENTS[d.agent], plural(d.rows.length, 'item')) : tr('{0} read this spec', AGENTS[d.agent])), el('p', 'soft', L10N.first(tr('{0}{1}. Nothing is in the plan until you add it.', ago(d.when), d.old ? tr(', and the spec has changed since') : ''))),
    ...d.rows.map(r => idea(f, r)), ...(d.gaps.length ? [el('p', '', tr('What the spec leaves unclear:')), el('ul', '', ...d.gaps.map(g => el('li', '', g)))] : []),
    el('div', 'row', safe.length > 1 ? button(tr('Add All {0} That Quote the Spec', safe.length), '', () => post('take', { id: d.id, n: safe.map(r => r.n).join() })) : '', d.rows.length ? button(tr('Dismiss All'), 'quiet', () => post('skip', { id: d.id, n: d.rows.map(r => r.n).join() })) : ''))
}

// ---- spec dựng từ mã: từng vùng của app, mỗi vùng là một tệp trong docs/specs/built/
const STEPS = { map: a => tr('{0} is dividing the app into areas', a), read: (a, r) => tr('{0} is reading {1}', a, r.area), refute: (a, r) => tr('{0} is trying to refute what was written about {1}', a, r.area), mend: (a, r) => tr('{0} is correcting {1}', a, r.area) }
const builtDo = (op, more) => post('built', { op, ...more })

function area(a, r) {
  const free = !r, [dot, word] = r?.area === a.title ? ['work', r.step === 'refute' ? tr('Being checked') : tr('Being read')] : !a.file ? ['gap', tr('Not written yet')] : a.asks ? ['moved', plural(a.asks, 'question')] : a.todo ? ['wide', tr('Code changed')] : ['covered', tr('Up to date')]
  const say = [a.file ? `${plural(a.n, 'line')}${a.fine ? tr(', {0} confirmed by you', a.fine) : ''}${a.wrong ? tr(', {0} where the code is wrong', a.wrong) : ''}` : plural(a.files, 'code file'), a.file && a.old ? tr('{0} to read again', a.old) : ''].filter(Boolean).join('. ')
  const left = a.left?.length ? el('details', '', el('summary', 'soft', tr('{0} left out, the AIs do not agree', plural(a.left.length, 'line'))), el('ul', '', ...a.left.map(x => el('li', '', x.text, el('div', 'soft', x.says), el('div', 'places', ...x.at.map(p => path(`${p.file}${p.line ? ':' + p.line : ''}`, p.file, p.line || undefined))))))) : ''
  return el('div', 'part', el('i', `dot ${dot}`), el('div', 'body', el('div', '', a.file ? button(a.title, 'link name', () => post('file', { path: a.file })) : el('span', 'name', a.title)), a.what ? el('div', 'soft', a.what) : '', el('div', 'soft', say), left,
    a.file && covering(a) ? el('div', 'soft', tr('Tests: '), itemLink(covering(a))) : '',
    a.todo && free || a.file && !covering(a) ? el('div', 'row', a.todo && free ? button(a.file ? tr('Update') : tr('Write It'), 'small', () => builtDo('read', { area: a.slug })) : '', a.file && !covering(a) ? button(tr('Plan Tests'), 'small', () => builtDo('cover', { areas: [{ slug: a.slug, title: a.title, file: a.file }] })) : '') : ''), el('span', 'state', word))
}

// Còn chừng bao lâu, theo tốc độ của chính dự án này; chưa có số thì lấy mức thường gặp
const PACE = 10
const live = f => { const n = el('span', '', f()); n.live = f; n.dataset.live = ''; return n }
setInterval(() => { for (const n of document.querySelectorAll('[data-live]')) n.textContent = n.live() }, 20000)
const remains = b => { const r = b.running, m = ((r.more || 0) + 1) * (b.pace || PACE) - (Date.now() / 1000 - r.since) / 60; return r.step === 'map' ? '' : m < 3 ? tr('Almost done.') : tr('About {0} to go.', m < 55 ? tr('{0} minutes', Math.ceil(m / 5) * 5) : trn(Math.round(m / 30) / 2, '{0} hour|{0} hours')) }
const doing = b => { const r = b.running; return tr('{0}, started {1}.{2} {3}', STEPS[r.step](AGENTS[r.agent], r), ago(r.since), r.more ? tr(' {0} after it.', plural(r.more, 'area')) : '', remains(b)) }

// Dải luồng: năm bước từ mã tới việc xong, bước nào chờ chủ, bước nào AI đang làm. Dưới nó là hai câu: chủ nên làm gì, và đang chờ gì.
function flow() {
  const { built: b, sweep: s, challenge: ch } = P.plan, items = all(), r = b.running, done = b.areas.filter(a => a.file).length, n = b.areas.length
  const asked = items.filter(i => i.state === 'asked').length + s.asks.length + b.asks.filter(q => !q.small).length, judge = items.filter(i => YOU.includes(i.state) && i.state !== 'asked').length, close = s.cards.reduce((k, c) => k + c.agreed.length + c.split.length + c.unsure.length, 0)
  const work = items.filter(i => i.state === 'working'), open = items.filter(i => ['todo', 'doing', 'open', 'stale', 'claimed'].includes(i.state)).length, held = items.filter(i => i.state === 'holds').length
  const drafts = (seenViews.specs?.files || []).filter(f => f.draft?.state === 'running')
  const stage = (cls, name, say, f) => { const li = el('li', cls && `at-${cls}`, button('', '', f)); li.firstChild.append(el('b', '', name), el('span', 'soft', say)); return li }
  const list = names => { go('plan'); only = names; draw() }
  const stages = el('ol', 'stages',
    stage(r ? 'work' : n && done === n ? 'ok' : '', tr('1. Describe'), r ? r.step === 'map' ? tr('AI is finding the areas') : tr('AI is writing, {0} of {1} areas', done, n) : n ? tr('{0} of {1} areas written', done, n) : tr('Not started, optional'), () => go('specs')),
    stage(asked ? 'you' : done || items.length ? 'ok' : '', tr('2. Decide'), asked ? tr('{0} for you', plural(asked, 'question')) : tr('No questions'), () => go('now')),
    stage(close ? 'you' : items.length ? 'ok' : '', tr('3. Plan'), close ? tr('{0} to close', plural(close, 'item')) : items.length ? tr('{0} open of {1}', open, plural(items.length, 'item')) : tr('Empty'), () => close ? go('now') : list(null)),
    stage(work.length ? 'work' : '', tr('4. Agents work'), work.length ? tr('{0} in progress', plural(work.length, 'item')) : tr('Nothing given yet'), () => work.length ? list({ name: tr('Working'), states: ['working', 'doing'] }) : list(null)),
    stage(judge ? 'you' : held ? 'ok' : '', tr('5. Judge'), judge ? tr('{0} for you', plural(judge, 'result')) : held ? tr('{0} proven today', held) : tr('No results yet'), () => judge ? go('now') : go('delivery')))
  stages.setAttribute('aria-label', tr('From code to finished work'))

  const here = view === 'now' ? tr(' It is on this page.') : '', to = (text, where) => view === where ? '' : button(text, 'main small', () => go(where))
  const bare = b.areas.some(a => a.file && !covering(a))
  const [mine, act] = asked ? [tr('Answer {0}. Nothing is decided for you.{1}', plural(asked, 'question'), here), to(tr('Answer'), 'now')]
    : judge ? [tr('Look at {0} and accept it or send it back.{1}', plural(judge, 'finished result'), here), to(tr('Judge'), 'now')]
      : close ? [tr('Confirm {0} that may be over.{1}', plural(close, 'item'), here), to(tr('Confirm'), 'now')]
        : open && !work.length ? [tr('Pick an item and give it to an agent.'), to(tr('Pick an Item'), 'plan')]
          : r ? [tr('Nothing right now. You can leave this page or work on something else.'), '']
            : !items.length && (done || b.failed) ? [bare ? tr('Choose what comes next: tests that protect the spec, or something to change.') : tr('Write down what should change.'), to(tr('Choose'), 'now')]
              : !items.length ? [tr('Choose how to start.'), to(tr('Choose'), 'now')] : [tr('Nothing right now.'), '']
  const run = [r && (() => tr('{0} Its questions appear in step 2 as soon as an area is ready.', doing(b))), s.running && (() => tr('{0}, started {1}. Then step 3 asks you what can be closed.', s.running.second ? tr('{0} is checking the answers about {1}', AGENTS[s.running.agent], s.running.file) : tr('{0} is reading {1}', AGENTS[s.running.agent], s.running.file), ago(s.running.since))),
    ch?.state === 'running' && (() => tr('{0} is trying to refute what is ticked, started {1}. Then step 5 shows what did not hold.', AGENTS[ch.agent], ago(ch.when))), ...drafts.map(f => () => tr('{0} is reading {1} to propose items.', AGENTS[f.draft.agent], f.file)),
    ...work.slice(0, 3).map(i => () => tr('{0} works on “{1}”. Then step 5 shows you the result.', AGENTS[i.tasks.at(-1)?.agent] || tr('An agent'), i.title))].filter(Boolean)
  const stop = r ? button(tr('Stop'), 'small', () => builtDo('stop', { id: r.id })) : s.running ? button(tr('Stop'), 'small', () => post('sweep', { op: 'stop', id: s.running.id })) : ''
  const row = (name, what, act) => [el('dt', '', name), el('dd', '', ...[what].flat()), el('dd', '', act)]
  return el('section', 'flow', stages, el('dl', 'turns', ...row(tr('You'), mine, act), ...row(tr('Waiting for'), run.length ? run.map(f => el('div', '', live(f))) : tr('Nothing is running.'), stop)))
}

const stopped = b => b.failed && !b.running ? el('section', 'reading', el('div', 'row', el('h2', '', tr('Reading the code stopped')), el('span', 'gap'), button(tr('Continue…'), 'main', () => builtDo('read', { first: !b.areas.length }))), el('p', '', `${b.failed.area ? tr('At {0}: ', b.failed.area) : ''}${b.failed.error}`), el('p', 'soft', tr('What was finished before is kept.'))) : ''

// Có spec rồi thì làm gì: bốn việc theo thứ tự, mỗi việc nói đã xong chưa và có nút để làm
const covering = a => all().find(i => i.mark !== 'cut' && i.from.some(f => f.startsWith(a.file)))
function nextUp(b) {
  const done = b.areas.filter(a => a.file); if (!done.length) return ''
  const asks = b.asks.filter(q => !q.small).length, bare = done.filter(a => !covering(a)), items = P.plan.numbers.total
  const step = (ok, title, say, act) => el('li', ok ? 'at-ok' : '', el('div', '', el('b', '', title), el('div', 'soft', say)), act || '')
  return el('section', 'gate', el('h2', '', view === 'specs' ? tr('What to do with it') : asks ? tr('After that') : tr('What comes next')), el('ol', 'steps',
    view === 'now' ? '' : step(!asks, tr('Say what is intended'), asks ? tr('{0} looked odd. “Intended” makes it part of the spec, a mistake becomes a plan item.', plural(asks, 'behaviour')) : tr('No open questions.'), asks && view !== 'now' ? button(tr('Answer {0}', plural(asks, 'Question')), 'main', () => go('now')) : ''),
    step(false, tr('Read it and commit it'), tr('{0} in docs/specs/built/. Agents only see what is committed, so they follow it from then on.', plural(done.length, 'file')), view !== 'specs' ? button(tr('Read It'), '', () => go('specs')) : ''),
    step(!bare.length, tr('Protect what is right with tests'), bare.length ? trn(done.length - bare.length, '{0} of {1} has a plan item for it. Then a change that breaks the spec is noticed.|{0} of {1} have a plan item for it. Then a change that breaks the spec is noticed.', plural(done.length, 'area')) : tr('Every area has a plan item for its tests.'), bare.length ? button(tr('Plan Tests…'), '', () => builtDo('cover', { areas: bare.map(a => ({ slug: a.slug, title: a.title, file: a.file })) })) : ''),
    step(false, tr('Write down what should change'), items ? tr('{0} in the plan. Give one to an agent: it works on its own copy and comes back with evidence.', plural(items, 'item')) : tr('The spec says what is. The plan says what should be: a new feature, a fix, something to improve.'), items ? button(tr('Open the Plan'), '', () => go('plan')) : field('first', tr('What should be different?'), tr('Add to Plan'), text => post('add', { ref: 'docs/plans/plan.md', text })))))
}

function built(b) {
  const r = b.running, done = b.areas.filter(a => a.file), todo = b.areas.filter(a => a.todo), lines = done.reduce((n, a) => n + a.n, 0), old = done.filter(a => a.todo).length, key = 'built areas'
  const sync = el('input'); sync.type = 'checkbox'; sync.checked = b.auto; sync.onchange = () => builtDo('auto', { on: sync.checked })
  const title = !b.areas.length ? tr('No spec was written from the code yet') : !done.length ? tr('{0} found, none written yet', plural(b.areas.length, 'area')) : tr('{0} of {1} written, {2}', done.length, plural(b.areas.length, 'area'), old ? tr('{0} behind the code', old) : tr('none behind the code'))
  const acts = r ? [] : [!b.areas.length ? button(tr('Write Specs from Code…'), 'main', () => builtDo('read', { first: true })) : todo.length > 3 ? button(tr('Write the Next 3…'), done.length ? '' : 'main', () => builtDo('read')) : '', todo.length && todo.length <= 3 ? button(tr('Write the Last {0}…', plural(todo.length, 'Area')), '', () => builtDo('read')) : '', todo.length > 3 ? button(tr('All {0}…', todo.length), '', () => builtDo('read', { all: todo.length })) : '', b.areas.length && b.loose ? button(tr('Find More Areas'), 'quiet', () => builtDo('map')) : '']
  const say = r ? '' : b.failed ? tr('It stopped{0}: {1}', b.failed.area ? tr(' at {0}', b.failed.area) : '', b.failed.error)
    : !b.areas.length ? tr('One AI reads the code and writes down what the app does, area by area. The other one tries to refute it, and only what both agree on is kept. When the code changes, only the lines it touches are read again.')
      : [lines ? tr('{0}, each with its place in the code.', plural(lines, 'line')) : '', b.loose ? trn(b.loose, '{0} code file belongs to no area.|{0} code files belong to no area.') : ''].filter(Boolean).join(' ')
  const bar = b.areas.length ? (() => {
    const up = done.length - old, notDone = b.areas.length - done.length, wrap = el('div', 'bar')
    const seg = (cls, n) => { if (!n) return ''; const i = el('i', cls); i.style.flexGrow = n; return i }
    wrap.append(seg('ok', up), seg('you', old), seg('todo', notDone))
    wrap.setAttribute('aria-hidden', 'true')
    return wrap
  })() : ''
  return el('section', 'gate', el('div', 'row', el('h2', '', tr('What the app does today')), el('span', 'gap'), ...acts), el('p', '', title), bar, say ? el('p', 'soft', say) : '',
    done.length ? el('label', 'sync', sync, el('span', '', tr('Keep up with the code by itself')), el('span', 'soft', tr('Ten minutes after a commit, at most 6 areas a day'))) : '', b.areas.length ? el('div', '', ...some(key, [...done, ...b.areas.filter(a => !a.file)], 12, a => area(a, r))) : '')
}

function drawSpecs(v) {
  const used = v.files.filter(f => f.used || f.draft), rest = v.files.filter(f => !used.includes(f)), parts = used.filter(f => f.used).flatMap(f => f.sections).filter(s => s.got !== 'out')
  const none = parts.filter(s => s.got === 'none').length, wide = parts.filter(s => s.got === 'wide').length, own = parts.length - none - wide, moved = parts.filter(s => s.changed.length).length
  const lead = [none ? trn(none, '{0} part has no item.|{0} parts have no item.') : '', wide ? trn(wide, '{0} part is only covered by an item for the whole spec, so nothing says it was read.|{0} parts are only covered by an item for the whole spec, so nothing says they were read.') : '', parts.length && own === parts.length ? tr('Nothing in them is left without an item.') : '', moved ? trn(moved, '{0} part changed after the work on it was checked.|{0} parts changed after the work on them was checked.') : ''].filter(Boolean).join(' ')
  const propose = (f, cls) => button(tr('Propose Items…'), cls, () => post('draft', { file: f.file }))
  const other = v.others.length ? button(tr('Use Another File…'), '', () => post('another', { files: v.others })) : ''
  const covSeg = (cls, n) => { if (!n) return ''; const i = el('i', cls); i.style.flexGrow = n; return i }
  const specSummary = parts.length ? el('section', 'vis-box',
    el('div', 'kpis',
      el('div', 'kpi ok', el('b', '', `${Math.round(own / parts.length * 100)}%`), el('span', '', tr('{0}/{1} own item', own, parts.length))),
      el('div', 'kpi', el('b', '', String(wide)), el('span', '', tr('Whole-spec only'))),
      el('div', `kpi ${none ? 'warn' : 'ok'}`, el('b', '', String(none)), el('span', '', tr('No item (gaps)'))),
      el('div', `kpi ${moved ? 'warn' : ''}`, el('b', '', String(moved)), el('span', '', tr('Changed after check')))),
    el('div', 'bar', covSeg('ok', Math.max(0, own - moved)), covSeg('you', moved), covSeg('work', wide), covSeg('gap', none))) : ''
  return [
    built(P.plan.built), nextUp(P.plan.built),
    !v.files.length && P.plan.built.areas.length ? el('section', 'gate', el('h2', '', tr('Specs you wrote yourself')), el('p', 'soft', tr('None in docs/specs/ yet. What is written above describes the app as it is, so it needs no plan. A document about what should be built can become plan items here.')), el('div', 'row', other)) : el('header', '', el('div', '', el('p', 'soft', tr('From the spec to the plan')), el('h1', '', parts.length ? L10N.first(trn(own, '{0} of {1} of the specs has its own item|{0} of {1} of the specs have their own item', plural(parts.length, 'part'))) : tr('No plan item points to a spec yet')),
      el('p', 'lead', lead || tr('An AI can read a spec and propose items. Each one quotes the words it rests on, and you choose which go into the plan.'))), el('div', 'row', other)),
    specSummary,
    ...used.map(f => {
      const d = el('details', 'book'), fill = el('div', '', ideas(f), ...f.sections.map(s => part(f, s)))
      d.append(el('summary', '', el('h2', '', f.title), el('span', 'soft', f.file)), el('div', 'row', propose(f, f.sections.some(s => s.got === 'none') && !f.draft?.rows.length ? 'main' : '')), fill); d.open = kept.closed?.includes(f.file) !== true
      d.ontoggle = () => { kept.closed = (kept.closed || []).filter(x => x !== f.file).concat(d.open ? [] : [f.file]); keep() }
      return d
    }),
    rest.length ? el('section', '', el('h2', '', tr('Specs no plan uses')), ...rest.slice(0, 40).map(f => el('div', 'part', el('i', 'dot out'), el('div', 'body', button(f.title, 'link', () => post('file', { path: f.file })), el('span', 'soft', `${f.file}, ${plural(f.sections.length, 'part')}`)), propose(f, 'small')))) : '',
    !v.files.length && !P.plan.built.areas.length ? el('p', 'soft', tr('iDev looks in docs/specs/ and at the files named on the “from:” line of plan items. Any other Markdown file can be used too.')) : '']
}

// ------------------------------------------------------------------ Delivery
const LINES = [['total', tr('In scope'), '--s-total'], ['done', tr('Ticked'), '--s-done'], ['checked', tr('Passed a check at least once'), '--s-checked']]
const svg = (tag, at, ...kids) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(at)) n.setAttribute(k, v); n.append(...kids); return n }

function chart(line) {
  const W = Math.max(320, Math.min(984, main.clientWidth - 56)), H = 240, L = 40, R = 44, T = 12, B = 26, top = Math.max(1, ...line.map(d => d.total)), raw = top / 4, mag = 10 ** Math.floor(Math.log10(raw)), step = Math.max(1, [1, 2, 5, 10].map(k => k * mag).find(k => k >= raw)), max = Math.ceil(top / step) * step
  const x = n => L + (line.length < 2 ? 0 : n / (line.length - 1) * (W - L - R)), y = v => T + (1 - v / max) * (H - T - B)
  const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': tr('Items over time. {0}. The table below has every day.', LINES.map(([k, w]) => `${w}: ${line.at(-1)[k]}`).join(', ')) })
  for (let v = 0; v <= max; v += step) s.append(svg('line', { class: 'grid', x1: L, x2: W - R, y1: y(v), y2: y(v) }), svg('text', { x: L - 8, y: y(v) + 4, 'text-anchor': 'end' }, String(v)))
  const ticks = Math.min(line.length - 1, W < 560 ? 3 : 6); for (const n of new Set(Array.from({ length: ticks + 1 }, (_, k) => Math.round(k / ticks * (line.length - 1))))) s.append(svg('text', { x: x(n), y: H - 8, 'text-anchor': !n ? 'start' : n === line.length - 1 ? 'end' : 'middle' }, day(line[n].day)))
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
  const table = el('details', '', el('summary', 'soft', tr('Show as a table')), el('table', 'days', el('thead', '', el('tr', '', el('th', '', tr('Day')), ...LINES.map(([, w]) => el('th', '', w)))), el('tbody', '', ...rows.map(d => el('tr', '', el('td', '', day(d.day)), ...LINES.map(([k]) => el('td', '', String(d[k]))))))))
  return el('section', '', el('h2', '', tr('Items over time')), legend, box, table)
}

function drawDelivery(v) {
  const f = v.forecast, n = v.numbers, report = kind => post('report', { kind, files: P.plan.books.map(b => b.file) })
  if (!v.total) return [el('div', 'empty', el('h1', '', tr('Nothing to deliver yet')), el('p', '', tr('Progress is counted in plan items, and there are none so far.')), button(tr('See What to Do First'), 'main', () => go('now')))]
  const [big, small] = { done: [tr('Every item is ticked'), ''], far: [tr('More than a year at this pace'), tr('{0} finished in the last {1} days, {2} left.', plural(f.finished, 'item'), f.days, f.left)],
    thin: [tr('Too early to say when it is done'), tr('{0} finished in the last {1}. A date needs at least 5 in a week or more of history.', plural(f.finished, 'item'), plural(f.days, 'day'))] }[f.why] || [tr('Likely done around {0}, {1} if it goes slowly', day(f.likely), day(f.late)), tr('{0} left, {1} finished in the last {2} days. This assumes nothing is added.', f.left, f.finished, f.days)]
  const facts = [trn(v.holds, "{0} of {1} ticked item has a check that passes on today's code.|{0} of {1} ticked items have a check that passes on today's code.", v.done), v.added ? tr('{0} added to the scope in the last 4 weeks.', plural(v.added, 'item')) : '', n.ran ? tr('{0} of {1} passed their check the first time.', n.first, n.ran) : '',
    n.merged ? tr('Agents take {0}, then work waits {1} for you (median of {2} merged).', hours(n.agent_h), hours(n.wait_h), n.merged) : '', v.forced ? tr('{0} of {1} merged against a warning.', v.forced, v.merged) : '',
    v.drills.total ? tr('Of {0}, checks caught {1} and reviewers {2}.', plural(v.drills.total, 'planted flaw'), v.drills.check, v.drills.review) : tr('No planted flaws yet, so nobody knows how much the checks and reviews miss. In a terminal: idev drill PROJECT TASK')].filter(Boolean)
  const stuck = el('section', 'you', el('h2', '', v.stuck.length ? tr('{0} waiting for you', plural(v.stuck.length, 'item')) : tr('Nothing is waiting for you')),
    el('ul', 'waits', ...v.stuck.slice(0, 10).map(s => el('li', '', itemLink(s), el('span', 'tag', WORD[s.state] || s.state), el('div', 'soft', [heard(s.say), s.blocks ? tr('Holds up {0}', plural(s.blocks, 'other item')) : '', s.since ? tr('Last change {0}', ago(s.since)) : ''].filter(Boolean).join('. ').replace('?.', '?'))))))
  const donePct = Math.round(v.done / v.total * 100)
  const holdPct = v.done ? Math.round(v.holds / v.done * 100) : 0
  const passPct = n.ran ? Math.round(n.first / n.ran * 100) : null
  const kpis = el('section', 'kpis',
    el('div', `kpi ${donePct >= 80 ? 'ok' : ''}`, el('b', '', `${donePct}%`), el('span', '', tr('{0}/{1} ticked', v.done, v.total))),
    el('div', `kpi ${v.done && holdPct >= 70 ? 'ok' : v.done ? 'warn' : ''}`, el('b', '', v.done ? `${holdPct}%` : '—'), el('span', '', tr('{0}/{1} holds today', v.holds, v.done))),
    ...(passPct != null ? [el('div', `kpi ${passPct >= 75 ? 'ok' : 'warn'}`, el('b', '', `${passPct}%`), el('span', '', tr('{0}/{1} first-try pass', n.first, n.ran)))] : []),
    ...(n.merged ? [el('div', 'kpi', el('b', '', hours(n.wait_h) || '—'), el('span', '', tr('wait · agent {0}', hours(n.agent_h))))] : []),
    el('div', `kpi ${v.stuck.length ? 'warn' : 'ok'}`, el('b', '', String(v.stuck.length)), el('span', '', tr('Waiting for you'))))
  return [el('header', '', el('div', '', el('p', 'soft', tr('{0} on {1}', P.name, P.host)), el('h1', '', L10N.first(big)), el('p', 'lead', small)), el('div', 'row', button(tr('Write a Report…'), '', () => report('')), button(tr('Handover…'), 'main', () => report('handover')))),
    kpis,
    v.line.length > 1 ? chart(v.line) : '', stuck, el('section', '', el('h2', '', tr('How far to trust it')), el('ul', '', ...facts.map(x => el('li', '', x))))]
}

function drawView() {
  if (view === 'now') return drawNow()
  const v = seenViews[view]
  main.replaceChildren(tabs(), ...(v ? (view === 'specs' ? drawSpecs(v) : drawDelivery(v)).filter(x => x !== '') : [el('p', 'soft', tr('Reading…'))]))
}
let wide = 0; new ResizeObserver(() => { if (view !== 'delivery' || !P || Math.abs(main.clientWidth - wide) < 8) return; wide = main.clientWidth; drawView() }).observe(main)
window.addEventListener('message', ({ data: m }) => {
  if (m.ev !== 'view') return
  const same = JSON.stringify(m.data) === JSON.stringify(seenViews[m.view]); seenViews[m.view] = m.data
  if (view === m.view && P && !same) { const at = document.scrollingElement.scrollTop; drawView(); document.scrollingElement.scrollTop = at }
})
