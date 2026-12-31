// Cài đặt ngôn ngữ: chọn trong VS Code thì idev có nhận được không. Dự án nháp, không tốn token.
const vscode = require('vscode'), fs = require('fs'), path = require('path')
const nap = ms => new Promise(r => setTimeout(r, ms))
const until = async (f, ms = 30000) => { const e = Date.now() + ms; while (Date.now() < e) { const x = await f(); if (x) return x; await nap(300) } }
exports.run = async () => {
  const log = process.env.IDEV_TEST_LOG, say = (...a) => fs.appendFileSync(log, a.join(' ') + '\n')
  const ask = async what => { fs.writeFileSync(log + '.want', what); await until(() => !fs.existsSync(log + '.want')); return fs.existsSync(log + '.got') ? fs.readFileSync(log + '.got', 'utf8') : '' }
  const check = (name, ok, more = '') => say(ok ? 'PASS' : 'FAIL', name, ok ? '' : more)
  try {
    const idev = process.env.IDEV_TEST_IDEV, seen = path.join(path.dirname(idev), 'seen'), real = fs.readFileSync(idev, 'utf8'), at = real.indexOf('\n') + 1
    fs.writeFileSync(idev, real.slice(0, at) + `import os; open(${JSON.stringify(seen)}, 'a').write('[' + os.environ.get('IDEV_LANGUAGE', 'none') + ']\\n')\n` + real.slice(at))
    const api = await vscode.extensions.getExtension('SteveVU.idev').activate(); await until(() => api.hosts().length)
    const conf = () => vscode.workspace.getConfiguration('idev')
    const sent = async want => { if (want !== undefined) await conf().update('language', want, true); await nap(1500); fs.rmSync(seen, { force: true }); await vscode.commands.executeCommand('idev.refresh'); await until(() => fs.existsSync(seen), 15000); await nap(500); return fs.existsSync(seen) ? [...new Set(fs.readFileSync(seen, 'utf8').trim().split('\n'))].join() : '' }
    check('Auto is the default', conf().get('language') === 'auto', conf().get('language'))
    let got = await sent(); check('Auto is sent as auto', got === '[auto]', got)
    got = await sent('vi'); check('Tiếng Việt reaches idev', got === '[vi]', got)
    got = await sent('en'); check('English reaches idev', got === '[en]', got)
    got = await sent('klingon'); check('an unknown value is Auto', got === '[auto]', got)
    await conf().update('language', undefined, true); await vscode.commands.executeCommand('idev.settings'); await nap(3500)
    check('the settings page shows it', await ask('see:.setting-item-label:Language') === 'yes'); await ask('1-settings')
    // Ngôn ngữ của giao diện: đổi là các trang đang mở và cây đổi theo ngay, không phải tải lại cửa sổ.
    const face = async want => { await conf().update('displayLanguage', want, true); await nap(2500) }
    await vscode.commands.executeCommand('workbench.action.closeAllEditors'); await vscode.commands.executeCommand('workbench.view.extension.idev'); await vscode.commands.executeCommand('idev.dashboard'); await nap(3000)
    got = await ask('has:Command center'); check('the interface starts in the language of VS Code', got === 'en', got)
    const words = l => JSON.parse(fs.readFileSync(path.join(__dirname, '../l10n', l + '.json'), 'utf8'))
    for (const l of ['vi', 'ja', 'pt-br']) {
      await face(l); got = await ask('has:' + words(l)['Command center']); check(`an open page turns to ${l}`, got === l, got)
      got = await ask(`see:.pane-header:${words(l).Hosts}`); check(`and so does the tree`, got === 'yes', got); await ask('2-' + l)
    }
    await face('klingon'); got = await ask('has:Command center'); check('an unknown language is Auto', got === 'en', got)
    say('END ok')
  } catch (e) { say('END', e.stack) }
}
