// Trang Security and Operations. Tên tệp và dự án tới từ máy khác nên chỉ đưa vào DOM bằng textContent.
const api = acquireVsCodeApi(), { tr, trn, plural, heard } = L10N
const el = (tag, cls, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; n.append(...kids.filter(k => k != null && k !== '')); return n }
const button = (text, cls, f) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = f; return b }
const post = (what, more) => api.postMessage({ do: what, ...more })
const AREAS = { security: tr('Security'), operations: tr('Operations') }, LEVELS = { high: tr('Serious'), medium: tr('Worth fixing'), low: tr('Minor') }, AGENTS = { claude: 'Claude Code', agy: 'Antigravity' }
const date = t => new Date(t * 1000).toLocaleDateString(L10N.locale(), { month: 'short', day: 'numeric' })

const time = t => new Date(t).toLocaleTimeString(L10N.locale(), { hour: '2-digit', minute: '2-digit', hour12: false })
const moment = t => new Date(t).toDateString() === new Date().toDateString() ? time(t) : `${date(t / 1000)}, ${time(t)}`

// Tên các phép kiểm trong bin/idev-audit, để nói trước sẽ xem gì. test/audit.py giữ cho hai bên khớp nhau.
const CHECKS = {
  security: { 'In every project': [tr('Keys in the code'), tr('Files with secrets'), tr('What agents may do'), tr('Pinned dependencies'), tr('Sandbox of the checks')], 'On every host': [tr('Programs open to the network'), tr('Firewall, encryption and updates'), 'SSH', tr('What agents may do anywhere')] },
  operations: { 'In every project': [tr('Saved elsewhere'), tr('Tests'), tr('README and agent instructions'), tr('Large files and worktrees')], 'On every host': [tr('Backup and disk space'), tr('Sleep and power'), tr('Crashes')] },
}

const WHERE = { 'In every project': tr('In every project'), 'On every host': tr('On every host') }

let A = null, H = [], area = 'security', scope = '', open = new Set(), folds = new Set(), doing = '', bad = ''
const busy = el('div', 'busy'), oops = el('div', 'oops'), main = el('main')
busy.setAttribute('role', 'status'); oops.setAttribute('role', 'alert'); busy.hidden = oops.hidden = true
document.body.append(busy, oops, main)

// Đồng hồ chạy từng giây: người xem biết trang còn sống dù máy đông dự án quét lâu.
const clock = since => { const n = el('span', 'clock'); n.dataset.since = since; n.setAttribute('aria-hidden', 'true'); return n }
const tick = () => { for (const n of document.querySelectorAll('.clock')) { const s = Math.max(0, Math.round((Date.now() - n.dataset.since) / 1000)); n.textContent = s < 60 ? `${s} s` : tr('{0} min {1} s', Math.floor(s / 60), s % 60) } }
setInterval(tick, 1000)
const running = () => H.filter(h => h.since), waiting = () => H.filter(h => !h.at && !h.failed)
const fold = (name, ...kids) => { const d = el('details', '', ...kids); d.open = folds.has(name); d.ontoggle = () => folds[d.open ? 'add' : 'delete'](name); return d }

// Dải trên cùng: việc đang làm, hoặc máy đang được quét lại trong khi số cũ vẫn xem được
function band() {
  const on = running(), again = !doing && A && !waiting().length && on.length
  busy.replaceChildren(...(doing ? [doing] : again ? [tr('Checking {0} again… ', on.map(h => !h.only ? h.name : h.only.length === 1 ? h.only[0] : tr('{0} projects on {1}', h.only.length, h.name)).reduce((a, b) => tr('{0} and {1}', a, b))), clock(Math.min(...on.map(h => h.since))), tr(' Below are the last results.')] : []))
  busy.hidden = !doing && !again
}

