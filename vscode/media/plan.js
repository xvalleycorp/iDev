// Trang Plan. Mọi chữ tới từ repo và từ agent nên chỉ đưa vào DOM bằng textContent.
const api = acquireVsCodeApi(), { tr, trn, plural, heard } = L10N
const el = (tag, cls, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; n.append(...kids.filter(k => k != null && k !== '')); return n }
const button = (text, cls, f) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = e => { e.stopPropagation(); f(e) }; return b }
const post = (what, more) => api.postMessage({ do: what, ...more })
const AGENTS = { claude: 'Claude Code', agy: 'Antigravity', idev: 'iDev', you: tr('You') }
const WORD = { asked: tr('Your answer'), decide: tr('Your decision'), stuck: tr('Stuck'), broken: tr('Broken'), disputed: tr('Disputed'), stale: tr('Out of date'), open: tr('Open goals'), merged: tr('Merged'), holds: tr('Holds'), claimed: tr('No evidence'), working: tr('Working'), doing: tr('In progress'), todo: tr('To do'), cut: tr('Dropped') }
const YOU = ['asked', 'decide', 'stuck', 'broken', 'disputed', 'merged']
const GROUPS = [[tr('Needs you'), YOU, 'you'], [tr('Working'), ['working', 'doing'], 'work'], [tr('Holds'), ['holds'], 'ok'], [tr('Out of date'), ['stale'], 'old'], [tr('Open goals'), ['open'], 'gap'], [tr('No evidence'), ['claimed'], 'none'], [tr('To do'), ['todo'], 'todo']]
const GATES = { check: tr('Check'), review: tr('Review'), challenge: tr('Challenge'), owner: tr('You') }
const GOT = { pass: tr('passed'), fail: tr('failed'), unclear: tr('unclear'), none: tr('none yet'), forced: tr('merged against a warning'), hidden: tr('hidden until you say what breaks') }
const OWN = { owner: { pass: tr('You merged it'), forced: tr('You merged it against a warning') }, challenge: { pass: tr('Challenge: could not refute it'), fail: tr('Challenge: refuted'), unclear: tr('Challenge: could not tell') } }
const said = h => OWN[h.name]?.[h.got] || `${GATES[h.name]} ${GOT[h.got]}`
// Thứ đang đỡ một điều phải đúng.
const BEHIND = { check: { pass: tr('its check passes'), fail: tr('its check fails') }, review: { pass: a => tr('only read by {0}', a), fail: a => tr('refuted by {0}', a), hidden: tr('review hidden') }, challenge: { pass: a => tr('only read by {0}', a) } }
// Bằng chứng cũ đi vì mã đổi, hay vì chính câu phát biểu đã được viết lại.
const since = old => !old.length ? '' : old.includes('what must hold') ? tr(', before this was reworded') : tr(', before the code changed')
const behind = g => { const w = BEHIND[g.by]?.[g.got]; return !w ? g.check ? tr('its check has not run') : tr('nothing checks this') : `${w.call ? w(AGENTS[g.who] || g.who) : w}${since(g.old)}` }
const MORE = 150
// Bằng chứng thử tới đâu, mạnh tới yếu.
const REACH = { sure: tr('The code leaves no room for a wrong result'), all: tr('Every case tried, inside a stated limit'), many: tr('Many cases tried, not all'), few: tr('A few examples tried'), none: tr('The check passes without trying this'), unsure: tr('An AI read the tests and could not tell'),
  unweighed: tr('The check passes, nobody has looked how much it tries'), read: tr('No check, an AI read the code'), nothing: tr('Nothing that counts today') }

