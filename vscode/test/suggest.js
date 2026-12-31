// Thử gợi ý model cho tin đầu tiên: node vscode/test/suggest.js
const suggest = require('../media/suggest.js')
let bad = 0; const check = (name, ok, more = '') => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + name, ok ? '' : more) }
const at = (now, values = ['default', 'opus', 'fable', 'sonnet', 'haiku']) => [{ id: 'model', currentValue: now, options: values.map(v => ({ value: v, name: v === 'default' ? 'Default (recommended)' : v, description: v === 'default' ? 'Opus 5.6 for everyday work' : '' })) }]
const pick = (t, now = 'opus') => suggest(t, at(now))?.model
for (const t of ['Explain how the login works', 'Where is the port configured?', 'Giải thích giúp tôi cách tính phí', 'Hàm nào quyết định máy chủ, nằm ở đâu?', 'Rename getUser to loadUser', 'Đổi tên biến này cho dễ hiểu', 'Sửa lỗi chính tả trong README', 'Tóm tắt các thay đổi tuần này'.normalize('NFD')]) check(`Sonnet: ${t}`, pick(t) === 'sonnet', String(pick(t)))
for (const t of ['Refactor the payment module', 'Thiết kế lại phần đồng bộ', 'Debug why the app crashes on start', 'Rà soát bảo mật phần đăng nhập']) check(`Opus from Sonnet: ${t}`, pick(t, 'sonnet') === 'opus', String(pick(t, 'sonnet')))
// Không chắc, hay chủ đã chọn model hợp việc, thì im lặng.
for (const [t, now] of [['Add partial refunds to orders', 'opus'], ['Thêm trang thống kê theo tháng', 'opus'], ['Find why the total is wrong', 'opus'], ['Refactor the payment module', 'opus'], ['Refactor the payment module', 'fable'], ['Explain how the login works', 'sonnet'], ['hi', 'opus'], ['/compact and explain what is left', 'opus'], ['Tạo tài liệu giải thích cách tính phí', 'opus'], ['The address field needs padding', 'opus']]) check(`silent on ${now}: ${t}`, !pick(t, now), String(pick(t, now)))
check('the default model is read from its description', pick('Explain how the login works', 'default') === 'sonnet')
check('a model of the owner\'s own is left alone', !suggest('Explain how the login works', at('qwen', ['qwen', 'sonnet'])))
check('only offers a model this account has', !suggest('Explain how the login works', at('opus', ['opus'])))
check('no options yet, no suggestion', !suggest('Explain how the login works', undefined))
console.log(bad ? 'FAILED' : 'all good'); process.exit(bad ? 1 : 0)