// Bảng máy: hiện ngay khi mở trang, từ những gì iDev đã biết, trước khi có kết quả nào
function progress() {
  if (!waiting().length && !H.some(h => h.failed)) return ''
  const done = H.filter(h => h.at && !h.since && !h.off).length, n = running().length
  return el('section', 'scan', n ? el('div', 'sweep') : '', el('h2', '', n ? tr('{0} of {1} done', done, plural(H.length, 'host')) : tr('Hosts')),
    el('ul', '', ...H.map(h => el('li', h.since ? 'on' : h.failed || h.off ? 'bad' : h.at ? 'done' : '', el('b', '', h.name), el('span', 'soft', plural(h.projects.length, 'project')),
      h.since ? el('span', '', tr('Checking… '), clock(h.since)) : el('span', h.failed || h.off ? '' : 'soft', h.failed ? tr('Could not be checked: {0}', h.failed) : h.off ? tr('Could not be reached') : h.at ? tr('Checked {0}', moment(h.at)) : tr('Waiting'))))))
}

const list = (all, most = 4) => all.length > most ? tr('{0} and {1} more', all.slice(0, most).join(', '), all.length - most) : L10N.list(all)
// Lời nhắc quét lại, chỉ hiện khi có lý do, và nói rõ lý do
function reasons() {
  const [host, name] = scope.split('\n'), near = H.filter(h => h.due && (!scope || h.name === host)), mine = k => near.flatMap(h => h.due[k]).filter(n => !name || n === name)
  const full = near.filter(h => h.due.rules || h.due.old), changed = mine('changed'), fresh = mine('fresh'), rules = near.filter(h => h.due.rules).map(h => h.name), old = near.filter(h => h.due.old && !h.due.rules), away = H.filter(h => h.off && h.seen && !h.since && (!scope || h.name === host))
  const why = [
    changed.length && tr('New commits since the last check: {0}.', list(changed)), fresh.length && tr('Not checked yet: {0}.', list(fresh)),
    rules.length && tr('iDev has newer checks than the ones used on {0}.', list(rules)), ...old.map(h => tr('{0} was last checked {1} days ago. Settings of the host may have changed.', h.name, Math.floor((Date.now() - h.at) / 86400000))),
    ...away.map(h => tr('{0} could not be reached. You see its results from {1}.', h.name, moment(h.at)))].filter(Boolean)
  if (!why.length) return ''
  const n = changed.length + fresh.length, text = name ? tr('Check {0}', name) : full.length ? tr('Check {0}', list(near.map(h => h.name))) : tr('Check {0}', n === 1 ? [...changed, ...fresh][0] : plural(n, 'Project'))
  return el('section', 'due', el('div', '', ...why.map(t => el('div', '', t))), n || full.length ? button(text, 'main', () => post(name ? 'refresh' : 'due')) : '')
}

const tabs = count => el('div', 'row', ...Object.entries(AREAS).map(([a, t]) => { const n = count(a), b = button(n ? `${t} ${n}` : t, 'chip', () => view(scope, a)); b.setAttribute('aria-pressed', String(a === area)); return b }))
const planned = () => el('section', '', el('h2', '', tr('What is checked')), el('div', 'planned', ...Object.entries(CHECKS[area]).map(([where, all]) => el('div', '', el('b', '', WHERE[where]), el('ul', 'plain', ...all.map(t => el('li', '', t)))))))

// Chưa máy nào xong: nói sẽ xem gì, ở đâu, và đang tới đâu
function first() {
  const n = H.reduce((s, h) => s + h.projects.length, 0), on = running().length
  main.replaceChildren(
    el('header', '', el('div', '', el('div', 'row', tabs(() => 0)), el('h1', '', !H.length ? bad ? tr('Security and Operations') : tr('Finding your hosts…') : on ? tr('Checking {0} and {1}', plural(H.length, 'host'), plural(n, 'project')) : tr('{0} and {1}', plural(H.length, 'host'), plural(n, 'project'))),
      el('p', 'lead', on ? tr('Results appear here as each host finishes. A host with many projects can take a minute. You can keep working meanwhile.') : bad ? tr('Nothing could be checked yet.') : tr('The check starts in a moment.'))), !on && bad ? button(tr('Try Again'), 'main', () => post('refresh')) : ''),
    H.length ? progress() : '', planned(), el('p', 'soft', tr('These checks only read. They change nothing, and never show the value of a secret.')))
}

