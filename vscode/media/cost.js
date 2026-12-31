// Trang Cost. Tên dự án và phiên tới từ máy khác nên chỉ đưa vào DOM bằng textContent.
const api = acquireVsCodeApi()
const el = (tag, cls, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; n.append(...kids.filter(k => k != null && k !== '')); return n }
const button = (text, cls, f) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = f; return b }
const post = (what, more) => api.postMessage({ do: what, ...more })
const usd = x => x >= 100 ? `$${Math.round(x).toLocaleString('en')}` : x >= 0.01 || !x ? `$${x.toFixed(2)}` : 'under $0.01'
const many = n => n >= 1e9 ? `${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n)
const plural = (n, w) => `${n.toLocaleString('en')} ${w}${n === 1 ? '' : 's'}`
const AGENTS = ['Claude Code', 'Antigravity']
const day = t => { const d = new Date(t * 1000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const nice = d => new Date(d + 'T12:00').toLocaleDateString('en', { weekday: 'short', month: 'short', day: 'numeric' })
// Cột của một ô số: máy, dự án, ngày, agent, model, subagent, lượt, nạp, đọc lại, ra, tìm, giá API, giá nạp, giá đọc lại, cách trả, % giới hạn tuần
const [HOST, NAME, DAY, AGENT, MODEL, SIDE, CALLS, LOAD, READ, OUT, FIND, COST, CLOAD, CREAD, PAY, PCT] = Array(16).keys()

let C = null, scope = '', days = 0, booked = new Set(), all = new Set()
const busy = el('div', 'busy'), oops = el('div', 'oops'), main = el('main')
busy.setAttribute('role', 'status'); oops.setAttribute('role', 'alert'); busy.hidden = oops.hidden = true
document.body.append(busy, oops, main)

const id = p => `${p.host}\n${p.name}`
const go = s => { scope = s; all.clear(); post('scope', { scope }); api.setState({ scope, days }); draw(); scrollTo(0, 0) }
const sum = (rows, k) => rows.reduce((a, r) => a + (r[k] || 0), 0)
const tokens = rows => sum(rows, LOAD) + sum(rows, READ) + sum(rows, OUT)
const by = (rows, k) => { const m = new Map(); for (const r of rows) { const x = m.get(r[k]); if (x) x.push(r); else m.set(r[k], [r]) } return [...m].map(([k, rows]) => ({ k, rows, cost: sum(rows, COST), tokens: tokens(rows) })).sort((a, b) => b.cost - a.cost || b.tokens - a.tokens) }

// Ba cách trả, ba đơn vị: gói là % giới hạn tuần, API key là USD, còn lại chỉ có token. Không cộng khác đơn vị với nhau.
const pct = x => x >= 10 ? `${Math.round(x)}%` : x >= 0.1 ? `${x.toFixed(1)}%` : x > 0 ? 'under 0.1%' : '0%'
const plan = rows => sum(rows, PCT) / C.weeks // kỳ dài hơn một tuần thì là trung bình mỗi tuần
const paid = (rows, ...how) => rows.filter(r => how.includes(r[PAY]))
const rated = () => C.limits.some(l => l.kind === 'weekly')
const keyed = rows => { const a = sum(paid(rows, 'api'), COST), e = sum(paid(rows, 'either'), COST); return e >= 0.01 ? `up to ${usd(a + e)}` : a >= 0.01 ? usd(a) : '' }
const tier = () => C.limits[0]?.tier || C.hosts.find(h => h.tier)?.tier || ''
const each = () => C.weeks > 1 ? ' a week' : ''
const one = (how, cost, p) => how === 'plan' && p != null ? pct(p / C.weeks) : how === 'api' ? usd(cost) : how === 'either' ? `up to ${usd(cost)}` : ''
const clock = t => new Date(t * 1000).toLocaleString('en', { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })

// Đơn vị để vẽ: cách trả chiếm phần lớn
function lead(rows) {
  const p = paid(rows, 'plan'), k = paid(rows, 'api', 'either')
  if (rated() && sum(p, PCT) > 0) return { rows: p, of: r => plan(r), say: pct, name: `% of ${C.weeks > 1 ? 'a' : 'this'} week's limit` }
  if (sum(k, COST) >= 0.01) return { rows: k, of: r => sum(r, COST), say: usd, name: 'USD by API key' }
  return { rows, of: tokens, say: many, name: 'tokens' }
}