let P = null, only = null, busyText = '', kept = api.getState() || {}
const openFiles = new Set(kept.files || []), openItems = new Set(kept.items || []), typed = new Map(), shown = new Map()
const keep = () => api.setState({ ...kept, files: [...openFiles], items: [...openItems] })
const ago = t => { const m = Math.max(0, Date.now() / 1000 - t) / 60; return m < 1 ? tr('just now') : m < 60 ? tr('{0} min ago', m | 0) : m < 1440 ? tr('{0} h ago', m / 60 | 0) : tr('{0} d ago', m / 1440 | 0) }
const hours = h => h == null ? '' : h < 1 ? tr('{0} min', Math.max(1, Math.round(h * 60))) : h < 48 ? `${h} h` : tr('{0} days', Math.round(h / 24))
const RUN = { running: tr('running'), done: tr('done'), failed: tr('failed'), stopped: tr('stopped'), lost: tr('lost'), merged: tr('merged') }

const busy = el('div', 'busy'), oops = el('div', 'oops'), main = el('main')
busy.setAttribute('role', 'status'); oops.setAttribute('role', 'alert'); busy.hidden = oops.hidden = true
const away = el('div', 'away'), awaySays = el('span'), awayWhy = el('span', 'soft'), again = button(tr('Reconnect'), 'main', () => { again.disabled = true; post('reconnect') }); away.append(awaySays, awayWhy, again); away.setAttribute('role', 'status'); away.hidden = true
document.body.append(busy, away, oops, main)

const all = () => P.plan.books.flatMap(b => b.items)
const match = i => !only || (only.refs ? only.refs.has(i.ref) : only.states.includes(i.state))

