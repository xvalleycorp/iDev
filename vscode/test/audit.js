// Trang Security and Operations, trên dự án nháp có cài lỗi (audit-demo.py). Phần của máy là số đo thật của máy đang chạy bài thử.
const vscode = require('vscode'), fs = require('fs'), path = require('path')
const nap = ms => new Promise(r => setTimeout(r, ms))
const until = async (f, ms = 30000) => { const e = Date.now() + ms; while (Date.now() < e) { const x = await f(); if (x) return x; await nap(300) } }
exports.run = async () => {
  const log = process.env.IDEV_TEST_LOG, say = (...a) => fs.appendFileSync(log, a.join(' ') + '\n')
  const ask = async what => { fs.writeFileSync(log + '.want', what); await until(() => !fs.existsSync(log + '.want')); return fs.existsSync(log + '.got') ? fs.readFileSync(log + '.got', 'utf8') : '' }
  const check = (name, ok, more = '') => say(ok ? 'PASS' : 'FAIL', name, ok ? '' : more), web = t => ask('web:' + t).then(x => x === 'yes')
  try {
    const api = await vscode.extensions.getExtension('SteveVU.idev').activate(); await until(() => api.hosts().length); await vscode.commands.executeCommand('workbench.action.closeSidebar')
    await vscode.commands.executeCommand('idev.audit'); check('it opens on what every Mac and project shows', await until(() => web('dat-lich'), 40000)); await nap(700)
    await ask('1-project')
    check('a place opens the file', await web('src/thong-bao.js:2') && await until(() => vscode.window.activeTextEditor?.document.uri.path.endsWith('/src/thong-bao.js') && vscode.window.activeTextEditor.selection.start.line === 1, 8000)); await vscode.commands.executeCommand('workbench.action.closeActiveEditor')
    const home = path.join(path.dirname(process.env.IDEV_TEST_IDEV), 'home'), plan = path.join(home, 'Labs/dat-lich/docs/plans/security.md')
    check('a finding can go to the plan', await web('Add to Plan') && await until(() => fs.existsSync(plan) && /- \[ \] Keys are committed/.test(fs.readFileSync(plan, 'utf8')), 10000)); await nap(500); await vscode.commands.executeCommand('notifications.clearAll')
    check('accepting asks for a reason', await web('Accept') && await until(async () => await ask('see:.quick-input-widget:Accept for 90 Days') === 'yes', 5000)); await ask('all:Bot thử, đã khoá quyền'); await ask('key:Enter')
    check('and keeps it', await until(() => { try { return JSON.parse(fs.readFileSync(path.join(home, '.idev/audit.json'))).accepted['dat-lich|secret'].why === 'Bot thử, đã khoá quyền' } catch { return false } }, 10000)); await nap(6000); await ask('2-accepted')
    await vscode.workspace.getConfiguration('workbench').update('colorTheme', 'Default Light Modern', true); await ask('web:Operations'); await ask('web:Operations 1'); for (let n = 2; n < 9; n++) await ask('web:Operations ' + n); await nap(700); await ask('3-operations')
    say('END ok')
  } catch (e) { say('END', e.stack) }
}
