// Ảnh giới thiệu và ảnh cho trang hướng dẫn, chụp từ iDev thật với dữ liệu hư cấu của shots-demo.py.
const vscode = require('vscode'), fs = require('fs')
const nap = ms => new Promise(r => setTimeout(r, ms))
const until = async (f, ms = 30000) => { const e = Date.now() + ms; while (Date.now() < e) { const x = await f(); if (x) return x; await nap(300) } }
exports.run = async () => {
  const log = process.env.IDEV_TEST_LOG, say = (...a) => fs.appendFileSync(log, a.join(' ') + '\n'), go = (c, ...a) => vscode.commands.executeCommand(c, ...a)
  const ask = async what => { fs.writeFileSync(log + '.want', what); await until(() => !fs.existsSync(log + '.want')); return fs.existsSync(log + '.got') ? fs.readFileSync(log + '.got', 'utf8') : '' }
  try {
    const api = await (await until(() => vscode.extensions.getExtension('SteveVU.idev'))).activate(); await until(() => ['laptop', 'build-server', 'mac-mini'].every(h => api.chat.links.get(h)?.up))
    // forwards của cổng giả không có đầu kia: không ảnh hưởng ảnh.
    await go('workbench.view.extension.idev'); await nap(1000); await go('idev.hosts.focus'); await nap(800); api.run.refreshQuotas(); await api.refresh(); await nap(2500)
    for (let i = 0; i < 2; i++) await go('workbench.action.increaseViewWidth')
    await ask('click:.pane-header:Files'); await go('idev.sessions.focus'); await go('idev.dashboard'); await nap(2500); await go('notifications.clearAll'); await nap(5500); await ask('overview')
    await go('idev.openSession', { data: { host: 'build-server', id: 'webhook' } }); await nap(2500); say('context', await ask('web:42%')); await nap(1200); await ask('chat')
    await go('idev.show', { data: api.hosts().find(h => h.name === 'build-server').info.tasks.map(t => ({ ...t, host: 'build-server', call: t.project }))[0] }); await nap(2500); await ask('challenge')
    const pay = api.hosts().find(h => h.name === 'build-server').info.projects.find(p => p.name === 'payments-api')
    await go('idev.plan', { data: { ...pay, host: 'build-server' } }); await nap(6000); await ask('plan'); say('items', await ask('web:All Items')); await nap(2000); await ask('items')
    await go('idev.cost'); await nap(5000); await ask('cost')
    say('project', await ask('web:payments-api')); await nap(1500); say('extras', await ask('open:.extras h2')); await nap(800); await ask('tokens')
    say('END ok')
  } catch (e) { say('END', e.stack) }
}