function limits() {
  if (!C.limits.length) return ''
  return el('section', 'limits', ...C.limits.map(l => {
    const fill = el('i'), now = el('u'), bar = el('div', 'meter', fill), end = l.pct > 0 && l.pace > 100 ? l.from + (l.to - l.from) * 100 / l.pct : 0
    fill.style.width = `${Math.min(l.pct, 100)}%`; if (l.kind === 'weekly') { now.style.left = `${Math.min((C.at - l.from) / (l.resets - l.from), 1) * 100}%`; now.title = 'How much of the week has passed'; bar.append(now) }
    bar.setAttribute('role', 'meter'); bar.setAttribute('aria-valuenow', String(Math.round(l.pct))); bar.setAttribute('aria-valuemin', '0'); bar.setAttribute('aria-valuemax', '100'); bar.setAttribute('aria-label', `${l.scope} ${l.kind} limit`)
    return el('div', 'limit' + (l.pct >= 90 || end ? ' near' : ''), el('span', '', l.kind === 'weekly' ? l.scope ? `Week, ${l.scope}` : 'Week' : '5 hours'), bar, el('b', 'num', pct(l.pct)),
      el('span', 'soft', `resets ${clock(l.resets)}${end ? `, at this pace it runs out ${clock(end)}` : l.pace ? `, at this pace ${pct(l.pace)} by then` : ''}`))
  }), el('p', 'soft', `${scope ? `These are the limits of your whole account, not of ${scope.split('\n')[1]}. ` : ''}Claude ${tier()}, as Claude Code last saw it ${Math.max(0, Math.round((Date.now() / 1000 - Math.max(...C.limits.map(l => l.to))) / 60))} minutes ago. The mark on a bar is how much of the week has passed.`))
}

const WAYS = { plan: ['On the plan', () => `Claude ${tier()}`], api: ['API key', () => 'Billed per token'], either: ['Plan or API key', () => 'Claude Code recorded both in these sessions, not which paid for which answer'], own: ['Own models', () => 'Local models and your own endpoints, no price'], google: ['Antigravity', () => `${C.google || 'Google sign-in'}. Live quota is shown in Hosts → AI Quotas and iDev Overview`] }
function ways(rows) {
  const got = by(rows, PAY)
  return el('section', '', el('h2', '', 'How it is paid'), grid(['', '', { t: 'Used', num: true }, { t: 'Tokens', num: true }, { t: 'New', num: true, title: 'Read for the first time' }, { t: 'Reread', num: true, title: 'Read again from the cache' }, { t: 'Written', num: true }],
    Object.keys(WAYS).map(k => got.find(g => g.k === k)).filter(Boolean).map(g => [el('b', '', WAYS[g.k][0]), el('span', 'soft', WAYS[g.k][1]()), g.k === 'plan' ? rated() ? pct(plan(g.rows)) + each() : 'not known' : one(g.k, g.cost) || '', many(g.tokens), many(sum(g.rows, LOAD)), many(sum(g.rows, READ)), many(sum(g.rows, OUT))])))
}

function chart(rows) {
  const u = lead(rows), byDay = new Map(by(rows, DAY).map(d => [d.k, d])), end = day(C.at), names = []
  for (let t = C.since + (C.days ? 43200 : 0); names.at(-1) !== end && names.length < 400; t += 86400) { const d = day(Math.min(t, C.at)); if (d !== names.at(-1)) names.push(d) }
  const val = d => d ? u.of(d.rows.filter(r => u.rows.includes(r))) * (u.of === tokens || u.say === usd ? 1 : C.weeks) : 0, vals = names.map(n => val(byDay.get(n))), top = Math.max(...vals, 1e-9)
  const read = el('p', 'soft read'), box = el('div', 'days'), rest = `The most in one day: ${u.say(top)}`
  box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Use per day')
  names.forEach((n, i) => {
    const d = byDay.get(n), bar = el('i'), col = el('button', 'day', bar); col.type = 'button'; bar.style.height = vals[i] ? `max(2px, ${vals[i] / top * 100}%)` : '0'
    const most = d && (scope ? by(d.rows, MODEL)[0].k : by(d.rows, NAME)[0].k), say = `${nice(n)}: ${u.say(vals[i])}${d ? `, ${many(d.tokens)} tokens, mostly ${most}` : ''}`
    col.setAttribute('aria-label', say); col.onmouseenter = col.onfocus = () => { read.textContent = say }; box.append(col)
  })
  box.onmouseleave = () => { read.textContent = rest }; read.textContent = rest
  return el('section', '', el('h2', '', `Per day, ${u.name.replace("this week's", "a week's")}`), box, el('div', 'ends', el('span', 'soft', nice(names[0])), read, el('span', 'soft', nice(names.at(-1)))))
}