// Còn chờ chủ quyết: chưa chấp nhận và chưa vào plan. Đã tích trong plan mà vẫn còn thì lại phải xem.
const undecided = i => !i.accepted && (!i.planned || i.planned.done)

const id = x => `${x.host}\n${x.scope}`
const view = (s, a = area) => { scope = s; area = a; post('view', { scope, area }); api.setState({ scope, area }); draw(); scrollTo(0, 0) }

// "src/a.js:12, GitHub token" mở được tệp; chỗ khác chỉ là lời
function place(i, w) {
  const m = i.scope && /^(.+?):(\d+), (.+)$/.exec(w)
  return m ? el('span', '', button(`${m[1]}:${m[2]}`, 'link', () => post('file', { host: i.host, name: i.scope, file: m[1], line: Number(m[2]) })), `, ${heard(m[3])}`) : el('span', '', heard(w))
}

function row(i) {
  const about = A.about[i.code], at = `${id(i)}\n${i.code}`, some = open.has(at) ? i.where : i.where.slice(0, 3), left = i.n - some.length, days = Math.floor((Date.now() / 1000 - i.since) / 86400)
  return el('li', '', el('div', 'who', i.scope ? scope ? el('b', '', i.scope) : button(i.scope, 'link', () => view(id(i))) : el('b', '', i.host), i.scope ? el('span', 'soft', i.host) : ''),
    el('div', 'where', ...some.map(w => el('div', '', place(i, w))), left > 0 ? i.where.length > some.length ? button(tr('{0} more', left), 'link', () => { open.add(at); draw() }) : el('div', 'soft', tr('and {0} more', left)) : '',
      i.accepted ? el('div', 'soft', tr('Accepted {0}, until {1}: {2}', date(i.accepted.at), date(i.accepted.until), i.accepted.why)) : i.planned?.done ? el('div', '', tr('Ticked in the plan, but it is still there.')) : days >= 1 ? el('div', 'soft', tr('Seen since {0}', date(i.since))) : ''),
    el('div', 'acts', ...(i.accepted ? [button(tr('Reopen'), 'small', () => post('reopen', { host: i.host, key: i.key }))] : [i.planned ? button(tr('Open in Plan'), 'small', () => post('openplan', { host: i.host, name: i.scope, ref: i.planned.ref })) : i.scope ? button(tr('Add to Plan'), 'small', e => { e.target.disabled = true; e.target.textContent = tr('Adding…'); post('plan', { host: i.host, name: i.scope, area: i.area, key: i.key, text: `${about.title}: ${i.where.slice(0, 5).join('; ')}${i.n > 5 ? `, +${i.n - 5}` : ''}. ${about.fix}` }) }) : '', button(tr('Accept'), 'small', () => post('accept', { host: i.host, name: i.scope, key: i.key, title: heard(about.title) }))])))
}

function group(code, items) {
  const about = A.about[code], level = items[0].level
  return el('section', 'found', el('div', 'top', el('span', `level ${level}`, LEVELS[level]), el('h3', '', heard(about.title))), el('p', 'soft', heard(about.why)), el('p', '', heard(about.fix)), el('ul', '', ...items.map(row)))
}

function draw() { band(); A && (A.hosts.length || !waiting().length) ? results() : first(); tick() } // mới chỉ có máy không nối được thì chưa có số nào để hiện