// Bốn khâu của một mục. Đạt mà mã đã đổi thì vạch chỉ còn viền: đã từng đạt, giờ chưa biết.
function track(i) {
  if (!i.gates?.check) return el('span', 'track')
  const say = Object.entries(GATES).map(([k, w]) => `${OWN[k]?.[i.gates[k].got] || `${w}: ${GOT[i.gates[k].got]}`}${since(i.gates[k].old)}`).join('\n')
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

// Ghi chú của iDev thì dịch được; lời của AI thì giữ nguyên, kẻo một câu tình cờ giống mẫu bị đổi.
const noted = h => h.by === 'you' || h.by === 'idev' || h.note === 'same maker as the writer' ? heard(h.note) : h.note
function evidence(h) {
  const when = `${h.name === 'owner' ? '' : `${AGENTS[h.by] || h.by}, `}${ago(h.when)}${h.at ? tr(', on {0}', h.at.slice(0, 7)) : ''}`
  const old = h.old.length ? el('div', 'soft', tr('Since then: {0}{1}', h.old.slice(0, 6).join(', '), h.old.length > 6 ? tr(' and {0} more', h.old.length - 6) : '')) : ''
  return el('li', '', el('i', `dot ${h.got}${h.old.length ? ' old' : ''}`), el('div', '', el('b', '', said(h)), el('span', 'soft', ` ${when}${h.old.length ? tr(', out of date') : ''}`), h.note ? el('div', '', noted(h)) : '', old))
}

// Kết quả sai mà vẫn đạt: AI nêu, chủ quyết từng cái. Ô chữ điền sẵn câu AI đề xuất, sửa được trước khi nhận.
function hole(h) {
  const key = `hole${h.id}.${h.n}`, go = (op, text) => post('hole', { op, id: h.id, n: h.n, text }), words = h.about === 'missing' ? h.text : h.better
  if (h.about !== 'check' && !typed.has(key)) typed.set(key, words)
  return el('div', 'ask', el('p', '', h.why), el('p', 'soft', h.about === 'words' ? tr('This would meet “{0}”.', h.text) : h.about === 'check' ? tr('This would pass the check of “{0}”.', h.text) : tr('No condition rules this out.')),
    h.about === 'check' ? el('p', 'soft', tr('The agent that gets this item is told, and asked for a test that fails here.')) : field(key, h.about === 'missing' ? tr('What must also be true?') : tr('Better words for this condition'), h.about === 'missing' ? tr('Add Condition') : tr('Use These Words'), text => go('take', text), true),
    el('div', 'row', button(tr('Leave As It Is'), 'small', () => go('skip'))))
}

// Lỗi iDev cài thử vào mã mà lệnh kiểm không thấy: chủ cho viết test, hoặc bảo là vô hại.
function flaw(id, f) {
  return el('div', 'ask', el('p', '', tr('The check still passes with this mistake: {0}.', heard(f.kind)), ' ', path(`${f.file}:${f.line}`, f.file, f.line)), el('div', '', el('code', '', f.old)), el('div', '', f.new ? el('code', '', f.new) : el('span', 'soft', tr('(nothing)'))),
    el('div', 'row', button(tr('It Does No Harm'), 'small', () => post('harmless', { id, n: f.n }))))
}

// Lệnh kiểm đạt thì đã thử tới đâu: lời của AI đã đọc test, kèm chỗ nó thấy và bài test nó đề xuất.
function reach(i, text) {
  const r = i.weighed?.rows.find(r => r.text === text); if (!r) return ''
  const at = r.at[0]
  return el('div', 'reach', el('div', r.got === 'none' ? 'weak' : '', `${REACH[r.got]}: `, el('span', 'soft', r.got === 'unsure' ? heard(r.why) : r.why, ' ', at ? path(`${at.file}:${at.line}`, at.file, at.line) : '')),
    r.beyond ? el('div', 'soft', tr('Nothing tries this: {0}', r.beyond)) : '',
    r.test ? el('div', 'ask', el('p', '', tr('A test would settle more')), el('div', '', r.test), el('div', 'row', button(tr('Not Worth It'), 'small', () => post('skip', { id: i.weighed.id, n: String(r.n) })))) : '')
}

function planted(i) {
  const p = i.planted, g = i.gates?.check
  if (!p) return g?.got === 'pass' && !g.old.length && i.tasks.some(t => t.merged) ? line(tr('Planted flaws'), el('div', 'soft', tr('Nobody has tried whether this check notices when the code is wrong. Check Again does that.'))) : ''
  const note = p.note ? ` ${tr('Note: {0}.', heard(p.note))}` : ''
  if (!p.tried) return line(tr('Planted flaws'), el('div', 'soft', tr('None was planted {0}.', ago(p.when)), note))
  return line(tr('Planted flaws'), el('div', 'soft', trn(p.tried, 'iDev planted {0} small flaw in a scratch copy {2}. The check noticed {1}.|iDev planted {0} small flaws in a scratch copy, one at a time, {2}. The check noticed {1}.', p.caught, ago(p.when)), note), ...p.missed.map(f => flaw(p.id, f)))
}

function actions(i, t) {
  const live = t && !t.merged, go = (op, label, cls) => button(label, cls || '', () => post('task', { op, id: t.id })), got = []
  if (i.state === 'working') { if (live && t.state === 'running') got.push(go('stop', tr('Stop'))); return got }
  if (live && i.state !== 'asked') {
    if (t.sealed) got.push(button(tr('Say What Breaks If This Is Wrong'), 'main', () => post('stake', { id: t.id })))
    if (t.branch) got.push(go('diff', tr('View Changes'), t.sealed ? '' : 'main'), go('review', tr('Review')), go('check', tr('Check Again')), go('merge', tr('Merge…')))
    got.push(go('reply', tr('Reply to Agent')))
  }
  if (!live && ['todo', 'doing', 'broken', 'disputed', 'stale', 'open', 'claimed'].includes(i.state)) got.push(button(['todo', 'doing'].includes(i.state) ? tr('Give to Agent') : tr('Have an Agent Fix It'), i.state === 'todo' ? 'main' : '', () => post('give', { ref: i.ref, title: i.title })))
  if (!live && ['holds', 'merged'].includes(i.state) && (i.planted?.missed.length || i.weighed?.rows.some(r => r.test))) got.push(button(tr('Have an Agent Add Tests'), 'main', () => post('give', { ref: i.ref, title: i.title })))
  if (!live && i.kind === 'box' && i.mark !== 'done' && i.mark !== 'cut') got.push(button(tr('Find Loopholes'), '', () => post('loopholes', { ref: i.ref })))
  if (['stale', 'open', 'broken', 'claimed', 'holds', 'merged', 'disputed'].includes(i.state)) {
    if (i.check || Object.keys(i.own).length || i.history.some(h => h.name === 'check')) got.push(button(tr('Check Again'), i.state === 'stale' || i.state === 'broken' ? 'main' : '', () => post('prove', { ref: i.ref })))
    if (i.weigh) got.push(button(tr('Weigh the Evidence'), '', () => post('weigh', { ref: i.ref })))
    got.push(button(tr('Challenge'), '', () => post('challenge', { ref: i.ref })))
  }
  if (i.mark === 'cut') got.push(button(tr('Reopen'), '', () => post('undo', { ref: i.ref })))
  else got.push(button(i.mark === 'done' ? tr('Untick') : tr('Tick'), i.state === 'merged' ? 'main' : '', () => post(i.mark === 'done' ? 'undo' : 'done', { ref: i.ref })))
  return got
}

function detail(i) {
  const t = i.tasks.at(-1), box = el('div', 'detail'), file = i.ref.slice(0, i.ref.lastIndexOf('#'))
  if (i.asks.length) box.append(el('div', 'ask', ...i.asks.map(q => el('p', '', q)), field('answer' + i.ref, tr('Your answer'), tr('Answer'), text => post('answer', { ref: i.ref, text }), true), el('p', 'soft', t && !t.merged && t.questions?.length ? tr('Goes into the plan as a decision, and {0} continues.', AGENTS[t.agent]) : tr('Goes into the plan as a decision.'))))
  if (i.from.length) box.append(line(tr('From'), ...i.from.map(f => el('div', '', /^[\w./ -]+\.\w+(#.*)?$/.test(f) ? path(f, f.split('#')[0]) : f))))
  if (i.goals.length) box.append(line(tr('Must hold'), ...i.goals.map((g, n) => el('div', 'must', el('i', `dot ${g.got}${g.old.length ? ' old' : ''}`), el('div', '', g.text, el('span', `tag ${g.got}`, behind(g)), g.check ? el('div', '', el('code', '', g.check)) : '', g.was ? el('div', 'soft', tr('It was checked as: {0}', g.was)) : '', g.note ? el('div', 'soft', g.note) : '', reach(i, g.text)),
    i.kind === 'box' && !g.check ? button(tr('Add Check'), 'small', () => post('goal', { ref: i.ref, n: n + 1, text: g.text })) : ''))))
  if (i.loopholes?.length) box.append(line(tr('Loopholes'), ...i.loopholes.map(hole)))
  else if (i.probed) box.append(line(tr('Loopholes'), el('div', 'soft', i.probed.unsure ? tr('{0} read the conditions {1} and could not tell for {2} of them.', AGENTS[i.probed.by], ago(i.probed.when), i.probed.unsure) : tr('{0} looked {1} for a wrong result that these conditions would pass. None is open.', AGENTS[i.probed.by], ago(i.probed.when)), ' ', button(tr('What It Was Given and Said'), 'link', () => post('saw', { id: i.probed.id })))))
  const rows = (t?.rows || []).filter(r => !i.must.includes(r.text)) // điều chủ chỉ dặn riêng cho lần giao này
  if (rows.length) box.append(line(i.goals.length ? tr('For this task') : tr('Must hold'), ...rows.map(r => el('div', '', r.text, r.got ? el('span', `tag ${r.got}`, { pass: tr('reviewer: holds'), fail: tr('reviewer: fails'), hidden: tr('review hidden'), unchecked: tr('reviewer: not checked'), unclear: tr('reviewer: unclear') }[r.got] || r.got) : '', r.why ? el('div', 'soft', r.why) : ''))))
  if (i.check && !(i.goals.length === 1 && i.goals[0].check === i.check)) box.append(line(tr('Check'), el('code', '', i.check), i.must.length ? '' : reach(i, i.title)))
  if (i.weighed) box.append(line(tr('Strength'), el('div', 'soft', tr('{0} read the tests {1}. This is its judgement, not a proof.', AGENTS[i.weighed.by], ago(i.weighed.when)), ' ', button(tr('What It Was Given and Said'), 'link', () => post('saw', { id: i.weighed.id })))))
  if (i.rests.length) box.append(line(tr('Rests on'), ...i.rests.map(r => el('div', '', r.ref ? button(r.title, 'link', () => jump(r.ref)) : r.text, el('span', 'tag', r.ref ? WORD[r.state] || r.state : tr('not in the plans'))))))
  if (i.trust.length || i.under?.length) box.append(line(tr('On trust'), ...i.trust.map(x => el('div', '', x)), ...(i.under || []).map(x => el('div', '', x.kind === 'said' ? x.say : heard(x.say), ' ', button(tr('through {0}', x.title), 'link soft', () => jump(x.ref))))))
  const made = i.tasks.flatMap(t => (t.decided || []).map(d => ({ d, by: t.agent }))).filter(x => !i.said.some(s => s.includes(x.d)))
  if (i.said.length || made.length) box.append(line(tr('Decided'), ...i.said.map(s => el('div', '', s)), ...made.map(x => el('div', 'chose', el('span', '', x.d, el('span', 'soft', tr(' {0} chose this', AGENTS[x.by]))), i.kind === 'box' ? button(tr('Accept'), 'small', () => post('note', { ref: i.ref, text: x.d })) : ''))))
  if (i.notes.length) box.append(line(tr('Notes'), ...i.notes.map(n => el('div', '', n))))
  if (t?.why?.length || t?.touched?.length || t?.planned?.length || t?.stake) box.append(line(tr('Risk'), t.planned?.length ? el('div', '', tr('The agent changed what the plan asks for: {0}', t.planned.join('; '))) : '', t.why?.length ? el('div', '', tr('High, it touches {0}', t.why.slice(0, 5).join(', '))) : '', t.stake ? el('div', '', tr('If this is wrong: {0}', t.stake)) : '', t.touched?.length ? el('div', '', tr('Changed tests or build files that were there before: {0}', t.touched.join(', '))) : ''))
  box.append(planted(i))
  if (i.history.length) box.append(line(tr('Evidence'), el('ul', 'proof', ...[...i.history].reverse().map(evidence))))
  if (i.tasks.length) box.append(line(tr('Work'), ...i.tasks.map(t => el('div', '', button(`${AGENTS[t.agent]}, ${RUN[t.state === 'done' && t.merged ? 'merged' : t.state] || t.state}`, 'link', () => post('saw', { id: t.id })), el('span', 'soft', ` ${ago(t.updated)}, ${plural(t.turns, 'turn')}${t.files !== undefined && !t.merged ? tr(', {0} changed', plural(t.files, 'file')) : ''}`)))))
  if (i.kind === 'box') box.append(field('note' + i.ref, tr('Record a decision'), tr('Add'), text => post('note', { ref: i.ref, text })), ...(i.must.length ? [] : [field('must' + i.ref, tr('What must be true when this is done?'), tr('Add'), text => post('must', { ref: i.ref, text }))]), ...(i.check ? [] : [field('check' + i.ref, tr('Command that checks it, for example npm test -- auth'), tr('Add'), text => post('check', { ref: i.ref, text }))]))
  box.append(el('div', 'row', ...actions(i, t), path(tr('Open in Editor'), file, i.line)))
  return box
}

function row(i) {
  const d = el('details', `item ${i.state}`), s = el('summary', '', track(i), el('span', 'title', i.title), el('span', `state ${i.state}`, WORD[i.state] || i.state))
  if (i.depth) d.style.marginLeft = `${Math.min(i.depth, 4) * 18}px`
  if (i.say && !['claimed', 'holds'].includes(i.state)) s.append(el('span', 'why', heard(i.say)))
  d.dataset.ref = i.ref; d.append(s); d.open = openItems.has(i.ref); if (d.open) d.append(detail(i))
  d.ontoggle = () => { if (d.open === openItems.has(i.ref)) return; d.open ? openItems.add(i.ref) : openItems.delete(i.ref); keep(); if (d.open && !d.querySelector('.detail')) d.append(detail(i)) }
  return d
}

function book(b) {
  const items = b.items.filter(match); if (!items.length) return ''
  const d = el('details', 'book'), n = b.items.filter(i => i.mark === 'done').length, holds = b.items.filter(i => i.state === 'holds').length, body = el('div', '')
  const head = el('summary', '', el('h2', '', b.title), el('span', 'soft', tr('{0}, {1} of {2} ticked{3}', b.file, n, b.items.length, holds ? trn(holds, ', {0} holds today|, {0} hold today') : '')))
  const fill = () => {
    let last = null; const most = shown.get(b.file) || MORE
    const kids = []
    for (const i of items.slice(0, most)) { if (i.section !== last) { last = i.section; if (last) kids.push(el('h3', '', last)) } kids.push(row(i)) }
    if (items.length > most) kids.push(button(tr('Show {0} more of {1}', Math.min(items.length - most, MORE), items.length - most), 'quiet', () => { shown.set(b.file, most + MORE); fill() }))
    if (!only) { const end = [...b.items].reverse().find(i => i.kind === 'box' && !i.depth); if (end) kids.push(field('add' + b.file, tr('Add an item'), tr('Add'), text => post('add', { ref: end.ref, text }))) }
    body.replaceChildren(...kids)
  }
  d.append(head, body); d.open = !!only || openFiles.has(b.file) || (P.plan.books.length <= 3 && !kept.shut?.includes(b.file))
  if (d.open) fill()
  d.ontoggle = () => { if (d.open && !body.childNodes.length) fill(); if (only) return; d.open ? openFiles.add(b.file) : openFiles.delete(b.file); kept.shut = (kept.shut || []).filter(f => f !== b.file).concat(d.open ? [] : [b.file]); keep() }
  return d
}

function headline(c, total) {
  const n = s => s.reduce((a, k) => a + (c[k] || 0), 0), ticked = all().filter(i => i.mark === 'done').length, you = n(YOU), held = n(['holds'])
  return [ticked ? trn(held, "{1} of {2} ticked, {0} holds on today's code|{1} of {2} ticked, {0} hold on today's code", ticked, total) : tr('{0}, none ticked yet', plural(total, 'item')), you ? trn(you, '{0} needs you.|{0} need you.') : tr('No result is waiting for your decision.')]
}

function jump(ref) {
  view = kept.view = 'plan'; only = null; openItems.add(ref); openFiles.add(ref.slice(0, ref.lastIndexOf('#'))); keep(); draw()
  const n = [...document.querySelectorAll('#plan .item')].find(n => n.dataset.ref === ref); n?.scrollIntoView({ block: 'center' }); return n
}

// Điều các kết luận ở trên đang dựa vào mà không ai kiểm.
function trusted(all) {
  const box = el('section', '', el('h2', '', tr('Taken on trust')), el('p', 'soft', tr('What the results here lean on without any check.'))), list = el('ul', '')
  const fill = most => { list.replaceChildren(...all.slice(0, most).map(x => el('li', '', x.ref ? button(heard(x.say), 'link', () => jump(x.ref)) : heard(x.say)))); if (all.length > most) list.append(el('li', '', button(tr('{0} more', all.length - most), 'link', () => fill(1e9)))) }
  fill(5); box.append(list); return box
}

function draw() {
  const b = P.plan.built, blank = !P.plan.numbers.total && !b.areas.length && !b.running && !b.failed // chưa có gì cả: chỉ cách bắt đầu
  if (view !== 'plan' && !(view === 'now' && blank)) return drawView()
  const { plan } = P, c = plan.numbers.states, total = plan.numbers.total, at = document.scrollingElement.scrollTop, on = document.activeElement?.dataset?.key, pos = document.activeElement?.selectionStart
  if (!total && !blank) return main.replaceChildren(tabs(), el('header', '', el('div', '', el('h1', '', tr('No items in the plan yet')), el('p', 'lead', tr('An item says what should be true when the work is done. Agents work from these.')))), ...[stopped(b), nextUp(b) || field('first', tr('What should be different?'), tr('Add to Plan'), text => post('add', { ref: 'docs/plans/plan.md', text }))].filter(x => x !== ''))
  if (!total) return main.replaceChildren(tabs(), el('div', 'empty begin', el('h1', '', tr('Where should {0} start?', P.name)),
    el('section', '', el('h2', '', tr('Let an AI read the code')), el('p', '', tr('It writes down what the app does today and asks you about what looks odd. A second AI checks it. Best when there is code but no documents.')), button(tr('Write Specs from Code…'), 'main', () => post('built', { op: 'read', first: true }))),
    el('section', '', el('h2', '', tr('Write the first thing to do')), el('p', '', tr('What will be true when it is done? It goes into docs/plans/plan.md, and you can give it to an agent.')), field('first', tr('For example: customers can cancel a booking themselves'), tr('Add to Plan'), text => post('add', { ref: 'docs/plans/plan.md', text }))),
    el('section', '', el('h2', '', tr('Use a document you already have')), el('p', '', tr('An AI reads it and proposes plan items. You choose which ones to keep.')), button(tr('Choose a Document'), '', () => go('specs'))),
    el('p', 'soft', tr('A plan already in the project shows up by itself: “- [ ]” lists and ✅ / ⬜ tables in files such as docs/ROADMAP.md, docs/plans/ or backlogs/.'))))
  const [big, small] = headline(c, total), n = plan.numbers
  const bar = el('div', 'bar'); bar.setAttribute('aria-hidden', 'true')
  const chips = el('div', 'chips')
  for (const [name, states, cls] of GROUPS) {
    const k = states.reduce((a, s) => a + (c[s] || 0), 0); if (!k) continue
    const seg = el('i', cls); seg.style.flexGrow = k; bar.append(seg)
    const b = button('', 'chip', () => { only = only?.name === name ? null : { name, states }; draw() }); b.append(el('i', `key ${cls}`), `${name} ${k}`); b.setAttribute('aria-pressed', String(only?.name === name)); chips.append(b)
  }
  if (only && !GROUPS.some(g => g[0] === only.name)) chips.append(button(tr('Showing {0}, show all', plural(only.refs.size, 'item')), 'chip on', () => { only = null; draw() }))
  const first = plan.books.flatMap(b => b.items).filter(i => YOU.includes(i.state)), ch = plan.challenge
  const facts = [n.merged ? tr('Agents take {0}, then work waits {1} for you (median of {2} merged).', hours(n.agent_h), hours(n.wait_h), n.merged) : '', n.ran ? tr('{0} of {1} passed their check the first time.', n.first, n.ran) : '', plan.dirty ? tr('{0} not committed: evidence only covers commits.', plural(plan.dirty, 'file')) : ''].filter(Boolean)
  const seen = el('section', '', el('h2', '', tr('Worth a look')), plan.insights.length ? el('ul', 'insights', ...plan.insights.map(x => el('li', x.kind, x.refs.length ? button(heard(x.say), 'link', () => { only = { name: x.say, refs: new Set(x.refs) }; draw(); document.getElementById('plan').scrollIntoView() }) : x.view ? button(heard(x.say), 'link', () => go(x.view === 'spec' ? 'specs' : x.view)) : heard(x.say)))) : el('p', 'soft', tr('Nothing stands out.')), ...facts.map(f => el('p', 'soft', f)))
  const doubt = el('section', '', el('h2', '', tr('Independent challenge')), el('p', '', !ch ? tr('No AI has tried to refute this plan yet.') : ch.state === 'running' ? tr('{0} is on it, started {1}.', AGENTS[ch.agent], ago(ch.when)) : ch.state !== 'done' ? tr('The last one did not finish: {0}', ch.error) : `${AGENTS[ch.agent]}, ${ago(ch.when)}. ${ch.old ? tr('{0} changed since.', plural(ch.old, 'code file')) : tr('The code has not changed since.')}`),
    ...(ch?.gaps?.length ? [el('p', '', tr('It says no item covers:')), el('ul', '', ...ch.gaps.map(g => el('li', '', g)))] : []),
    el('div', 'row', button(tr('Challenge Now'), '', () => post('challenge')), ch ? button(tr('What It Was Given and Said'), 'link', () => post('saw', { id: ch.id })) : ''))
  const lp = plan.loophole, lh = lp?.last // máy chưa cập nhật thì chưa có phần này
  const early = !lp || !lp.left && !lh ? '' : el('section', '', el('h2', '', tr('Before work starts')), el('p', '', lh?.state === 'running' ? tr('{0} is on it, started {1}.', AGENTS[lh.agent], ago(lh.when)) : lh && lh.state !== 'done' ? tr('The last one did not finish: {0}', heard(lh.error)) : tr('An AI looks for wrong results that your conditions or checks would still pass, so you can fix the words first.')),
    lp.left ? el('p', 'soft', trn(lp.left, '{0} open item has conditions nobody tried this on.|{0} open items have conditions nobody tried this on.')) : '',
    lp.left && lh?.state !== 'running' ? el('div', 'row', button(tr('Find Loopholes'), '', () => post('loopholes'))) : '')
  const st = plan.strength, sl = st?.last
  const strong = !st?.ladder.length ? '' : el('section', '', el('h2', '', tr('How strong is the evidence')), el('p', 'soft', tr('What the conditions of finished work rest on, strongest first.')),
    el('ul', 'ladder', ...st.ladder.map(x => el('li', '', el('b', '', String(x.n)), button(REACH[x.got], 'link', () => { only = { name: x.got, refs: new Set(x.refs) }; draw(); document.getElementById('plan').scrollIntoView() })))),
    sl?.state === 'running' ? el('p', '', tr('{0} is on it, started {1}.', AGENTS[sl.agent], ago(sl.when))) : sl && sl.state !== 'done' ? el('p', '', tr('The last one did not finish: {0}', heard(sl.error))) : '',
    st.left && sl?.state !== 'running' ? el('div', 'row', button(tr('Weigh the Evidence'), '', () => post('weigh'))) : '')
  main.replaceChildren(tabs(),
    el('header', '', el('div', '', el('p', 'soft', tr('{0} on {1}{2}', P.name, P.host, plan.head ? tr(', at {0}', plan.head.slice(0, 7)) : '')), el('h1', '', L10N.first(big)), el('p', 'lead', small)), el('div', 'row', c.stale || c.broken ? button(tr('Check Again'), 'main', () => post('prove')) : '', button(tr('Refresh'), '', () => post('refresh')))),
    bar, chips,
    ...(first.length && !only ? [el('section', 'you', el('h2', '', tr('Needs you')), ...first.slice(0, 12).map(row), first.length > 12 ? button(tr('All {0}', first.length), 'link', () => { only = { name: tr('Needs you'), states: YOU }; draw() }) : '')] : []),
    ...(only ? [] : [el('div', 'two', seen, early, strong, doubt, ...(plan.trust.length ? [trusted(plan.trust)] : []))]), el('div', '', ...plan.books.map(book)))
  main.lastChild.id = 'plan'
  document.scrollingElement.scrollTop = at
  if (on) { const t = [...document.querySelectorAll('[data-key]')].find(n => n.dataset.key === on); if (t) { t.focus(); if (pos != null) t.setSelectionRange(pos, pos) } }
}

window.addEventListener('message', ({ data: m }) => {
  if (m.ev === 'busy') { busyText = m.text; busy.textContent = m.text; busy.hidden = !m.text; if (m.text) oops.hidden = true }
  else if (m.ev === 'oops') { oops.textContent = m.text; oops.hidden = false; oops.load = !!m.load; if (!P) main.replaceChildren() }
  else if (m.ev === 'away') { away.hidden = false; awaySays.textContent = m.trying ? tr('Connecting to {0}…', m.host) : tr('Not connected to {0}.{1}', m.host, P ? tr(' This is what was read last.') : ''); awayWhy.textContent = awayWhy.title = m.trying ? '' : m.why || ''; again.disabled = !!m.trying; if (!P) main.replaceChildren() }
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
main.append(el('p', 'soft', tr('Reading the plan…')))
post('ready', { view: kept.view })
