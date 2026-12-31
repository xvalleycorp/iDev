// Trang Cost, với lịch sử nháp do cost-demo.py ghi. Không đụng Studio, không tốn token.
const vscode = require('vscode'), fs = require('fs'), path = require('path')
const nap = ms => new Promise(r => setTimeout(r, ms))
const until = async (f, ms = 30000) => { const e = Date.now() + ms; while (Date.now() < e) { const x = await f(); if (x) return x; await nap(300) } }
exports.run = async () => {
  const log = process.env.IDEV_TEST_LOG, say = (...a) => fs.appendFileSync(log, a.join(' ') + '\n')
  const ask = async what => { fs.writeFileSync(log + '.want', what); await until(() => !fs.existsSync(log + '.want')); return fs.existsSync(log + '.got') ? fs.readFileSync(log + '.got', 'utf8') : '' }
  const check = (name, ok, more = '') => say(ok ? 'PASS' : 'FAIL', name, ok ? '' : more)
  try {
    const api = await vscode.extensions.getExtension('SteveVU.idev').activate(); await until(() => api.hosts().length); await vscode.commands.executeCommand('workbench.action.closeSidebar')
    await vscode.commands.executeCommand('idev.cost'); const opened = await until(async () => { await nap(1000); return await ask('web:Refresh') === 'yes' }, 40000); await nap(3000); await ask('1-all')
    check('the page loads', opened); check('a project opens from the table', await ask('web:dat-lich') === 'yes'); await nap(800); await ask('2-project')
    const plan = path.join(path.dirname(process.env.IDEV_TEST_IDEV), 'home/Labs/dat-lich/docs/plans/cost.md')
    check('a saving can go to the plan', await ask('web:Add to Plan') === 'yes'); check('as an item in the repo', await until(() => fs.existsSync(plan) && /- \[ \] Reduce AI use: /.test(fs.readFileSync(plan, 'utf8')), 20000), fs.existsSync(plan) ? fs.readFileSync(plan, 'utf8') : 'no file')
    check('another period', await ask('web:30 days') === 'yes'); await nap(4000); await ask('4-month')
    await vscode.workspace.getConfiguration('workbench').update('colorTheme', 'Default Light Modern', true); await nap(1000); await ask('3-light')
    say('END ok')
  } catch (e) { say('END', e.stack) }
}
