// Spec dựng từ mã trong tab For You và Spec, với dự án nháp do built-demo.py dựng. Không tốn token.
const vscode = require('vscode'), fs = require('fs'), path = require('path')
const nap = ms => new Promise(r => setTimeout(r, ms))
const until = async (f, ms = 20000) => { const e = Date.now() + ms; while (Date.now() < e) { const x = await f(); if (x) return x; await nap(300) } }
exports.run = async () => {
  const log = process.env.IDEV_TEST_LOG, say = (...a) => fs.appendFileSync(log, a.join(' ') + '\n'), check = (name, ok, more = '') => say(ok ? 'PASS' : 'FAIL', name, ok ? '' : more)
  const ask = async what => { fs.rmSync(log + '.got', { force: true }); fs.writeFileSync(log + '.want', what); await until(() => !fs.existsSync(log + '.want')); return fs.existsSync(log + '.got') ? fs.readFileSync(log + '.got', 'utf8') : '' }
  const web = async t => await until(async () => await ask('web:' + t) === 'yes', 15000), home = path.join(path.dirname(process.env.IDEV_TEST_IDEV), 'home'), md = () => fs.readFileSync(path.join(home, 'Labs/dat-lich/docs/specs/built/dat-coc-va-hoan-tien.md'), 'utf8')
  try {
    const api = await vscode.extensions.getExtension('SteveVU.idev').activate(); await until(() => api.chat.links.get('m1')?.up); await api.refresh()
    await vscode.commands.executeCommand('workbench.action.closeSidebar')
    const p = api.views['idev.sessions']().find(n => n.label === 'm1').kids.find(n => n.label === 'dat-lich')
    const plan = () => { try { return fs.readFileSync(path.join(home, 'Labs/dat-lich/docs/plans/dat-coc-va-hoan-tien.md'), 'utf8') } catch { return '' } }
    await vscode.commands.executeCommand('idev.plan', p); await nap(3500); await ask('open:.pair'); await ask('1-for-you')
    check('a confirmed line that the code broke goes to the plan with one click', await web('The Spec Is Right') && await until(() => /- \[ \] Khách huỷ trước giờ khám 24 giờ/.test(plan())) && /B3\. Khách huỷ trước giờ khám 24 giờ[^\n]*\n[^\n]*\n  - mã nay: [^\n]*12 giờ/.test(md()), md() + plan()); await nap(2500)
    check('small ones wait in a closed card', await ask('open:.minor') === 'yes'); await nap(500); await ask('1b-small'); await ask('open:.minor')
    check('an odd one can be called intended', await web('Intended') && await until(() => /B2\.[^]*?chủ: đúng ý/.test(md())) && !/- hỏi:/.test(md()), md()); await nap(2500); await ask('2-decided')
    check('the Spec tab shows the areas', await web('Spec')); await nap(3000); await ask('3-spec')
    check('what was left out can be read', await ask('open:.part details') === 'yes'); await nap(500); await ask('4-left-out')
    fs.writeFileSync(path.join(home, 'turns'), JSON.stringify([['true', 'PART: Quyền xem\nDOES: Chỉ bác sĩ đang khám mới sửa được hồ sơ của khách đó.\nAT: src/ho-so.js:9'], ['true', 'ITEM 1: AGREE']]))
    check('an area is written from here', await web('Write It') && await until(() => fs.existsSync(path.join(home, 'Labs/dat-lich/docs/specs/built/ho-so-kham.md')))); await nap(3500); await ask('5-written')
    check('it can keep up by itself', await ask('open:.sync input') === 'yes' && await until(() => fs.existsSync(path.join(home, '.idev/spec-auto')) && /dat-lich/.test(fs.readFileSync(path.join(home, '.idev/spec-auto'), 'utf8')))); await nap(2500); await ask('6-auto')
    await vscode.workspace.getConfiguration('workbench').update('colorTheme', 'Default Light Modern', true); await web('For You'); await nap(1500); await ask('7-light')
    // Dự án viết mã trước: có spec, chưa có plan nào. Trước đây trang chỉ nói "chưa có plan" và giấu mất câu hỏi.
    const dir = path.join(home, 'Labs/dat-lich'), away = path.join(home, 'cat'), at = f => path.join(dir, f); fs.mkdirSync(away)
    for (const f of ['docs/plans', 'docs/ROADMAP.md', 'docs/orders']) if (fs.existsSync(at(f))) fs.renameSync(at(f), path.join(away, f.replace('/', '-')))
    const spec = path.join(dir, 'docs/specs/built/ho-so-kham.md'); fs.writeFileSync(spec, fs.readFileSync(spec, 'utf8').replace(/(- B1\. [^\n]*\n(?:  - mã: [^\n]*\n)?)/, '$1  - hỏi: Có đúng là chỉ bác sĩ đang khám không?\n'))
    await web('Refresh'); await nap(3000); await ask('8-no-plan')
    check('without a plan the questions still show', await ask('open:.gate .ask .row') === 'yes'); check('and what to do next', await ask('open:.steps li') === 'yes' && await ask('open:.flow .at-you') === 'yes')
    check('one click plans the tests of an area', await web('Spec') && await web('Plan Tests') && await until(() => fs.existsSync(at('docs/plans')) && fs.readdirSync(at('docs/plans')).some(f => /Viết test cho[^]*từ: docs\/specs\/built[^]*phải đúng/.test(fs.readFileSync(path.join(dir, 'docs/plans', f), 'utf8'))), 10000)); await nap(2500); await ask('9-tests')
    say('END ok')
  } catch (e) { say('END', e.stack) }
}
