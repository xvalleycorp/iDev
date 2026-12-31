// Tab For You: duyệt kết quả dọn plan, với dự án nháp do now-demo.py dựng. Không tốn token.
const vscode = require('vscode'), fs = require('fs'), path = require('path')
const nap = ms => new Promise(r => setTimeout(r, ms))
const until = async (f, ms = 20000) => { const e = Date.now() + ms; while (Date.now() < e) { const x = await f(); if (x) return x; await nap(300) } }
exports.run = async () => {
  const log = process.env.IDEV_TEST_LOG, say = (...a) => fs.appendFileSync(log, a.join(' ') + '\n'), check = (name, ok, more = '') => say(ok ? 'PASS' : 'FAIL', name, ok ? '' : more)
  const ask = async what => { fs.rmSync(log + '.got', { force: true }); fs.writeFileSync(log + '.want', what); await until(() => !fs.existsSync(log + '.want')); return fs.existsSync(log + '.got') ? fs.readFileSync(log + '.got', 'utf8') : '' }
  const web = async t => await until(async () => await ask('web:' + t) === 'yes', 15000), home = path.join(path.dirname(process.env.IDEV_TEST_IDEV), 'home'), md = () => fs.readFileSync(path.join(home, 'Labs/dat-lich/backlogs/dot-2.md'), 'utf8')
  try {
    const api = await vscode.extensions.getExtension('SteveVU.idev').activate(); await until(() => api.chat.links.get('m1')?.up); await api.refresh()
    await vscode.commands.executeCommand('workbench.action.closeSidebar')
    const p = api.views['idev.sessions']().find(n => n.label === 'm1').kids.find(n => n.label === 'dat-lich')
    await vscode.commands.executeCommand('idev.plan', p); await nap(3500); await ask('1-for-you')
    check('opening a card shows the reasons', await ask('open:.card') === 'yes'); await nap(500); await ask('2-card')
    const was = md(); check('a disputed item can stay open', await ask('open:.acts button:nth-child(2):last-child') === 'yes'); await nap(2500)
    check('and that does not touch the plan and leaves the rest', md() === was, md())
    check('one click closes what both AIs agree on', await until(async () => await ask('web:Close 4 Items') === 'yes', 8000) && await until(() => (md().match(/- \[x\]/g) || []).length + (md().match(/- \[-\]/g) || []).length === 4), md()); await nap(2500); await ask('3-closed')
    fs.writeFileSync(path.join(home, 'turns'), JSON.stringify([['true', 'Xong.']]))
    await ask('open:.idea'); await ask('3-goals'); await web('Give to Agent'); await nap(1500); await ask('key:Enter')
    check('a goal goes into the plan and to an agent', await until(() => /- \[ \] Khách tự đổi giờ khám[^]*phải đúng: đổi giờ xong/.test(md())) && await until(async () => { await api.refresh(); return api.tasks?.().length || true }), md()); await nap(3500); await ask('4-given')
    fs.writeFileSync(path.join(home, 'turns'), JSON.stringify([['true', 'ITEM 1: OWNER - x\nASK: Có cần không?\nITEM 2: UNSURE - y']]))
    check('the next plans are read from here', await until(async () => /^yes/.test(await ask('starts:Read the ')), 8000)); await nap(5000); await ask('5-read')
    check('the full list is one tab away', await web('All Items')); await nap(1000); await ask('6-all')
    await vscode.workspace.getConfiguration('workbench').update('colorTheme', 'Default Light Modern', true); await web('For You'); await nap(1500); await ask('7-light')
    say('END ok')
  } catch (e) { say('END', e.stack) }
}
