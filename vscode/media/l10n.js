// Chữ của giao diện, dùng chung cho extension và mọi trang. Câu tiếng Anh nằm ngay trong mã và cũng là khoá tra từ điển (l10n/<mã>.json); thiếu bản dịch thì hiện tiếng Anh.
// tr('Open {0}', tên) · trn(n, '{0} item|{0} items') chọn số ít hay số nhiều, {0} là n · heard(câu) dịch câu do lệnh idev gửi về · test/l10n.js giữ cho mọi từ điển đủ câu.
const L10N = (() => {
  let code = 'en', words = {}, known = new Set(), shapes = [], many = new Intl.PluralRules('en')
  const fill = (s, xs) => s.replace(/\{(\d)\}/g, (all, i) => i in xs ? xs[i] : all)
  const locale = (english = 'en') => code === 'en' ? english : code
  const tr = (text, ...xs) => fill(words[text] ?? text, xs)
  const trn = (n, text, ...xs) => { const all = (words[text] ?? text).split('|'); return fill(all[many.select(n) === 'one' ? 0 : all.length - 1], [n.toLocaleString(locale()), ...xs]) }
  const plural = (n, one, more = one + 's') => trn(n, `{0} ${one}|{0} ${more}`)
  const list = xs => xs.length < 2 ? xs.join('') : tr('{0} and {1}', xs.slice(0, -1).join(', '), xs.at(-1))
  const first = s => s.replace(/^\p{Ll}/u, c => c.toLocaleUpperCase(locale()))
  // Câu có chỗ trống thì so theo mẫu, mẫu dài trước để câu cụ thể thắng câu chung.
  const heard = text => {
    if (code === 'en' || !text) return text
    if (words[text]) return words[text]
    for (const [shape, key, nth] of shapes) { const m = shape.exec(text); if (m) return fill(words[key].split('|').at(nth), m.slice(1).map(x => known.has(x) ? words[x] ?? x : /\. Merged/.test(key) ? heard(x) : x)) }
    return text
  }
  const shape = s => new RegExp(`^${s.split(/\{\d\}/).map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('([\\s\\S]+?)')}$`)
  const use = (to, dict = {}, hosts = []) => {
    code = to; words = dict; known = new Set(hosts); many = new Intl.PluralRules(locale())
    shapes = hosts.filter(k => /\{\d\}/.test(k) && dict[k]).flatMap(k => k.split('|').map((s, i) => [shape(s), k, i ? -1 : 0, s.length])).sort((a, b) => b[3] - a[3])
  }
  return { use, tr, trn, plural, list, first, heard, locale, now: () => code }
})()
if (typeof module === 'object') module.exports = L10N
else { const d = JSON.parse(document.getElementById('l10n')?.textContent || 'null'); if (d) L10N.use(d.code, d.words, d.hosts) }
