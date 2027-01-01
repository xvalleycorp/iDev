// Trang Plan và cây dự án, với dự án nháp do plan-demo.py dựng. Không đụng Studio, không tốn token.
const vscode = require('vscode'), fs = require('fs')
const nap = ms => new Promise(r => setTimeout(r, ms))
const until = async (f, ms = 30000) => { const e = Date.now() + ms; while (Date.now() < e) { const x = await f(); if (x) return x; await nap(300) } }
exports.run = async () => {
  const log = process.env.IDEV_TEST_LOG, say = (...a) => fs.appendFileSync(log, a.join(' ') + '\n')
  const ask = async what => { fs.writeFileSync(log + '.want', what); await until(() => !fs.existsSync(log + '.want')); return fs.existsSync(log + '.got') ? fs.readFileSync(log + '.got', 'utf8') : '' }
  const check = (name, ok, more = '') => say(ok ? 'PASS' : 'FAIL', name, ok ? '' : more)
  try {
    const api = await vscode.extensions.getExtension('SteveVU.idev').activate(); await until(() => api.chat.links.get('m1')?.up); await api.refresh()
    await vscode.commands.executeCommand('workbench.view.extension.idev'); await nap(1500)
    const tree = n => (n.kids || []).reduce((s, k) => s + `\n${'  '.repeat(k.deep = (n.deep || 0) + 1)}${k.label} [${k.description || ''}]` + tree(k), '')
    const top = { kids: api.views['idev.sessions']() }; say(tree(top))
    const p = top.kids.find(n => n.label === 'm1').kids.find(n => n.label === 'dat-lich')
    check('a project has its four groups in order', p.kids.map(k => k.label).join() === 'Plan,Sessions,Tasks,Localhost', p.kids.map(k => k.label).join())
    check('internal ports are put away', p.kids[3].kids.map(k => k.label).join() === 'localhost:38787,Internal'); check('what needs the owner comes first', top.kids[0].label === 'Needs You' && top.kids[0].kids.length === 3, top.kids[0].kids?.map(k => k.label).join())
    // Nhóm dự án: kéo thả qua đúng bộ xử lý của cây, danh bạ đổi thật.
    const root = () => api.views['idev.sessions'](), find = (name, at = { kids: root() }) => { for (const k of at.kids || []) { if (k.label === name && k.contextValue !== 'plan') return k; const got = find(name, k); if (got) return got } }
    const book = () => fs.readFileSync(require('path').join(require('path').dirname(process.env.IDEV_TEST_IDEV), 'home/.idev/projects.conf'), 'utf8'), drop = async (names, on) => { const d = new vscode.DataTransfer(); api.drag.handleDrag(names.map(n => find(n)), d); await api.drag.handleDrop(on && find(on), d); await api.refresh() }
    const inside = g => find(g)?.kids.map(k => k.label).join()
    const making = vscode.commands.executeCommand('idev.newGroup', find('m1')); await nap(800); await ask('text:Khách A'); await nap(200); await ask('key:Enter'); await making; check('New Group makes an empty group under its Mac', find('m1').kids.some(k => k.label === 'Khách A') && /# group@m1: Khách A =/.test(book()), book())
    await drop(['trang-chu'], 'Khách A'); check('dropping on a group puts it in', inside('Khách A') === 'trang-chu' && !find('m1').kids.some(k => k.label === 'trang-chu'), book())
    await drop(['dat-lich'], 'trang-chu'); check('dropping on a project puts it before that one', inside('Khách A') === 'dat-lich,trang-chu', inside('Khách A'))
    await drop(['ghi-chu'], 'Khách A'); check('a project of another Mac stays where it is', inside('Khách A') === 'dat-lich,trang-chu' && find('air').kids.some(k => k.label === 'ghi-chu'), book())
    await nap(2500); await ask('0-groups') // cây trên màn hình, không chỉ dữ liệu của nó
    check('the tree on screen follows', await ask('see:.monaco-list-row[aria-level="3"]:trang-chu') === 'yes')
    await drop(['dat-lich'], 'm1'); check('dropping on its Mac takes it out', !/Khách A = .*dat-lich/.test(book()) && find('m1').kids.some(k => k.label === 'dat-lich'), book())
    fs.writeFileSync(require('path').join(require('path').dirname(process.env.IDEV_TEST_IDEV), 'home/.idev/projects.conf'), book().replace(/# rev: \d+/, '# rev: 90').replace(/# group.*\n/, '# group: Cũ = trang-chu ghi-chu\n')); await api.refresh()
    check('a group saved by 0.5.1 splits by Mac', find('m1').kids[0].label === 'Cũ' && find('air').kids[0].label === 'Cũ', book())
    await vscode.commands.executeCommand('idev.removeGroup', find('m1').kids[0]); await api.refresh(); check('removing a group keeps its projects', find('m1').kids.some(k => k.label === 'trang-chu') && /# group@air: Cũ = ghi-chu/.test(book()), book())
    const tc = find('trang-chu'); check('a worktree sits under its repo, not beside it', tc.kids?.[0].label === 'Worktrees' && tc.kids[0].kids[0].label === 'trang-chu-sua' && !find('m1').kids.some(k => k.label === 'trang-chu-sua'), JSON.stringify(tc.kids))
    const adding = vscode.commands.executeCommand('idev.attachMany', find('Others')); await nap(1000); await ask('0-add'); await ask('click:.quick-input-widget .monaco-button:OK'); await Promise.race([adding, nap(8000)]); await api.refresh()
    check('folders are added from a checklist', /nhap +air +\/y\/nhap/.test(book()) && !find('Others'), book())
    // Files: đọc cây tệp của dự án, có trạng thái git, mở được tệp chỉ đọc.
    const F = api.files, kids = async n => Object.fromEntries((await F.tree.getChildren(n)).map(k => [k.label, k]))
    await vscode.commands.executeCommand('idev.filesHere', find('dat-lich')); await nap(1500); const base = await kids(); check('Files lists folders first, without .git', Object.keys(base).join() === 'build,docs,src,test,.gitignore', Object.keys(base).join())
    const src = await kids(base.src); await F.refresh(); check('changed and new files are marked', F.state('src/a.js') === 'M' && F.state('src/moi.js') === 'U' && F.state('build') === 'I' && /changed/.test(src['a.js'].contextValue), JSON.stringify([F.state('src/a.js'), F.state('src/moi.js'), F.state('build')]))
    await F.view().reveal?.(base.src, { expand: true }).then?.(() => {}, () => {}); await ask('click:.monaco-list-row:src'); await nap(1200); await vscode.commands.executeCommand('idev.openFile', F.current(), 'src/a.js'); await nap(1500); await ask('0-files')
    const ed = vscode.window.activeTextEditor; check('a file of another Mac opens, read-only', ed?.document.uri.scheme === 'idev-file' && /sua/.test(ed.document.getText()) && vscode.workspace.fs.isWritableFileSystem('idev-file') === false, ed?.document.uri.toString())
    const aFile = require('path').join(require('path').dirname(process.env.IDEV_TEST_IDEV), 'home/Labs/dat-lich/src/a.js'); fs.appendFileSync(aFile, 'agent\n'); await F.refresh(); check('and follows what an agent writes', await until(() => /agent/.test(ed.document.getText()), 8000), ed?.document.getText())
    await vscode.commands.executeCommand('idev.plan', p); await nap(3500); await ask('web:All Items'); await nap(500); await ask('1-plan')
    check('Working filter', await ask('web:No evidence 1') !== undefined); await nap(400); await ask('2-filter')
    await ask('web:No evidence 1'); const t = top.kids[0].kids[2]; await vscode.commands.executeCommand('idev.plan', t); await nap(2500); await ask('3-decide')
    await vscode.commands.executeCommand('idev.plan', top.kids[0].kids[1]); await nap(2500); await ask('4-answer')
    await vscode.commands.executeCommand('workbench.action.closeAllEditors'); await vscode.workspace.getConfiguration('workbench').update('colorTheme', 'Default Light Modern', true)
    await vscode.commands.executeCommand('idev.plan', { data: { ...t.data, plan: { file: 'docs/ROADMAP.md', key: 'G1' } } }); await nap(3500); await ask('5-holds')
    const md = () => fs.readFileSync(require('path').join(require('path').dirname(process.env.IDEV_TEST_IDEV), 'home/Labs/dat-lich/docs/ROADMAP.md'), 'utf8')
    await ask('web:Accept'); check('Accept writes the choice into the plan', await until(() => /quyết: Giờ hiện theo múi giờ/.test(md()), 15000)); await nap(2500)
    await ask('web:Check Again'); await nap(6000); await ask('6-proved') // nút chung ở đầu trang; hết mục cũ thì nó biến mất, còn nút của riêng G1
    await ask('web:Check Again'); await nap(1500); await ask('7-planting'); await nap(18000); await ask('7-planted')
    const planted = () => { const d = require('path').join(require('path').dirname(process.env.IDEV_TEST_IDEV), 'home/.idev/proofs/dat-lich'), n = fs.readdirSync(d).filter(x => x.startsWith('plant-')).sort().at(-1); return n ? JSON.parse(fs.readFileSync(require('path').join(d, n, 'task.json'), 'utf8')) : {} }
    check('Check Again also plants flaws', planted().flaws?.length === 2 && planted().flaws.every(f => !f.caught), JSON.stringify(planted()))
    await ask('web:It Does No Harm'); check('It Does No Harm takes one out', await until(() => planted().flaws.filter(f => f.harmless).length === 1, 15000), JSON.stringify(planted())); await nap(2500); await ask('8-harmless')
    const home = require('path').join(require('path').dirname(process.env.IDEV_TEST_IDEV), 'home'), runs = () => { const d = require('path').join(home, '.idev/tasks/dat-lich'); return fs.readdirSync(d).map(n => JSON.parse(fs.readFileSync(require('path').join(d, n, 'task.json'), 'utf8'))).filter(t => t.kind === 'weigh' && t.rows) }
    fs.writeFileSync(require('path').join(home, 'turns'), JSON.stringify([['true', 'CONDITION 1: FEW - một giờ còn trống và một giờ đã qua\nAT 1: src/book.js:2\nBEYOND 1: giờ trùng đúng lúc bấm\nTEST 1: mọi cặp giờ bắt đầu và giờ hiện tại trong 24 khung, có và không có người đặt, 1152 trường hợp, so với luật: còn trống khi chưa tới giờ và chưa ai đặt\nCONDITION 2: NONE - chỉ tìm chữ ok trong tệp\nAT 2: src/slot.js:1']]))
    ask('web:Weigh the Evidence'); await nap(2500); await ask('9-pick'); await vscode.commands.executeCommand('workbench.action.acceptSelectedQuickOpenItem')
    check('Weigh the Evidence reads the tests', await until(() => runs().length === 1 && runs()[0].rows[0].got === 'few', 30000), JSON.stringify(runs())); await nap(4000); await ask('9-weighed')
    await ask('web:Not Worth It'); check('Not Worth It drops the proposed test', await until(() => runs()[0]?.rows[0].took === 'no', 15000), JSON.stringify(runs())); await nap(2500); await ask('9-dropped')
    await ask('web:A few examples tried'); await nap(800); await ask('10-level')
    say('END ok')
  } catch (e) { say('END', e.stack) }
}