function parts(rows) {
  const u = lead(rows), mine = u.rows, total = sum(mine, COST); if (!(total > 0)) return ''
  const load = sum(mine, CLOAD), read = sum(mine, CREAD), side = sum(mine.filter(r => r[SIDE]), COST), whole = u.of(mine), say = v => u.say(whole * v / total)
  const row = (name, v, t, why) => { const b = el('i'); b.style.width = `${Math.max(v / total * 100, 0.5)}%`; return el('div', 'part', el('span', '', name), el('span', 'bar1', b), el('span', 'num', say(v)), el('span', 'num soft', many(t)), el('span', 'soft', why)) }
  return el('section', '', el('h2', '', 'What it goes to'), row('Loading context', load, sum(mine, LOAD), 'Text a model reads for the first time, and saving it in the cache'), row('Rereading context', read, sum(mine, READ), 'The conversation so far, read again from the cache at every step'), row('Answers', Math.max(total - load - read, 0), sum(mine, OUT), 'Thinking, text, code and web searches'),
    side / total >= 0.01 ? el('p', 'soft', `Subagents did ${say(side)} of this.`) : '')
}

function finding(f) {
  const can = booked.has(`${f.host}\n${f.project}`), titles = f.sessions.map(s => C.sessions.find(x => x.id === s && x.host === f.host)?.title).filter(Boolean).slice(0, 3)
  return el('li', '', el('div', 'save', el('b', '', one(f.pay, f.save, f.plan).replace('up to ', '')), el('span', 'soft', 'up to')), el('div', '', el('div', 'say1', f.say, scope ? '' : button(`${f.project}, ${f.host}`, 'link', () => go(`${f.host}\n${f.project}`))), el('p', '', f.fix),
    titles.length ? el('p', 'soft', `Mostly in: ${titles.join('; ')}${f.in > titles.length ? ` and ${f.in - titles.length} more` : ''}`) : '',
    can ? button('Add to Plan', 'small', () => post('plan', { host: f.host, name: f.project, text: `Reduce AI use: ${f.say}. ${f.fix}` })) : ''))
}

const grid = (heads, rows) => el('div', 'wide', el('table', '', el('thead', '', el('tr', '', ...heads.map(h => { const x = el('th', h.num ? 'num' : '', h.t ?? h); if (h.title) x.title = h.title; return x }))), el('tbody', '', ...rows.map(r => el('tr', '', ...r.map((c, n) => el('td', heads[n].num ? 'num' : '', c)))))))
function table(name, heads, rows, key, most = 10) {
  if (!rows.length) return ''
  // Cột không có số nào thì bỏ, ví dụ API key khi mọi thứ đều nằm trong gói
  const keep = heads.map((h, n) => !h.num || rows.some(r => r[n] !== '')), some = all.has(key) ? rows : rows.slice(0, most)
  return el('section', '', el('h2', '', name), grid(heads.filter((_, n) => keep[n]), some.map(r => r.filter((_, n) => keep[n]))), rows.length > some.length ? button(`Show all ${rows.length}`, 'quiet', () => { all.add(key); draw() }) : '')
}
const PLAN = { t: 'Of the plan', num: true, title: "Share of a week's limit, an estimate" }, KEY = { t: 'API key', num: true }, TOKENS = { t: 'Tokens', num: true }
const share = rows => { const p = plan(paid(rows, 'plan')); return rated() && p > 0 ? pct(p) : '' }

