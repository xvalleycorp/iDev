// Overview Dashboard. Mọi dữ liệu tới từ host chỉ đưa vào DOM bằng textContent.
const api = acquireVsCodeApi(), { tr } = L10N
const el = (tag, cls, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; n.append(...kids.filter(k => k != null && k !== '')); return n }
const button = (text, cls, f) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = f; return b }
const post = (what, more) => api.postMessage({ do: what, ...more })
const RUN = { running: tr('running'), done: tr('done'), failed: tr('failed'), stopped: tr('stopped'), lost: tr('lost'), merged: tr('merged') }, KIND = { task: tr('Task'), review: tr('Review'), challenge: tr('Challenge'), doubt: tr('Second Opinion'), sweep: tr('Plan Sweep'), loophole: tr('Loopholes'), weigh: tr('Evidence'), ask: tr('Ask') }
const pctTxt = x => x == null ? '—' : x >= 10 ? `${Math.round(x)}%` : x >= 0.1 ? `${x.toFixed(1)}%` : x > 0 ? '<0.1%' : '0%'
const many = n => n >= 1e9 ? `${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n)
const left = ts => {
  if (!ts) return ''
  const s = Math.round(ts - Date.now() / 1000)
  if (s <= 0) return tr('reset')
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m`
  if (s < 86400) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`
  return `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h`
}
const niceDay = d => new Date(d + 'T12:00').toLocaleDateString(L10N.locale(), { weekday: 'short', month: 'short', day: 'numeric' })

const main = el('main')
document.body.append(main)

function meter(pct, tone = '') {
  const cls = tone || (pct >= 85 ? 'bad' : pct >= 65 ? 'warn' : '')
  const i = el('i')
  i.style.width = `${Math.max(0, Math.min(100, pct || 0))}%`
  return el('div', `meter ${cls}`, i)
}

function spendPanel(quota) {
  const cells = quota?.cells || []
  const projs = (quota?.projects || []).filter(p => p.tokens > 0).sort((a, b) => b.tokens - a.tokens)
  if (!cells.length && !projs.length) return ''

  // 7-day token activity bar chart (cột 2 là ngày YYYY-MM-DD, cột 7/8/9 là load/read/out tokens)
  const dayMap = new Map()
  for (const r of cells) {
    const d = r[2], tok = (r[7] || 0) + (r[8] || 0) + (r[9] || 0)
    if (!d) continue
    const cur = dayMap.get(d) || { tokens: 0, byProj: new Map() }
    cur.tokens += tok
    cur.byProj.set(r[1], (cur.byProj.get(r[1]) || 0) + tok)
    dayMap.set(d, cur)
  }
  const days = [...dayMap.keys()].sort().slice(-7)
  const maxDay = Math.max(...days.map(d => dayMap.get(d).tokens), 1)
  const read = el('p', 'soft spark-read', days.length ? tr('Last {0} active days · peak {1} tokens', days.length, many(maxDay)) : '')
  const defaultRead = read.textContent
  const spark = days.length ? el('div', 'spark', ...days.map(d => {
    const info = dayMap.get(d)
    const topP = [...info.byProj.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || ''
    const bar = el('i')
    bar.style.height = `${Math.max(6, Math.round(info.tokens / maxDay * 100))}%`
    const tip = tr('{0}: {1} tokens{2}', niceDay(d), many(info.tokens), topP ? tr(' · mostly {0}', topP) : '')
    const col = el('button', 'spark-col', bar, el('span', 'spark-lbl', d.slice(5)))
    col.type = 'button'; col.setAttribute('aria-label', tip)
    col.onmouseenter = col.onfocus = () => { read.textContent = tip }
    col.onclick = () => post('cost')
    return col
  })) : ''
  if (spark) spark.onmouseleave = () => { read.textContent = defaultRead }

  const topProjs = projs.slice(0, 6)
  const maxTok = Math.max(...topProjs.map(p => p.tokens), 1)
  const bars = topProjs.map(p => el('div', 'spend-row',
    el('div', 'spend-name', el('b', '', p.name), el('span', 'soft', ` · ${p.host}`)),
    meter(Math.max(2, Math.round(p.tokens / maxTok * 100)), ''),
    el('span', 'num soft', [...Object.entries(quota.plans || {}).filter(([how]) => p[how] >= 0.1).map(([how, x]) => `${x.name} ${pctTxt(p[how])}`), many(p.tokens)].join(' · '))))

  return el('section', 'panel',
    el('h2', '', tr('AI Usage This Week'), button(tr('Full Report'), 'small', () => post('cost'))),
    spark ? el('div', 'spark-wrap', spark, read) : '',
    bars.length ? el('div', 'spend-list', ...bars) : '')
}

function needsPanel(items) {
  if (!items?.length) return ''
  return el('section', 'panel needs-panel',
    el('h2', '', tr('Needs Your Decision ({0})', items.length)),
    el('div', 'needs-list', ...items.slice(0, 8).map(it => el('div', 'needs-row',
      el('span', `pill ${it.tone || 'warn'}`, it.label),
      el('div', '',
        button(it.title || it.id, 'link', () => post(it.kind === 'approve' ? 'chat' : 'task', { host: it.host, id: it.id })),
        el('div', 'soft', it.sub)),
      button(tr('Open'), 'small', () => post(it.kind === 'approve' ? 'chat' : 'task', { host: it.host, id: it.id }))))))
}

function render(D) {
  const hosts = D.hosts || [], up = hosts.filter(h => h.ok)
  // Một danh sách cho mọi hãng, cùng cách hiện: đã dùng bao nhiêu, khi nào đặt lại
  const limits = D.quota?.limits || [], used = l => Date.now() / 1000 >= l.resets ? 0 : l.pct
  const running = (D.tasks || []).filter(t => t.state === 'running').length + (D.chatsRunning || 0)
  const planned = (D.projects || []).filter(p => p.plan?.total > 0)
  const ticked = planned.reduce((s, p) => s + p.plan.done, 0)
  const totalItems = planned.reduce((s, p) => s + p.plan.total, 0)
  const needs = D.needsYou || []

  const quotaGroups = []
  for (const agent of new Set(limits.map(l => l.agent))) {
    const mine = limits.filter(l => l.agent === agent), tier = mine.find(l => l.tier)?.tier
    quotaGroups.push(el('div', `quota-group ${{ 'Claude Code': 'claude', Antigravity: 'agy', Codex: 'codex' }[agent] || ''}`,
      el('div', 'quota-head', el('b', '', agent), tier ? el('span', 'pill', tier) : ''),
      ...[...new Set(mine.map(l => l.pool))].map(pool => el('div', 'quota-pool', pool ? el('div', 'quota-pool-name', pool) : '',
        ...mine.filter(l => l.pool === pool).map(l => {
          const expired = Date.now() / 1000 >= l.resets
          return el('div', 'meter-row',
            el('span', '', l.kind === 'weekly' ? (l.scope ? tr('Weekly ({0})', l.scope) : tr('Weekly')) : tr('5-hour')),
            meter(used(l)),
            el('b', 'num', pctTxt(used(l))),
            el('span', 'sub', `${expired ? tr('window already reset') : l.idle ? tr('starts with the next use') : tr('resets in {0}', left(l.resets))}${!expired && l.pace ? tr(' · pace {0}', pctTxt(l.pace)) : ''}`))
        })))))
  }
  if (!quotaGroups.length) quotaGroups.push(el('p', 'soft', D.quotaBusy ? tr('Loading quota readings…') : tr('No quota data yet. Click Refresh.')))

  const hostRows = hosts.map(h => el('div', 'host-card',
    el('div', 'host-head',
      el('div', '', el('b', '', h.name), el('span', 'soft', h.chip ? ` · ${h.chip.replace('Apple ', '')}` : '')),
      el('span', `pill ${h.ok ? (h.loadState === 'heavy' ? 'bad' : h.loadState === 'tight' ? 'warn' : 'ok') : 'bad'}`, h.ok ? ({ ok: tr('Healthy'), tight: tr('tight'), heavy: tr('critical') }[h.loadState] || h.loadState) : tr('Offline'))),
    h.ok ? el('div', '',
      el('div', 'meter-row', el('span', 'soft', tr('Memory ({0} GB)', h.memGB)), meter(100 - h.memFree), el('span', 'num', tr('{0}% free', h.memFree))),
      el('div', 'meter-row', el('span', 'soft', tr('CPU ({0} cores)', h.cores)), meter(Math.round(h.load / h.cores * 100)), el('span', 'num', `${Math.round(h.load / h.cores * 100)}%`)),
      el('div', 'meter-row', el('span', 'soft', tr('Disk free')), el('span', 'soft', tr('{0} GB · Swap {1} GB', h.diskFreeGB, h.swap)), el('span', 'num', h.gpu != null ? `GPU ${h.gpu}%` : ''))) : ''))

  const projRows = planned.sort((a, b) => (b.plan.done / b.plan.total) - (a.plan.done / a.plan.total)).slice(0, 12).map(p => {
    const pct = Math.round(p.plan.done / p.plan.total * 100)
    return el('div', 'proj-row',
      el('div', '', el('b', '', p.name), el('span', 'soft', ` · ${p.host}`)),
      meter(pct, pct >= 90 ? 'ok' : ''),
      el('span', 'num soft', `${p.plan.done}/${p.plan.total} (${pct}%)`),
      button(tr('Open Plan'), 'small', () => post('plan', { host: p.host, path: p.path })))
  })

  const taskRows = (D.tasks || []).slice(0, 10).map(t => {
    const st = t.merged ? 'merged' : t.state
    const cls = st === 'done' || st === 'merged' ? 'ok' : st === 'failed' ? 'bad' : 'warn'
    return el('div', 'task-row',
      el('span', `pill ${cls}`, RUN[st] || st),
      el('div', '', button(t.title || t.id, 'link', () => post('task', { host: t.host, id: t.id })), el('div', 'soft', `${t.project || t.call} · ${t.host} · ${KIND[t.kind] || t.kind}`)),
      el('span', 'soft', t.agent === 'claude' ? 'Claude' : t.agent === 'codex' ? 'Codex' : 'Antigravity'))
  })

  const spend = spendPanel(D.quota)

  main.replaceChildren(
    el('header', '',
      el('div', '', el('p', 'soft', tr('Command center')), el('h1', '', tr('iDev Overview'))),
      el('div', 'row',
        button(tr('Cost Report'), '', () => post('cost')),
        button(tr('Security & Ops'), '', () => post('audit')),
        button(tr('Refresh'), 'main', () => post('refresh')))),
    el('section', 'kpis',
      el('div', `kpi ${up.length === hosts.length && hosts.length ? 'ok' : 'warn'}`, el('b', '', `${up.length}/${hosts.length}`), el('span', '', tr('Hosts online'))),
      ...limits.filter(l => l.kind === 'weekly' && !l.scope).map(l => el('div', `kpi ${used(l) >= 85 ? 'bad' : ''}`, el('b', '', pctTxt(used(l))), el('span', '', tr('{0} weekly used', D.quota.plans?.[l.pay]?.name || 'Claude')))),
      el('div', `kpi ${needs.length ? 'warn' : 'ok'}`, el('b', '', String(needs.length)), el('span', '', tr('Needs your decision'))),
      el('div', 'kpi', el('b', '', String(running)), el('span', '', tr('Active agents'))),
      el('div', 'kpi ok', el('b', '', totalItems ? `${Math.round(ticked / totalItems * 100)}%` : '—'), el('span', '', totalItems ? tr('{0}/{1} plan items', ticked, totalItems) : tr('No plans yet')))),
    needsPanel(needs),
    el('div', 'grid2',
      el('section', 'panel', el('h2', '', tr('AI Quotas'), button(tr('Details'), 'small', () => post('cost'))), ...quotaGroups),
      el('section', 'panel', el('h2', '', tr('Hosts Health')), ...hostRows)),
    spend,
    el('div', 'grid2',
      el('section', 'panel', el('h2', '', tr('Project Plans')), projRows.length ? el('div', 'proj-list', ...projRows) : el('p', 'soft', tr('No projects with plans yet.'))),
      el('section', 'panel', el('h2', '', tr('Recent Tasks & Challenges')), taskRows.length ? el('div', 'task-list', ...taskRows) : el('p', 'soft', tr('No recent tasks.')))))
}

window.addEventListener('message', ({ data: m }) => {
  if (m.ev === 'dash') render(m.data)
})
post('ready')
