// Trang Security and Operations. Tên tệp và dự án tới từ máy khác nên chỉ đưa vào DOM bằng textContent.
const api = acquireVsCodeApi()
const el = (tag, cls, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; n.append(...kids.filter(k => k != null && k !== '')); return n }
const button = (text, cls, f) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = f; return b }
const post = (what, more) => api.postMessage({ do: what, ...more })
const AREAS = { security: 'Security', operations: 'Operations' }, LEVELS = { high: 'Serious', medium: 'Worth fixing', low: 'Minor' }, AGENTS = { claude: 'Claude Code', agy: 'Antigravity' }
const date = t => new Date(t * 1000).toLocaleDateString('en', { month: 'short', day: 'numeric' })
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`

let A = null, area = 'security', scope = '', open = new Set()
const busy = el('div', 'busy'), oops = el('div', 'oops'), main = el('main')
busy.setAttribute('role', 'status'); oops.setAttribute('role', 'alert'); busy.hidden = oops.hidden = true
document.body.append(busy, oops, main)

const id = x => `${x.host}\n${x.scope}`
const view = (s, a = area) => { scope = s; area = a; post('view', { scope, area }); api.setState({ scope, area }); draw(); scrollTo(0, 0) }

// "src/a.js:12, GitHub token" mở được tệp; chỗ khác chỉ là lời
function place(i, w) {
  const m = i.scope && /^(.+?):(\d+), (.+)$/.exec(w)
  return m ? el('span', '', button(`${m[1]}:${m[2]}`, 'link', () => post('file', { host: i.host, name: i.scope, file: m[1], line: Number(m[2]) })), `, ${m[3]}`) : el('span', '', w)
}

function row(i) {
  const about = A.about[i.code], at = `${id(i)}\n${i.code}`, some = open.has(at) ? i.where : i.where.slice(0, 3), left = i.n - some.length, days = Math.floor((Date.now() / 1000 - i.since) / 86400)
  return el('li', '', el('div', 'who', i.scope ? scope ? el('b', '', i.scope) : button(i.scope, 'link', () => view(id(i))) : el('b', '', i.host), i.scope ? el('span', 'soft', i.host) : ''),
    el('div', 'where', ...some.map(w => el('div', '', place(i, w))), left > 0 ? i.where.length > some.length ? button(`${left} more`, 'link', () => { open.add(at); draw() }) : el('div', 'soft', `and ${left} more`) : '',
      i.accepted ? el('div', 'soft', `Accepted ${date(i.accepted.at)}, until ${date(i.accepted.until)}: ${i.accepted.why}`) : days >= 1 ? el('div', 'soft', `Seen since ${date(i.since)}`) : ''),
    el('div', 'acts', ...(i.accepted ? [button('Reopen', 'small', () => post('reopen', { host: i.host, key: i.key }))] : [i.scope ? button('Add to Plan', 'small', () => post('plan', { host: i.host, name: i.scope, area: i.area, text: `${about.title}: ${i.where.slice(0, 5).join('; ')}${i.n > 5 ? ` and ${i.n - 5} more` : ''}. ${about.fix}` })) : '', button('Accept', 'small', () => post('accept', { host: i.host, name: i.scope, key: i.key, title: about.title }))])))
}

function group(code, items) {
  const about = A.about[code], level = items[0].level
  return el('section', 'found', el('div', 'top', el('span', `level ${level}`, LEVELS[level]), el('h3', '', about.title)), el('p', 'soft', about.why), el('p', '', about.fix), el('ul', '', ...items.map(row)))
}

function draw() {
  if (!A) return
  const names = [...new Set([...A.hosts.flatMap(h => h.projects.map(p => `${h.name}\n${p}`))])]; if (scope && !names.includes(scope)) scope = ''
  const mine = x => x.area === area && (!scope || id(x) === scope), items = A.items.filter(mine), now = items.filter(i => !i.accepted), fine = items.filter(i => i.accepted), [host, name] = scope.split('\n')
  const pick = el('select'); pick.setAttribute('aria-label', 'Project'); pick.append(new Option('All hosts and projects', '')); for (const h of A.hosts) { const g = el('optgroup'); g.label = h.name; for (const p of h.projects) g.append(new Option(p, `${h.name}\n${p}`)); if (g.children.length) pick.append(g) }
  pick.value = scope; pick.onchange = () => view(pick.value)
  const count = a => A.items.filter(i => i.area === a && !i.accepted && i.level !== 'low' && (!scope || id(i) === scope)).length
  const tabs = el('div', 'row', ...Object.entries(AREAS).map(([a, t]) => { const n = count(a), b = button(n ? `${t} ${n}` : t, 'chip', () => view(scope, a)); b.setAttribute('aria-pressed', String(a === area)); return b }))
  const per = Object.keys(LEVELS).map(l => [l, now.filter(i => i.level === l).length]).filter(x => x[1]), codes = [...new Set(now.map(i => i.code))], checks = A.checked.filter(mine), ok = checks.filter(c => c.ok), missed = A.skipped.filter(mine)
  const said = scope && A.reviews.find(r => r.area === area && id(r) === scope), byName = new Map(); for (const c of ok) byName.set(c.name, [...(byName.get(c.name) || []), c.scope || c.host])
  const highN = now.filter(i => i.level === 'high').length, medN = now.filter(i => i.level === 'medium').length, lowN = now.filter(i => i.level === 'low').length
  const seg = (cls, n) => { if (!n) return ''; const x = el('i', cls); x.style.flex = String(n); return x }
  const summary = el('section', '',
    el('div', 'kpis',
      el('div', 'kpi high', el('b', '', String(highN)), el('span', '', 'Serious')),
      el('div', 'kpi medium', el('b', '', String(medN)), el('span', '', 'Worth fixing')),
      el('div', 'kpi', el('b', '', String(lowN)), el('span', '', 'Minor')),
      el('div', 'kpi', el('b', '', String(fine.length)), el('span', '', 'Accepted')),
      el('div', 'kpi ok', el('b', '', `${ok.length}/${checks.length}`), el('span', '', 'Checks clean'))),
    (highN + medN + lowN + ok.length) ? el('div', 'health', seg('high', highN), seg('medium', medN), seg('low', lowN), seg('ok', ok.length)) : '')
  const byScope = !scope && now.length ? (() => {
    const m = new Map()
    for (const i of now) {
      const k = id(i), cur = m.get(k) || { host: i.host, scope: i.scope, high: 0, medium: 0, low: 0 }
      cur[i.level] = (cur[i.level] || 0) + 1; m.set(k, cur)
    }
    const rows = [...m.values()].sort((a, b) => (b.high * 100 + b.medium * 10 + b.low) - (a.high * 100 + a.medium * 10 + a.low)).slice(0, 8)
    const max = Math.max(...rows.map(r => r.high + r.medium + r.low), 1)
    return el('section', '', el('h2', '', 'By project / host'), el('div', 'by-proj', ...rows.map(r => {
      const tot = r.high + r.medium + r.low, b = el('div', 'bp-bar')
      const piece = (cls, n) => { if (!n) return; const x = el('i', cls); x.style.width = `${n / max * 100}%`; b.append(x) }
      piece('high', r.high); piece('medium', r.medium); piece('low', r.low)
      const label = r.scope ? button(`${r.scope} (${r.host})`, 'link', () => view(id(r))) : el('span', '', r.host)
      return el('div', 'bp-row', label, b, el('span', 'soft', `${tot} issue${tot === 1 ? '' : 's'}`))
    })))
  })() : ''
  main.replaceChildren(
    el('header', '', el('div', '', el('div', 'row', pick, tabs), el('h1', '', per.length ? per.map(([l, n]) => `${n} ${LEVELS[l].toLowerCase()}`).join(', ') : 'Nothing found'), el('p', 'lead', `${ok.length} of ${checks.length} checks found nothing${fine.length ? `, ${fine.length} accepted by you` : ''}. Checked ${new Date(A.at * 1000).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit', hour12: false })}.`)),
      el('div', 'row', scope && area === 'security' ? button('Check Dependencies', '', () => post('deps', { host, name })) : '', button('Check Again', '', () => post('refresh')))),
    summary,
    byScope,
    scope ? el('section', 'said', el('div', '', el('b', '', 'AI review'), el('p', 'soft', said ? `${AGENTS[said.agent] || said.agent} read it on ${date(said.at)}.${said.behind ? ` ${plural(said.behind, 'commit')} since then, so parts of it may no longer hold.` : said.behind === 0 ? ' Nothing was committed since.' : ''}` : area === 'security' ? 'The checks below look at settings and files. Mistakes in the code itself, such as a missing permission check, take a reader.' : 'The checks below look at settings and files. What happens when a part fails takes a reader.')),
      el('div', 'row', said ? button('Read It', '', () => post('read', { host, name, area })) : '', button(said ? 'Review Again' : `Have an AI Review ${AREAS[area]}`, said ? '' : 'main', () => post('review', { host, name, area })))) : '',
    ...codes.map(c => group(c, now.filter(i => i.code === c))),
    fine.length ? el('details', '', el('summary', '', `Accepted by you: ${fine.length}`), ...[...new Set(fine.map(i => i.code))].map(c => group(c, fine.filter(i => i.code === c)))) : '',
    el('details', '', el('summary', '', `Found nothing: ${ok.length}`), el('ul', 'plain', ...[...byName].map(([n, at]) => el('li', '', el('b', '', n), ` ${at.join(', ')}`)))),
    el('section', 'soft', el('h2', '', 'Not checked'), el('ul', 'plain', ...A.unchecked[area].map(t => el('li', '', t)), ...missed.map(s => el('li', '', `${s.name}, ${s.scope || s.host}: ${s.why}`)), ...A.off.map(h => el('li', 'warn1', `Everything on ${h}: it could not be reached`))), el('p', '', 'These checks only read. Nothing found is not proof that nothing is wrong.')))
}

window.addEventListener('message', ({ data: m }) => {
  if (m.ev === 'busy') { busy.textContent = m.text; busy.hidden = !m.text; if (m.text) oops.hidden = true }
  else if (m.ev === 'oops') { oops.textContent = m.text; oops.hidden = false; if (!A) main.replaceChildren(button('Try Again', '', () => post('refresh'))) }
  else if (m.ev === 'audit') { oops.hidden = !m.missing?.length; oops.textContent = oops.hidden ? '' : `${m.missing.join(' and ')} ${m.missing.length > 1 ? 'are' : 'is'} not connected, so what is there is missing here. It is added once connected.`; const at = document.scrollingElement.scrollTop, same = scope === m.scope && area === m.area; A = m.audit; area = m.area; scope = m.scope; api.setState({ scope, area }); draw(); if (same) document.scrollingElement.scrollTop = at }
})
post('ready')
