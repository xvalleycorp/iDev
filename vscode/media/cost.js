// Trang Cost. Tên dự án và phiên tới từ máy khác nên chỉ đưa vào DOM bằng textContent.
const api = acquireVsCodeApi(), { tr, trn, plural, heard } = L10N
const el = (tag, cls, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; n.append(...kids.filter(k => k != null && k !== '')); return n }
const button = (text, cls, f) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = f; return b }
const post = (what, more) => api.postMessage({ do: what, ...more })
const usd = x => x >= 100 ? `$${Math.round(x).toLocaleString(L10N.locale())}` : x >= 0.01 || !x ? `$${x.toFixed(2)}` : tr('under $0.01')
const many = n => n >= 1e9 ? `${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n)
const AGENTS = ['Claude Code', 'Antigravity', 'Codex']
const day = t => { const d = new Date(t * 1000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const nice = d => new Date(d + 'T12:00').toLocaleDateString(L10N.locale(), { weekday: 'short', month: 'short', day: 'numeric' })
// Cột của một ô số: máy, dự án, ngày, agent, model, subagent, lượt, nạp, đọc lại, ra, tìm, giá API, giá nạp, giá đọc lại, cách trả, % giới hạn tuần
const [HOST, NAME, DAY, AGENT, MODEL, SIDE, CALLS, LOAD, READ, OUT, FIND, COST, CLOAD, CREAD, PAY, PCT] = Array(16).keys()

let C = null, scope = '', days = 0, lens = '', booked = new Set(), all = new Set()
const loads = new Map(), flipping = new Set() // dự án -> những gì phiên của nó nạp sẵn; dự án đang chờ tắt hay bật
const busy = el('div', 'busy'), oops = el('div', 'oops'), main = el('main')
busy.setAttribute('role', 'status'); oops.setAttribute('role', 'alert'); busy.hidden = oops.hidden = true
document.body.append(busy, oops, main)

const id = p => `${p.host}\n${p.name}`
const go = s => { scope = s; all.clear(); post('scope', { scope }); api.setState({ scope, days }); draw(); scrollTo(0, 0) }
const sum = (rows, k) => rows.reduce((a, r) => a + (r[k] || 0), 0)
const tokens = rows => sum(rows, LOAD) + sum(rows, READ) + sum(rows, OUT)
const by = (rows, k) => { const m = new Map(); for (const r of rows) { const x = m.get(r[k]); if (x) x.push(r); else m.set(r[k], [r]) } return [...m].map(([k, rows]) => ({ k, rows, cost: sum(rows, COST), tokens: tokens(rows) })).sort((a, b) => b.cost - a.cost || b.tokens - a.tokens) }

// Ba cách trả, ba đơn vị: gói là % giới hạn tuần, API key là USD, còn lại chỉ có token. Không cộng khác đơn vị với nhau.
const pct = x => x >= 10 ? `${Math.round(x)}%` : x >= 0.1 ? `${x.toFixed(1)}%` : x > 0 ? tr('under 0.1%') : '0%'
const plan = (rows, how) => sum(paid(rows, how), PCT) / C.weeks // kỳ dài hơn một tuần thì là trung bình mỗi tuần
const paid = (rows, ...how) => rows.filter(r => how.includes(r[PAY]))
// Mỗi gói của mỗi hãng là một giới hạn tuần riêng. Mọi chỗ dưới đây đi qua danh sách này, không hãng nào có đường riêng.
const brand = how => C.plans[how].name
const rated = how => C.limits.some(l => l.pay === how && l.kind === 'weekly')
const live = rows => Object.keys(C.plans).filter(how => rated(how) && plan(rows, how) > 0)
const main1 = how => C.limits.find(l => l.pay === how && l.kind === 'weekly' && !l.scope)
const keyed = rows => { const a = sum(paid(rows, 'api'), COST), e = sum(paid(rows, 'either'), COST); return e >= 0.01 ? tr('up to {0}', usd(a + e)) : a >= 0.01 ? usd(a) : '' }
const tier = how => C.limits.find(l => l.pay === how)?.tier || (how === 'plan' ? C.hosts.find(h => h.tier)?.tier : '') || ''
const each = () => C.weeks > 1 ? tr(' a week') : ''
const one = (how, cost, p) => C.plans[how] && p != null ? pct(p / C.weeks) : how === 'api' ? usd(cost) : how === 'either' ? tr('up to {0}', usd(cost)) : ''
const clock = t => new Date(t * 1000).toLocaleString(L10N.locale(), { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })

// Đơn vị để vẽ. Không cộng được nhiều gói với nhau nên vẽ một gói mỗi lần: gói dùng nhiều nhất, hay cái chủ chọn.
function units(rows) {
  const k = paid(rows, 'api', 'either')
  const all = live(rows).sort((a, b) => plan(rows, b) - plan(rows, a)).map(how => ({ key: how, chip: brand(how), rows: paid(rows, how), of: r => plan(r, how), times: C.weeks, say: pct, name: tr("% of a week's {0} limit", brand(how)) }))
  if (sum(k, COST) >= 0.01) all.push({ key: 'api', chip: tr('API key'), rows: k, of: r => sum(r, COST), times: 1, say: usd, name: tr('USD by API key') })
  return all.length ? all : [{ key: '', rows, of: tokens, times: 1, say: many, name: tr('tokens') }]
}
const lead = rows => { const all = units(rows); return all.find(u => u.key === lens) || all[0] }
function lenses(rows) {
  const all = units(rows), now = lead(rows)
  return all.length < 2 ? '' : el('div', 'row lens', ...all.map(u => { const b = button(u.chip, 'chip', () => { lens = u.key; const at = document.scrollingElement.scrollTop; draw(); document.scrollingElement.scrollTop = at }); b.setAttribute('aria-pressed', String(u.key === now.key)); return b }))
}

function limits() {
  if (!C.limits.length) return ''
  const groups = new Map(); for (const l of C.limits) groups.set(l.pay, [...groups.get(l.pay) || [], l])
  const row = (l, title) => {
    const fill = el('i'), now = el('u'), bar = el('div', 'meter', fill), end = l.pct > 0 && l.pct < 100 && l.pace > 100 ? l.from + (l.to - l.from) * 100 / l.pct : 0
    fill.style.width = `${Math.min(l.pct, 100)}%`; if (l.kind === 'weekly' && !l.idle) { now.style.left = `${Math.min((C.at - l.from) / (l.resets - l.from), 1) * 100}%`; now.title = tr('How much of the week has passed'); bar.append(now) }
    const what = l.kind === 'weekly' ? l.scope ? tr('Week, {0}', l.scope) : tr('Week') : tr('5 hours')
    bar.setAttribute('role', 'meter'); bar.setAttribute('aria-valuenow', String(Math.round(l.pct))); bar.setAttribute('aria-valuemin', '0'); bar.setAttribute('aria-valuemax', '100'); bar.setAttribute('aria-label', `${title}, ${what}`)
    return el('div', 'limit' + (l.pct >= 90 || end ? ' near' : ''), el('span', '', what), bar, el('b', 'num', pct(l.pct)),
      el('span', 'soft', l.idle ? tr('starts with the next use') : tr('resets {0}{1}', clock(l.resets), end ? tr(', at this pace it runs out {0}', clock(end)) : l.pace && l.pct < 100 ? tr(', at this pace {0} by then', pct(l.pace)) : '')))
  }
  return el('section', 'limits', ...[...groups.values()].flatMap(ls => {
    const title = [ls[0].agent, ls[0].pool].filter(Boolean).join(', '), seen = Math.max(0, Math.round((Date.now() / 1000 - Math.max(...ls.map(l => l.to))) / 60))
    return [el('h3', '', title, el('span', 'soft', ` ${[ls[0].tier, tr('seen {0} min ago', seen)].filter(Boolean).join(' · ')}`)), ...ls.map(l => row(l, title))]
  }), el('p', 'soft', tr('{0}The mark on a bar is how much of the week has passed. Every plan has its own week, so their limits are never added up.', scope ? tr('These are the limits of your whole account, not of {0}. ', scope.split('\n')[1]) : '')))
}

const WAYS = { api: [tr('API key'), () => tr('Billed per token')], either: [tr('Plan or API key'), () => tr('Claude Code recorded both in these sessions, not which paid for which answer')], own: [tr('Own models'), () => tr('Local models and your own endpoints, no price')] }
const way = k => WAYS[k] ? [WAYS[k][0], WAYS[k][1]()] : [brand(k), [C.plans[k].agent, tier(k)].filter(Boolean).join(', ')]
function ways(rows) {
  const got = by(rows, PAY)
  return el('section', '', el('h2', '', tr('How it is paid')), grid(['', '', { t: tr('Used'), num: true }, { t: tr('Tokens'), num: true }, { t: tr('New'), num: true, title: tr('Read for the first time') }, { t: tr('Reread'), num: true, title: tr('Read again from the cache') }, { t: tr('Written'), num: true }],
    [...Object.keys(C.plans), ...Object.keys(WAYS)].map(k => got.find(g => g.k === k)).filter(Boolean).map(g => [el('b', '', way(g.k)[0]), el('span', 'soft', way(g.k)[1]), C.plans[g.k] ? rated(g.k) ? pct(plan(g.rows, g.k)) + each() : tr('not known') : one(g.k, g.cost) || '', many(g.tokens), many(sum(g.rows, LOAD)), many(sum(g.rows, READ)), many(sum(g.rows, OUT))])))
}

function chart(rows) {
  const u = lead(rows), byDay = new Map(by(u.rows, DAY).map(d => [d.k, d])), end = day(C.at), names = []
  for (let t = C.since + (C.days ? 43200 : 0); names.at(-1) !== end && names.length < 400; t += 86400) { const d = day(Math.min(t, C.at)); if (d !== names.at(-1)) names.push(d) }
  const val = d => d ? u.of(d.rows) * u.times : 0, vals = names.map(n => val(byDay.get(n))), top = Math.max(...vals, 1e-9)
  const read = el('p', 'soft read'), box = el('div', 'days'), rest = tr('The most in one day: {0}', u.say(top))
  box.setAttribute('role', 'group'); box.setAttribute('aria-label', tr('Use per day'))
  names.forEach((n, i) => {
    const d = byDay.get(n), bar = el('i'), col = el('button', 'day', bar); col.type = 'button'; bar.style.height = vals[i] ? `max(2px, ${vals[i] / top * 100}%)` : '0'
    const most = d && (scope ? by(d.rows, MODEL)[0].k : by(d.rows, NAME)[0].k), say = `${nice(n)}: ${u.say(vals[i])}${d ? tr(', {0} tokens, mostly {1}', many(d.tokens), most) : ''}`
    col.setAttribute('aria-label', say); col.onmouseenter = col.onfocus = () => { read.textContent = say }; box.append(col)
  })
  box.onmouseleave = () => { read.textContent = rest }; read.textContent = rest
  return el('section', '', el('h2', '', tr('Per day, {0}', u.name)), lenses(rows), box, el('div', 'ends', el('span', 'soft', nice(names[0])), read, el('span', 'soft', nice(names.at(-1)))))
}

function parts(rows) {
  const u = lead(rows), mine = u.rows, total = sum(mine, COST); if (!(total > 0)) return ''
  const load = sum(mine, CLOAD), read = sum(mine, CREAD), side = sum(mine.filter(r => r[SIDE]), COST), whole = u.of(mine), say = v => u.say(whole * v / total)
  const row = (name, v, t, why) => { const b = el('i'); b.style.width = `${Math.max(v / total * 100, 0.5)}%`; return el('div', 'part', el('span', '', name), el('span', 'bar1', b), el('span', 'num', say(v)), el('span', 'num soft', many(t)), el('span', 'soft', why)) }
  return el('section', '', el('h2', '', tr('What it goes to')), lenses(rows), row(tr('Loading context'), load, sum(mine, LOAD), tr('Text a model reads for the first time, and saving it in the cache')), row(tr('Rereading context'), read, sum(mine, READ), tr('The conversation so far, read again from the cache at every step')), row(tr('Answers'), Math.max(total - load - read, 0), sum(mine, OUT), tr('Thinking, text, code and web searches')),
    side / total >= 0.01 ? el('p', 'soft', tr('Subagents did {0} of this.', say(side))) : '')
}

function finding(f) {
  const can = booked.has(`${f.host}\n${f.project}`), titles = f.sessions.map(s => C.sessions.find(x => x.id === s && x.host === f.host)?.title).filter(Boolean).slice(0, 3)
  return el('li', '', el('div', 'save', C.plans[f.pay] ? el('span', 'soft', brand(f.pay)) : '', el('b', '', one(f.pay === 'either' ? 'api' : f.pay, f.save, f.plan)), el('span', 'soft', tr('up to'))), el('div', '', el('div', 'say1', heard(f.say), scope ? '' : button(`${f.project}, ${f.host}`, 'link', () => go(`${f.host}\n${f.project}`))), el('p', '', heard(f.fix)),
    titles.length ? el('p', 'soft', tr('Mostly in: {0}{1}', titles.join('; '), f.in > titles.length ? tr(' and {0} more', f.in - titles.length) : '')) : '',
    can ? button(tr('Add to Plan'), 'small', () => post('plan', { host: f.host, name: f.project, text: `Reduce AI use: ${f.say}. ${f.fix}` })) : ''))
}

const FROM = { plugin: 'Plugin', mcp: 'MCP server', user: tr('Your skills on this host'), account: tr('Your claude.ai account'), project: tr('This project'), builtin: 'Claude Code' }
function flip(ids, on) { const [host, name] = scope.split('\n'); flipping.add(scope); post('switch', { host, name, ids, on }); draw() }
function extras(at) {
  if (!booked.has(scope)) return ''
  const x = loads.get(scope), wait = flipping.has(scope), title = el('h2', '', tr('What sessions open with'))
  if (!x) { loads.set(scope, {}); post('extras', { host: at.host, name: at.name }) }
  if (!x?.got) return el('section', '', title, el('p', 'soft', x?.wrong || tr('Reading what the last sessions loaded…')))
  const g = x.got, can = g.items.filter(i => i.suggest), some = all.has('extras') ? g.items : g.items.filter(i => i.suggest || i.off || i.tokens >= 500)
  if (!g.items.length) return ''
  const row = i => {
    const box = el('input', ''); box.type = 'checkbox'; box.checked = !i.off; box.disabled = wait || i.off && !i.here; box.setAttribute('aria-label', tr('Load {0} in new sessions', i.name)); box.onchange = () => flip([i.id], box.checked)
    if (i.off && !i.here) box.title = tr('Turned off in the settings of this host or in the shared settings of the project. Change it there.')
    return [box, el('span', '', i.name.replace(/^anthropic-skills:/, '').split('@')[0], i.parts.length ? el('span', 'soft', ' ' + trn(i.parts.length, '{0} skill|{0} skills')) : ''), el('span', 'soft', FROM[i.source]), i.uses ? nice(day(i.last)) : el('span', 'soft', tr('not used')), i.tokens ? i.tokens.toLocaleString(L10N.locale()) : '?']
  }
  return el('section', 'extras', title, el('p', '', L10N.first([g.opens ? tr('Claude Code sessions here open with about {0} tokens before any work.', many(g.opens)) : '',
    can.length ? tr('About {0} of them are skills, plugins and MCP servers that were not used here in {1} days: {2} of what Claude Code used in this project.', many(g.tokens), g.days, pct(g.share * 100)) : g.enough ? tr('Nothing heavy among them goes unused.') : trn(g.sessions, '{0} session in {1} days is too few to tell what is not needed.|{0} sessions in {1} days are too few to tell what is not needed.', g.days)].filter(Boolean).join(' '))),
    x.wrong ? el('p', 'warn1', x.wrong) : '', can.length ? (b => { b.disabled = wait; return b })(button(tr('Turn Off What Is Not Used'), '', () => flip(can.map(i => i.id), false))) : '',
    grid([tr('Load'), tr('Name'), tr('From'), tr('Last used'), { t: tr('Tokens'), num: true }], some.map(row)), some.length < g.items.length ? button(tr('Show all {0}', g.items.length), 'quiet', () => { all.add('extras'); draw() }) : '',
    el('p', 'soft', tr('This counts for this project on this host only, from the next session on, and nothing is uninstalled. You can still start a skill that is off by typing / and its name. A plugin or MCP server that is off is not available here until you turn it on.')))
}

const grid = (heads, rows) => el('div', 'wide', el('table', '', el('thead', '', el('tr', '', ...heads.map(h => { const x = el('th', h.num ? 'num' : '', h.t ?? h); if (h.title) x.title = h.title; return x }))), el('tbody', '', ...rows.map(r => el('tr', '', ...r.map((c, n) => el('td', heads[n].num ? 'num' : '', c)))))))
function table(name, heads, rows, key, most = 10) {
  if (!rows.length) return ''
  // Cột không có số nào thì bỏ, ví dụ API key khi mọi thứ đều nằm trong gói
  const keep = heads.map((h, n) => !h.num || rows.some(r => r[n] !== '')), some = all.has(key) ? rows : rows.slice(0, most)
  return el('section', '', el('h2', '', name), grid(heads.filter((_, n) => keep[n]), some.map(r => r.filter((_, n) => keep[n]))), rows.length > some.length ? button(tr('Show all {0}', rows.length), 'quiet', () => { all.add(key); draw() }) : '')
}
const KEY = { t: tr('API key'), num: true }, TOKENS = { t: tr('Tokens'), num: true }
const PLANS = () => Object.keys(C.plans).filter(rated).map(how => ({ t: brand(how), num: true, title: tr("Share of a week's limit, an estimate") })) // cột trống thì table() bỏ
const shares = rows => Object.keys(C.plans).filter(rated).map(how => { const p = plan(rows, how); return p > 0 ? pct(p) : '' })

function head(rows) {
  const k = keyed(rows), on = live(rows), whole = !scope && C.weeks <= 1
  const each = (whole ? Object.keys(C.plans).filter(how => main1(how) && (main1(how).pct > 0 || on.includes(how))) : on).map(how => `${brand(how)}\u00a0${pct(whole ? main1(how)?.pct ?? plan(rows, how) : plan(rows, how))}`).join(', ')
  if (each) return whole ? tr("This week's limits used: {0}", each) : C.weeks > 1 ? tr("Share of each week's limits, about: {0}", each) : tr("Share of this week's limits, about: {0}", each)
  return k ? L10N.first(tr('{0} by API key', k)) : tr('{0} tokens', many(tokens(rows)))
}

function draw() {
  if (!C) return
  if (scope && !C.projects.some(p => id(p) === scope)) scope = ''
  const mine = r => !scope || `${r[HOST]}\n${r[NAME]}` === scope, rows = C.cells.filter(mine), total = sum(rows, COST), here = C.projects.find(p => id(p) === scope), was = scope ? here.past : C.past, k = keyed(rows), used = by(rows, HOST)
  const more = C.full && was > 1 ? Math.round((total / was - 1) * 100) : 0, before = C.days ? tr('the {0} days before', C.days) : tr('the same time before it')
  const pick = el('select', ''); pick.setAttribute('aria-label', tr('Project')); pick.append(new Option(tr('All projects'), '')); for (const h of C.hosts) { const g = el('optgroup'); g.label = h.name; for (const p of C.projects.filter(p => p.host === h.name)) g.append(new Option(p.name, id(p))); if (g.children.length) pick.append(g) }
  pick.value = scope; pick.onchange = () => go(pick.value)
  const span = el('div', 'row', ...[[0, tr('This week')], [30, tr('30 days')], [90, tr('90 days')]].map(([d, name]) => { const b = button(name, 'chip', () => { days = d; api.setState({ scope, days }); post('days', { days: d }) }); b.setAttribute('aria-pressed', String(d === days)); return b }))
  const finds = C.findings.filter(f => (!scope || `${f.host}\n${f.project}` === scope) && f.save >= Math.max(0.5, total * 0.005) && one(f.pay, f.save, f.plan)), waste = finds.filter(f => f.class === 'waste'), choice = finds.filter(f => f.class !== 'waste')
  const list = (name, why, some, key) => some.length ? el('section', '', el('h2', '', name), el('p', 'soft', why), el('ul', 'finds', ...(all.has(key) ? some : some.slice(0, 6)).map(finding)), some.length > 6 && !all.has(key) ? button(tr('Show all {0}', some.length), 'quiet', () => { all.add(key); draw() }) : '') : ''
  const weekly = [...new Set(waste.map(f => f.pay))].filter(how => C.plans[how] && main1(how)).map(how => [how, main1(how).pace]), room = weekly.length && weekly.every(([, p]) => p && p < 85) ? tr(' You are on course to end this week at {0}, so this makes room for more work rather than avoiding a stop.', weekly.map(([how, p]) => `${brand(how)} ${pct(p)}`).join(', ')) : ''
  const late = C.hosts.filter(h => h.oldest && h.oldest > C.since + 2 * 86400), pro = new Map(), cell = r => `${r[HOST]}\n${r[NAME]}`
  for (const r of rows) { const x = pro.get(cell(r)); if (x) x.push(r); else pro.set(cell(r), [r]) }
  main.replaceChildren(
    el('header', '', el('div', '', el('div', 'row', pick, span), el('h1', '', head(rows)), el('p', 'lead', L10N.first([k && live(rows).length ? tr('{0} by API key', k) : '', tr('{0} tokens', many(tokens(rows))), Math.abs(more) >= 3 ? more > 300 ? tr('{0} times as much as {1}', Math.round(total / was), before) : more > 0 ? tr('{0}% more than {1}', more, before) : tr('{0}% less than {1}', -more, before) : ''].filter(Boolean).join(', ')) + '.')),
      el('div', 'row', scope && booked.has(scope) ? button(tr('Have an AI Find the Causes'), 'main', () => post('ask', { host: here.host, name: here.name })) : '', button(tr('Refresh'), '', () => { loads.clear(); post('refresh') }))),
    limits(),
    ...(used.length ? [ways(rows), chart(rows), parts(rows),
      list(tr('Where to use less'), tr('Used without getting more for it. Each is an upper estimate, and they overlap, so do not add them up.{0}', room), waste, 'waste'),
      scope ? extras(here) : '',
      list(tr('Worth weighing'), tr('Lighter ways to get the work done. Compare the quality before you switch.'), choice, 'choice'),
      finds.length ? '' : el('section', '', el('h2', '', tr('Where to use less')), el('p', 'soft', tr('Nothing stands out.'))),
      scope ? '' : table(tr('Projects'), [tr('Project'), tr('Share'), tr('Host'), ...PLANS(), KEY, TOKENS], (() => {
        const list = C.projects.filter(p => pro.has(id(p)))
        const maxTok = Math.max(...list.map(p => p.tokens), 1)
        return list.map(p => { const b = el('i'); b.style.width = `${Math.max(p.tokens / maxTok * 100, 1)}%`; return [button(p.name, 'link', () => go(id(p))), el('span', 'bar1', b), p.host, ...shares(pro.get(id(p))), keyed(pro.get(id(p))), many(p.tokens)] })
      })(), 'projects', 12),
      table(tr('Models'), [tr('Model'), tr('Share'), tr('Agent'), ...PLANS(), KEY, TOKENS, { t: tr('Written'), num: true }, { t: tr('Calls'), num: true }], (() => {
        const list = by(rows, MODEL)
        const maxTok = Math.max(...list.map(m => m.tokens), 1)
        return list.map(m => { const b = el('i'); b.style.width = `${Math.max(m.tokens / maxTok * 100, 1)}%`; return [m.k, el('span', 'bar1', b), L10N.list([...new Set(m.rows.map(r => AGENTS[r[AGENT]]))]), ...shares(m.rows), keyed(m.rows), many(m.tokens), many(sum(m.rows, OUT)), sum(m.rows, CALLS).toLocaleString(L10N.locale())] })
      })(), 'models'),
      table(tr('Sessions that used the most'), [tr('Session'), ...(scope ? [] : [tr('Project')]), tr('Model'), ...PLANS(), KEY, TOKENS, { t: tr('Fullest'), num: true, title: tr('The most context it carried at once') }, { t: tr('Calls'), num: true }], C.sessions.filter(s => !scope || `${s.host}\n${s.project}` === scope).map(s => [el('span', '', s.title || tr('Untitled'), el('span', 'soft', ` ${nice(day(s.to))}`)), ...(scope ? [] : [`${s.project}, ${s.host}`]), s.model, ...Object.keys(C.plans).filter(rated).map(how => s.pay === how ? one(how, 0, s.plan || 0) : ''), ['api', 'either'].includes(s.pay) ? one(s.pay, s.cost) : '', many(s.tokens), many(s.peak), s.calls.toLocaleString(L10N.locale())]), 'sessions')] : [el('p', '', tr('No agent recorded any use here in this time.'))]),
    el('section', 'soft', el('h2', '', tr('How this is counted')), el('p', '', tr('Tokens come from the history Claude Code, Antigravity and Codex keep on each host. Nothing leaves your machines, and a session copied between hosts counts once.')),
      C.limits.length ? el('p', '', tr("The limits are what each provider measured. A project's share is an estimate: no provider says what a token takes from a limit, so the measured use is divided by the API price of each project's tokens. Use in the providers' own apps counts toward the same limit and ends up in these shares.")) : '',
      C.guess ? el('p', '', tr("Weeks before iDev began recording the limit are converted at this week's rate. Limits change, so treat them as rough.")) : '',
      C.hosts.some(h => h.unsure) ? el('p', '', tr('Older sessions do not say how they were paid. They count as on the plan on a host signed in to one.')) : '',
      el('p', '', tr('USD are the published API prices of {0}.', C.priced)), rows.some(r => r[AGENT] === 1) ? el('p', '', tr('Antigravity does not record when each step ran, so its use is dated by the last time the conversation was open.')) : '',
      C.off.length ? el('p', 'warn1', tr('Not included, could not be reached: {0}. Shares of the other projects look larger than they are.', C.off.join(', '))) : '', late.length ? el('p', '', tr('History starts later on {0}.', late.map(h => `${h.name} (${nice(day(h.oldest))})`).join(', '))) : ''))
}

window.addEventListener('message', ({ data: m }) => {
  if (m.ev === 'busy') { busy.textContent = m.text; busy.hidden = !m.text; if (m.text) oops.hidden = true }
  else if (m.ev === 'oops') { oops.textContent = m.text; oops.hidden = false; if (!C) main.replaceChildren(button(tr('Try Again'), '', () => post('refresh'))) }
  else if (m.ev === 'extras') { flipping.delete(m.key); loads.set(m.key, { got: m.got, wrong: m.wrong }); if (scope === m.key) { const at = document.scrollingElement.scrollTop; draw(); document.scrollingElement.scrollTop = at } }
  else if (m.ev === 'cost') { oops.hidden = !m.missing?.length; oops.textContent = oops.hidden ? '' : trn(m.missing.length, '{1} is not connected, so what is there is missing here. It is added once connected.|{1} are not connected, so what is there is missing here. It is added once connected.', L10N.list(m.missing)); const at = document.scrollingElement.scrollTop, same = scope === m.scope && days === m.days; C = m.cost; if (!C.plans) { C = null; busy.hidden = true; oops.hidden = false; oops.textContent = tr('The idev command here is older than this extension. Run idev deploy once.'); return } days = m.days; scope = m.scope; booked = new Set(m.booked); api.setState({ scope, days }); draw(); if (same) document.scrollingElement.scrollTop = at }
})
post('ready')