function results() {
  // Máy chưa quét xong thì lấy tên dự án từ danh bạ, để chọn sẵn được và không mất dự án đang chọn
  const hosts = [...A.hosts, ...H.filter(h => h.projects.length && !A.hosts.some(x => x.name === h.name))], names = hosts.flatMap(h => h.projects.map(p => `${h.name}\n${p}`)); if (scope && !names.includes(scope)) scope = ''
  const mine = x => x.area === area && (!scope || id(x) === scope), items = A.items.filter(mine), now = items.filter(undecided), later = items.filter(i => !i.accepted && !undecided(i)), fine = items.filter(i => i.accepted), [host, name] = scope.split('\n')
  const pick = el('select'); pick.setAttribute('aria-label', tr('Project')); pick.append(new Option(tr('All hosts and projects'), '')); for (const h of hosts) { const g = el('optgroup'); g.label = h.name; for (const p of h.projects) g.append(new Option(p, `${h.name}\n${p}`)); if (g.children.length) pick.append(g) }
  pick.value = scope; pick.onchange = () => view(pick.value)
  const count = a => A.items.filter(i => i.area === a && undecided(i) && i.level !== 'low' && (!scope || id(i) === scope)).length
  const left = waiting().filter(h => !scope || h.name === host), some = left.length > 0, unseen = scope && some // còn máy chưa có kết quả; dự án đang chọn nằm trên máy đó
  const per = Object.keys(LEVELS).map(l => [l, now.filter(i => i.level === l).length]).filter(x => x[1]), codes = [...new Set(now.map(i => i.code))], checks = A.checked.filter(mine), ok = checks.filter(c => c.ok), missed = A.skipped.filter(mine)
  const said = scope && A.reviews.find(r => r.area === area && id(r) === scope), byName = new Map(); for (const c of ok) byName.set(c.name, [...(byName.get(c.name) || []), c.scope || c.host])
  const highN = now.filter(i => i.level === 'high').length, medN = now.filter(i => i.level === 'medium').length, lowN = now.filter(i => i.level === 'low').length
  const seg = (cls, n) => { if (!n) return ''; const x = el('i', cls); x.style.flex = String(n); return x }
  const summary = el('section', '',
    el('div', 'kpis',
      el('div', 'kpi high', el('b', '', String(highN)), el('span', '', tr('Serious'))),
      el('div', 'kpi medium', el('b', '', String(medN)), el('span', '', tr('Worth fixing'))),
      el('div', 'kpi', el('b', '', String(lowN)), el('span', '', tr('Minor'))),
      el('div', 'kpi', el('b', '', String(later.length)), el('span', '', tr('In your plans'))),
      el('div', 'kpi', el('b', '', String(fine.length)), el('span', '', tr('Accepted'))),
      el('div', 'kpi ok', el('b', '', `${ok.length}/${checks.length}`), el('span', '', tr('Checks clean')))),
    (highN + medN + lowN + later.length + ok.length) ? el('div', 'health', seg('high', highN), seg('medium', medN), seg('low', lowN), seg('plan', later.length), seg('ok', ok.length)) : '')
  const byScope = !scope && now.length ? (() => {
    const m = new Map()
    for (const i of now) {
      const k = id(i), cur = m.get(k) || { host: i.host, scope: i.scope, high: 0, medium: 0, low: 0 }
      cur[i.level] = (cur[i.level] || 0) + 1; m.set(k, cur)
    }
    const rows = [...m.values()].sort((a, b) => (b.high * 100 + b.medium * 10 + b.low) - (a.high * 100 + a.medium * 10 + a.low)).slice(0, 8)
    const max = Math.max(...rows.map(r => r.high + r.medium + r.low), 1)
    return el('section', '', el('h2', '', tr('By project / host')), el('div', 'by-proj', ...rows.map(r => {
      const tot = r.high + r.medium + r.low, b = el('div', 'bp-bar')
      const piece = (cls, n) => { if (!n) return; const x = el('i', cls); x.style.width = `${n / max * 100}%`; b.append(x) }
      piece('high', r.high); piece('medium', r.medium); piece('low', r.low)
      const label = r.scope ? button(`${r.scope} (${r.host})`, 'link', () => view(id(r))) : el('span', '', r.host)
      return el('div', 'bp-row', label, b, el('span', 'soft', plural(tot, 'issue')))
    })))
  })() : ''
  main.replaceChildren(
    el('header', '', el('div', '', el('div', 'row', pick, tabs(count)), el('h1', '', unseen ? tr('Checking {0}…', name) : (per.length ? per.map(([l, n]) => `${n} ${LEVELS[l].toLowerCase()}`).join(', ') : later.length || fine.length ? tr('Nothing left to decide') : checks.length ? tr('Nothing found') : tr('Nothing checked')) + (some ? tr(' so far') : '')),
      el('p', 'lead', unseen ? tr('{0} is not finished yet. What it finds in {1} appears here.', host, name) : tr('{0} of {1} checks found nothing{2}{3}. {4}', ok.length, checks.length, later.length ? tr(', {0} in your plans and not fixed yet', later.length) : '', fine.length ? tr(', {0} accepted by you', fine.length) : '', some ? tr('Still to come: {0}.', L10N.list(left.map(h => h.name))) : tr('Last checked {0}.{1}', moment(scope && H.find(h => h.name === host)?.each?.[name] || A.at * 1000), H.filter(h => !scope || h.name === host).every(h => h.sure && !h.due) ? tr(' No new commits since.') : '')))),
      el('div', 'row', scope && area === 'security' ? button(tr('Check Dependencies'), '', () => post('deps', { host, name })) : '', running().length ? '' : button(scope ? tr('Check Again') : tr('Check Everything Again'), '', () => post('refresh')))),
    reasons(),
    progress(),
    unseen ? planned() : summary,
    byScope,
    scope ? el('section', 'said', el('div', '', el('b', '', tr('AI review')), el('p', 'soft', said ? tr('{0} read it on {1}.{2}', AGENTS[said.agent] || said.agent, date(said.at), said.behind ? tr(' {0} since then, so parts of it may no longer hold.', plural(said.behind, 'commit')) : said.behind === 0 ? tr(' Nothing was committed since.') : '') : area === 'security' ? tr('The checks below look at settings and files. Mistakes in the code itself, such as a missing permission check, take a reader.') : tr('The checks below look at settings and files. What happens when a part fails takes a reader.'))),
      el('div', 'row', said ? button(tr('Read It'), '', () => post('read', { host, name, area })) : '', button(said ? tr('Review Again') : tr('Have an AI Review {0}', AREAS[area]), said ? '' : 'main', () => post('review', { host, name, area })))) : '',
    ...codes.map(c => group(c, now.filter(i => i.code === c))),
    later.length ? fold('later', el('summary', '', tr('In your plans: {0}', later.length)), el('p', 'soft', tr('You decided to fix these. Each one leaves this list when a check no longer finds it.')), ...[...new Set(later.map(i => i.code))].map(c => group(c, later.filter(i => i.code === c)))) : '',
    fine.length ? fold('fine', el('summary', '', tr('Accepted by you: {0}', fine.length)), ...[...new Set(fine.map(i => i.code))].map(c => group(c, fine.filter(i => i.code === c)))) : '',
    unseen ? '' : fold('ok', el('summary', '', tr('Found nothing: {0}', ok.length)), el('ul', 'plain', ...[...byName].map(([n, at]) => el('li', '', el('b', '', heard(n)), ` ${at.join(', ')}`)))),
    el('section', 'soft', el('h2', '', tr('Not checked')), el('ul', 'plain', ...A.unchecked[area].map(t => el('li', '', heard(t))), ...missed.map(s => el('li', '', `${heard(s.name)}, ${s.scope || s.host}: ${heard(s.why)}`)), ...A.off.map(h => el('li', 'warn1', tr('Everything on {0}: it could not be reached', h)))), el('p', '', tr('These checks only read. Nothing found is not proof that nothing is wrong.'))))
}

window.addEventListener('message', ({ data: m }) => {
  if (m.ev === 'busy') { doing = m.text; band(); tick(); if (m.text) oops.hidden = true }
  else if (m.ev === 'oops') { oops.textContent = bad = m.text; oops.hidden = false; draw() }
  else if (m.ev === 'audit') { oops.hidden = !m.missing?.length; oops.textContent = oops.hidden ? '' : trn(m.missing.length, '{1} is not connected, so what is there is missing here. It is added once connected.|{1} are not connected, so what is there is missing here. It is added once connected.', L10N.list(m.missing)); const at = document.scrollingElement.scrollTop, same = scope === m.scope && area === m.area; bad = ''; A = m.audit; H = m.hosts; area = m.area; scope = m.scope; api.setState({ scope, area }); draw(); if (same) document.scrollingElement.scrollTop = at }
})
draw(); post('ready')