function head(rows) {
  const p = plan(paid(rows, 'plan')), k = keyed(rows), week = C.limits.find(l => l.kind === 'weekly' && !l.scope)
  if (rated() && p > 0) return C.weeks > 1 ? `About ${pct(p)} of a week's limit, each week` : scope ? `About ${pct(p)} of this week's limit` : `${pct(week.pct)} of this week's limit used`
  return k ? `${k} by API key`.replace(/^u/, 'U') : `${many(tokens(rows))} tokens`
}

function draw() {
  if (!C) return
  if (scope && !C.projects.some(p => id(p) === scope)) scope = ''
  const mine = r => !scope || `${r[HOST]}\n${r[NAME]}` === scope, rows = C.cells.filter(mine), total = sum(rows, COST), here = C.projects.find(p => id(p) === scope), was = scope ? here.past : C.past, k = keyed(rows), used = by(rows, HOST)
  const more = C.full && was > 1 ? Math.round((total / was - 1) * 100) : 0, before = C.days ? `the ${C.days} days before` : 'the same time before it'
  const pick = el('select', ''); pick.setAttribute('aria-label', 'Project'); pick.append(new Option('All projects', '')); for (const h of C.hosts) { const g = el('optgroup'); g.label = h.name; for (const p of C.projects.filter(p => p.host === h.name)) g.append(new Option(p.name, id(p))); if (g.children.length) pick.append(g) }
  pick.value = scope; pick.onchange = () => go(pick.value)
  const span = el('div', 'row', ...[[0, 'This week'], [30, '30 days'], [90, '90 days']].map(([d, name]) => { const b = button(name, 'chip', () => { days = d; api.setState({ scope, days }); post('days', { days: d }) }); b.setAttribute('aria-pressed', String(d === days)); return b }))
  const finds = C.findings.filter(f => (!scope || `${f.host}\n${f.project}` === scope) && f.save >= Math.max(0.5, total * 0.005) && one(f.pay, f.save, f.plan)), waste = finds.filter(f => f.class === 'waste'), choice = finds.filter(f => f.class !== 'waste')
  const list = (name, why, some, key) => some.length ? el('section', '', el('h2', '', name), el('p', 'soft', why), el('ul', 'finds', ...(all.has(key) ? some : some.slice(0, 6)).map(finding)), some.length > 6 && !all.has(key) ? button(`Show all ${some.length}`, 'quiet', () => { all.add(key); draw() }) : '') : ''
  const week = C.limits.find(l => l.kind === 'weekly' && !l.scope), room = week?.pace && week.pace < 85 ? ` You are on course to end this week at ${pct(week.pace)}, so this makes room for more work rather than avoiding a stop.` : ''
  const late = C.hosts.filter(h => h.oldest && h.oldest > C.since + 2 * 86400), pro = new Map(), cell = r => `${r[HOST]}\n${r[NAME]}`
  for (const r of rows) { const x = pro.get(cell(r)); if (x) x.push(r); else pro.set(cell(r), [r]) }
  main.replaceChildren(
    el('header', '', el('div', '', el('div', 'row', pick, span), el('h1', '', head(rows)), el('p', 'lead', [k && rated() ? `${k} by API key` : '', `${many(tokens(rows))} tokens`, Math.abs(more) >= 3 ? `${more > 300 ? `${Math.round(total / was)} times` : `${Math.abs(more)}% ${more > 0 ? 'more' : 'less'}`} ${more > 300 ? 'as much as' : 'than'} ${before}` : ''].filter(Boolean).join(', ').replace(/^u/, 'U') + '.')),
      el('div', 'row', scope && booked.has(scope) ? button('Have an AI Find the Causes', 'main', () => post('ask', { host: here.host, name: here.name })) : '', button('Refresh', '', () => post('refresh')))),
    limits(),
    ...(used.length ? [ways(rows), chart(rows), parts(rows),
      list('Where to use less', `Used without getting more for it. Each is an upper estimate, and they overlap, so do not add them up.${room}`, waste, 'waste'),
      list('Worth weighing', 'Lighter ways to get the work done. Compare the quality before you switch.', choice, 'choice'),
      finds.length ? '' : el('section', '', el('h2', '', 'Where to use less'), el('p', 'soft', 'Nothing stands out.')),
      scope ? '' : table('Projects', ['Project', 'Share', 'Host', PLAN, KEY, TOKENS], (() => {
        const list = C.projects.filter(p => pro.has(id(p)))
        const maxTok = Math.max(...list.map(p => p.tokens), 1)
        return list.map(p => { const b = el('i'); b.style.width = `${Math.max(p.tokens / maxTok * 100, 1)}%`; return [button(p.name, 'link', () => go(id(p))), el('span', 'bar1', b), p.host, share(pro.get(id(p))), keyed(pro.get(id(p))), many(p.tokens)] })
      })(), 'projects', 12),
      table('Models', ['Model', 'Share', 'Agent', PLAN, KEY, TOKENS, { t: 'Written', num: true }, { t: 'Calls', num: true }], (() => {
        const list = by(rows, MODEL)
        const maxTok = Math.max(...list.map(m => m.tokens), 1)
        return list.map(m => { const b = el('i'); b.style.width = `${Math.max(m.tokens / maxTok * 100, 1)}%`; return [m.k, el('span', 'bar1', b), AGENTS[m.rows[0][AGENT]], share(m.rows), keyed(m.rows), many(m.tokens), many(sum(m.rows, OUT)), sum(m.rows, CALLS).toLocaleString('en')] })
      })(), 'models'),
      table('Sessions that used the most', ['Session', ...(scope ? [] : ['Project']), 'Model', PLAN, KEY, TOKENS, { t: 'Fullest', num: true, title: 'The most context it carried at once' }, { t: 'Calls', num: true }], C.sessions.filter(s => !scope || `${s.host}\n${s.project}` === scope).map(s => [el('span', '', s.title || 'Untitled', el('span', 'soft', ` ${nice(day(s.to))}`)), ...(scope ? [] : [`${s.project}, ${s.host}`]), s.model, s.pay === 'plan' && rated() ? one('plan', 0, s.plan || 0) : '', ['api', 'either'].includes(s.pay) ? one(s.pay, s.cost) : '', many(s.tokens), many(s.peak), s.calls.toLocaleString('en')]), 'sessions')] : [el('p', '', 'Neither agent recorded any use here in this time.')]),
    el('section', 'soft', el('h2', '', 'How this is counted'), el('p', '', 'Tokens come from the history Claude Code and Antigravity keep on each host. Nothing leaves your machines, and a session copied between hosts counts once.'),
      rated() ? el('p', '', "The limits are measured by Claude. A project's share is an estimate: Anthropic does not publish what a token takes from a limit, so the measured use is divided by the API price of each project's tokens. Chats in the Claude apps count toward the same limit and end up in these shares.") : '',
      C.guess ? el('p', '', "Weeks before iDev began recording the limit are converted at this week's rate. Limits change, so treat them as rough.") : '',
      C.hosts.some(h => h.unsure) ? el('p', '', 'Older sessions do not say how they were paid. They count as on the plan on a host signed in to one.') : '',
      el('p', '', `USD are the published API prices of ${C.priced}.`), rows.some(r => r[AGENT]) ? el('p', '', 'Antigravity does not record when each step ran, so its use is dated by the last time the conversation was open.') : '',
      C.off.length ? el('p', 'warn1', `Not included, could not be reached: ${C.off.join(', ')}. Shares of the other projects look larger than they are.`) : '', late.length ? el('p', '', `History starts later on ${late.map(h => `${h.name} (${nice(day(h.oldest))})`).join(', ')}.`) : ''))
}

window.addEventListener('message', ({ data: m }) => {
  if (m.ev === 'busy') { busy.textContent = m.text; busy.hidden = !m.text; if (m.text) oops.hidden = true }
  else if (m.ev === 'oops') { oops.textContent = m.text; oops.hidden = false; if (!C) main.replaceChildren(button('Try Again', '', () => post('refresh'))) }
  else if (m.ev === 'cost') { oops.hidden = !m.missing?.length; oops.textContent = oops.hidden ? '' : `${m.missing.join(' and ')} ${m.missing.length > 1 ? 'are' : 'is'} not connected, so what is there is missing here. It is added once connected.`; const at = document.scrollingElement.scrollTop, same = scope === m.scope && days === m.days; C = m.cost; days = m.days; scope = m.scope; booked = new Set(m.booked); api.setState({ scope, days }); draw(); if (same) document.scrollingElement.scrollTop = at }
})
post('ready')
