// Mọi câu trong mã phải có mặt trong mọi từ điển, đúng số chỗ trống; và việc tra chữ chạy đúng. Không cần VS Code: node l10n.js
// node l10n.js keys: in mọi câu cần dịch, dạng JSON. node l10n.js missing vi: những câu tiếng Việt còn thiếu.
const fs = require('fs'), path = require('path')
const root = path.join(__dirname, '..'), read = f => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'))
const files = [...fs.readdirSync(root).filter(f => /\.js$/.test(f)), ...fs.readdirSync(path.join(root, 'media')).filter(f => /\.js$/.test(f) && !/markdown-it|l10n/.test(f)).map(f => 'media/' + f)]
const STR = `'(?:[^'\\\\\\n]|\\\\.)*'|"(?:[^"\\\\\\n]|\\\\.)*"`, value = s => Function(`return ${s}`)()
const keys = new Set(), loose = []
for (const f of files) {
  const src = fs.readFileSync(path.join(root, f), 'utf8')
  for (const m of src.matchAll(new RegExp(`\\btr\\((${STR})`, 'g'))) keys.add(value(m[1]))
  for (const m of src.matchAll(new RegExp(`\\btrn\\((?:[^'"]*?), (${STR})`, 'g'))) keys.add(value(m[1]))
  for (const m of src.matchAll(new RegExp(`\\bplural\\((?:[^'"]*?), (${STR})(?:, (${STR}))?\\)`, 'g'))) { const one = value(m[1]); keys.add(`{0} ${one}|{0} ${m[2] ? value(m[2]) : one + 's'}`) }
  const calls = [...src.matchAll(/\b(tr|trn|plural)\(/g)].length, known = [...src.matchAll(new RegExp(`\\btr\\((?:${STR})|\\b(?:trn|plural)\\((?:[^'"]*?), (?:${STR})`, 'g'))].length
  if (calls !== known) loose.push(`${f}: ${calls - known}`) // câu ghép bằng biến thì từ điển không biết
}
keys.add('{0} and {1}'); const hosts = read('l10n/hosts.json'); for (const k of hosts) keys.add(k)
const CODES = /const CODES = (\[.*\])/.exec(fs.readFileSync(path.join(root, 'words.js'), 'utf8')), codes = value(CODES[1]).filter(c => c !== 'en')
if (process.argv[2] === 'keys') { console.log(JSON.stringify([...keys], null, 0)); process.exit() }
if (process.argv[2] === 'missing') { const d = read(`l10n/${process.argv[3]}.json`); console.log(JSON.stringify([...keys].filter(k => !(k in d)), null, 1)); process.exit() }

let bad = 0
const check = (name, ok, more = '') => { bad += !ok; console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : String(more).slice(0, 1500)) }
const holes = s => [...new Set(s.match(/\{\d\}|\$\([\w-]+\)/g) || [])].sort().join()
check('every sentence is written out where it is used', !loose.length, loose.join('; '))
const nls = read('package.nls.json'), used = new Set([...fs.readFileSync(path.join(root, 'package.json'), 'utf8').matchAll(/"%([\w.]+)%"/g)].map(m => m[1]))
check('package.json and its texts agree', [...used].every(k => k in nls) && Object.keys(nls).every(k => used.has(k)), [...used].filter(k => !(k in nls)).concat(Object.keys(nls).filter(k => !used.has(k))))
for (const c of codes) {
  const d = read(`l10n/${c}.json`), n = read(`package.nls.${c}.json`), miss = [...keys].filter(k => !d[k]), extra = Object.keys(d).filter(k => !keys.has(k))
  check(`${c}: every sentence has a translation`, !miss.length, `${miss.length} missing: ${JSON.stringify(miss.slice(0, 8))}`)
  check(`${c}: nothing left from old sentences`, !extra.length, JSON.stringify(extra.slice(0, 8)))
  const off = Object.entries(d).filter(([k, v]) => v.split('|').some(p => holes(p) !== holes(k)) || v.split('|').length > k.split('|').length); check(`${c}: placeholders and icons are kept`, !off.length, JSON.stringify(off.slice(0, 5)))
  const raw = Object.entries(d).filter(([k, v]) => /<[a-z/!]/i.test(v)); check(`${c}: no markup`, !raw.length, JSON.stringify(raw.slice(0, 5)))
  const lost = Object.keys(nls).filter(k => !n[k]), more = Object.keys(n).filter(k => !(k in nls)); check(`${c}: menus and settings too`, !lost.length && !more.length, [...lost, ...more])
}

const l = require('../media/l10n'), { tr, trn, plural, heard } = l
check('English needs no dictionary', tr('Open {0}', 'x') === 'Open x' && plural(1, 'item') === '1 item' && plural(2, 'item') === '2 items' && plural(0, 'item') === '0 items' && l.list(['a', 'b', 'c']) === 'a, b and c' && l.list(['a']) === 'a')
check('a value with braces stays as it is', tr('{0} on {1}', '{1}', 'b') === '{1} on b')
l.use('es', { '{0} item|{0} items': '{0} elemento|{0} elementos', 'Open {0}': 'Abrir {0}' }); check('Spanish picks one or many', plural(1, 'item') === '1 elemento' && plural(5, 'item') === '5 elementos' && tr('Open {0}', 'x') === 'Abrir x' && tr('Not there') === 'Not there')
l.use('fr', { '{0} item|{0} items': '{0} élément|{0} éléments' }); check('French counts zero as one', plural(0, 'item') === '0 élément')
l.use('vi', { '{0} item|{0} items': '{0} mục', '{0} finished, nothing has checked it': '{0} đã làm xong, chưa ai kiểm', '{0} file it rests on|{0} files it rests on': '{0} tệp nó dựa vào', 'No README': 'Không có README' }, ['{0} finished, nothing has checked it', '{0} file it rests on|{0} files it rests on', 'No README'])
check('one form is enough where a language has no plural', plural(1, 'item') === '1 mục' && plural(3, 'item') === '3 mục')
check('sentences from a host are recognised', heard('Claude Code finished, nothing has checked it') === 'Claude Code đã làm xong, chưa ai kiểm' && heard('3 files it rests on') === '3 tệp nó dựa vào' && heard('No README') === 'Không có README')
check('anything else from a host is left alone', heard('Sửa src/a.js') === 'Sửa src/a.js' && heard('') === '' && heard(undefined) === undefined)
console.log(bad ? `${bad} failed` : 'all good'); process.exit(bad ? 1 : 0)
