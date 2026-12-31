// Visual Report Viewer. Render an toàn bằng markdown-it (html: false).
const api = acquireVsCodeApi()
const el = (tag, cls, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; n.append(...kids.filter(k => k != null && k !== '')); return n }
const button = (text, cls, f) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = f; return b }
const post = (what, more) => api.postMessage({ do: what, ...more })
const md = window.markdownit({ html: false, linkify: false, breaks: false }).disable('image')

const main = el('main')
document.body.append(main)

const PATH_CODE_RE = /^([A-Za-z0-9_./-]+\.[A-Za-z0-9]{1,8})(?::(\d+))?$/
const PATH_TEXT_RE = /\b([A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*\.[A-Za-z0-9]{1,8}):(\d+)\b/g

function linkifyPaths(root, canOpen) {
  let refs = 0
  if (!canOpen) return 0
  for (const c of root.querySelectorAll(':not(pre) > code')) {
    const mm = PATH_CODE_RE.exec(c.textContent.trim())
    if (mm && (mm[1].includes('/') || mm[2])) {
      refs++
      c.classList.add('path')
      c.title = `Open ${mm[1]}${mm[2] ? ':' + mm[2] : ''}`
      c.onclick = () => post('file', { file: mm[1], line: Number(mm[2] || 1) })
    }
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const nodes = []
  let cur
  while ((cur = walker.nextNode())) {
    if (!cur.parentElement?.closest('pre, code, button, a') && PATH_TEXT_RE.test(cur.nodeValue || '')) nodes.push(cur)
    PATH_TEXT_RE.lastIndex = 0
  }
  for (const tn of nodes) {
    const text = tn.nodeValue || '', frag = document.createDocumentFragment()
    let last = 0, m
    PATH_TEXT_RE.lastIndex = 0
    while ((m = PATH_TEXT_RE.exec(text)) !== null) {
      refs++
      if (m.index > last) frag.append(text.slice(last, m.index))
      const file = m[1], line = Number(m[2])
      frag.append(button(`${file}:${line}`, 'link', () => post('file', { file, line })))
      last = PATH_TEXT_RE.lastIndex
    }
    if (last < text.length) frag.append(text.slice(last))
    tn.replaceWith(frag)
  }
  return refs
}

function sectionTone(text) {
  if (/\b(critical|high|serious|severe|nghiêm trọng|cao)\b/i.test(text)) return 'bad'
  if (/\b(medium|warning|warn|suspicion|trung bình|cảnh báo)\b/i.test(text)) return 'warn'
  if (/\b(pass|ok|clean|resolved|đạt)\b/i.test(text)) return 'ok'
  return ''
}

function render(m) {
  const raw = String(m.text || '')
  const verdict = /VERDICT:\s*(PASS|FAIL|UNSURE)\b/i.exec(raw)?.[1]?.toUpperCase() || ''
  const words = raw.trim() ? raw.trim().split(/\s+/).length : 0
  const mins = Math.max(1, Math.round(words / 220))

  const scratch = el('div')
  scratch.innerHTML = md.render(raw)
  const fileRefs = linkifyPaths(scratch, !!m.project)

  // Tách nội dung theo các H2 thành các card gập/mở được để quét nhanh thay vì đọc một khối chữ dài
  const children = [...scratch.childNodes]
  const introNodes = []
  const sections = []
  let current = null
  for (const node of children) {
    if (node.nodeType === 1 && node.tagName === 'H2') {
      current = { title: node.textContent.trim(), tone: sectionTone(node.textContent), nodes: [] }
      sections.push(current)
    } else if (current) {
      current.nodes.push(node)
    } else {
      introNodes.push(node)
    }
  }

  const secDetails = []
  const body = el('article', 'report-body')
  if (introNodes.length) {
    const intro = el('div', 'report-intro')
    intro.append(...introNodes)
    body.append(intro)
  }
  if (sections.length >= 2) {
    sections.forEach((sec, i) => {
      const d = el('details', `sec-card ${sec.tone}`)
      d.id = `sec-${i}`
      d.open = true
      const sum = el('summary', '', el('span', 'sec-title', sec.title))
      const inner = el('div', 'sec-body')
      inner.append(...sec.nodes)
      d.append(sum, inner)
      secDetails.push(d)
      body.append(d)
    })
  } else {
    for (const sec of sections) {
      body.append(el('h2', '', sec.title), ...sec.nodes)
    }
  }

  const sevHigh = (raw.match(/\b(critical|high|serious)\b/gi) || []).length
  const sevMed = (raw.match(/\b(medium|moderate|warning)\b/gi) || []).length
  const stats = el('div', 'rep-stats',
    ...(verdict ? [el('div', `rep-stat ${verdict.toLowerCase()}`, el('b', '', verdict), el('span', '', 'Verdict'))] : []),
    el('div', 'rep-stat', el('b', '', `${mins}m`), el('span', '', `${words.toLocaleString('en')} words`)),
    ...(sections.length ? [el('div', 'rep-stat', el('b', '', String(sections.length)), el('span', '', 'Sections'))] : []),
    ...(fileRefs ? [el('div', 'rep-stat', el('b', '', String(fileRefs)), el('span', '', 'Code links'))] : []),
    ...(sevHigh ? [el('div', 'rep-stat fail', el('b', '', String(sevHigh)), el('span', '', 'High / Critical mentions'))] : []),
    ...(sevMed ? [el('div', 'rep-stat unsure', el('b', '', String(sevMed)), el('span', '', 'Medium / Warning mentions'))] : []))

  let allOpen = true
  const toggleBtn = secDetails.length >= 2 ? button('Collapse All', 'small quiet', () => {
    allOpen = !allOpen
    for (const d of secDetails) d.open = allOpen
    toggleBtn.textContent = allOpen ? 'Collapse All' : 'Expand All'
  }) : ''

  const toc = secDetails.length >= 2 ? el('nav', 'toc',
    ...sections.map((s, i) => button(s.title, `chip ${s.tone}`, () => {
      const target = document.getElementById(`sec-${i}`)
      if (target) { target.open = true; target.scrollIntoView({ behavior: 'smooth', block: 'start' }) }
    })),
    toggleBtn) : ''

  main.replaceChildren(
    el('header', '',
      el('div', '',
        el('div', 'meta',
          el('span', 'badge', m.kind || 'AI Report'),
          verdict ? el('span', `badge ${verdict.toLowerCase()}`, `VERDICT: ${verdict}`) : '',
          m.project ? el('span', 'soft', `${m.project.name} on ${m.project.host}`) : ''),
        el('h1', '', (m.title || 'Report').replace(/\.md$/i, ''))),
      el('div', 'row',
        m.project ? button('Open Plan', '', () => post('plan')) : '',
        button('Copy Markdown', '', () => post('copy')),
        button('Raw Markdown', 'quiet', () => post('raw')))),
    stats,
    toc,
    body)
}

window.addEventListener('message', ({ data: m }) => {
  if (m.ev === 'report') render(m)
})
post('ready')
