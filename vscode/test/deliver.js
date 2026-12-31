// Tab Spec, tab Delivery và báo cáo, với dự án nháp do deliver-demo.py dựng.
const vscode = require('vscode'), fs = require('fs'), path = require('path')
const nap = ms => new Promise(r => setTimeout(r, ms))
const until = async (f, ms = 20000) => { const e = Date.now() + ms; while (Date.now() < e) { const x = await f(); if (x) return x; await nap(300) } }
exports.run = async () => {
  const log = process.env.IDEV_TEST_LOG, say = (...a) => fs.appendFileSync(log, a.join(' ') + '\n'), check = (name, ok, more = '') => say(ok ? 'PASS' : 'FAIL', name, ok ? '' : more)
  const ask = async what => { fs.rmSync(log + '.got', { force: true }); fs.writeFileSync(log + '.want', what); await until(() => !fs.existsSync(log + '.want')); return fs.existsSync(log + '.got') ? fs.readFileSync(log + '.got', 'utf8') : '' }
  const web = async t => await until(async () => await ask('web:' + t) === 'yes', 15000), md = () => fs.readFileSync(path.join(path.dirname(process.env.IDEV_TEST_IDEV), 'home/Labs/dat-lich/docs/ROADMAP.md'), 'utf8')
  try {
    const api = await vscode.extensions.getExtension('SteveVU.idev').activate(); await until(() => api.chat.links.get('m1')?.up); await api.refresh()
    await vscode.commands.executeCommand('workbench.action.closeSidebar')
    const p = api.views['idev.sessions']().find(n => n.label === 'm1').kids.find(n => n.label === 'dat-lich')
    await vscode.commands.executeCommand('idev.plan', p); await nap(3500); await ask('1-plan')
    check('the Spec tab opens', await web('Spec')); await nap(2500); await ask('2-spec')
    check('Add to Plan writes the proposal', await web('Add to Plan') && await until(() => /Phòng khám biết ngay khi khách huỷ\n  - từ: docs\/specs\/dat-lich\.md#4-bao-cho-phong-kham/.test(md())), md()); await nap(2500)
    check('Leave Out records it', await web('Leave Out') && await until(() => /- \[-\] /.test(md())), md()); await nap(2500); await ask('3-taken')
    check('the Delivery tab opens', await web('Delivery')); await nap(3000); await ask('4-delivery')
    check('a handover opens as an editable document', await web('Handover…')); await nap(1500); await ask('key:Enter')
    const doc = await until(() => vscode.window.visibleTextEditors.find(e => e.document.isUntitled && /# Bàn giao/.test(e.document.getText()))); check('with its limits first', doc && doc.document.getText().indexOf('Giới hạn') < doc.document.getText().indexOf('Từng yêu cầu'), doc?.document.getText()); await nap(2500); await ask('5-handover')
    if (doc) fs.writeFileSync(path.join(path.dirname(log), 'handover.md'), doc.document.getText())
    await vscode.workspace.getConfiguration('workbench').update('colorTheme', 'Default Light Modern', true); await vscode.commands.executeCommand('idev.plan', p); await nap(3000); await ask('6-light')
    say('END ok')
  } catch (e) { say('END', e.stack) }
}
