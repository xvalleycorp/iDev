// Hàng đợi tin nhắn và nút chế độ trong khung chat, với hub thật và agent giả. Không tốn token.
const vscode = require('vscode'), fs = require('fs')
const nap = ms => new Promise(r => setTimeout(r, ms))
const until = async (f, ms = 30000) => { const e = Date.now() + ms; while (Date.now() < e) { const x = await f(); if (x) return x; await nap(200) } }
exports.run = async () => {
  const log = process.env.IDEV_TEST_LOG, say = (...a) => fs.appendFileSync(log, a.join(' ') + '\n')
  const ask = async what => { fs.writeFileSync(log + '.want', what); await until(() => !fs.existsSync(log + '.want')); return fs.existsSync(log + '.got') ? fs.readFileSync(log + '.got', 'utf8') : '' }
  const check = (name, ok, more = '') => say(ok ? 'PASS' : 'FAIL', name, ok ? '' : more)
  try {
    const api = await vscode.extensions.getExtension('SteveVU.idev').activate(); await until(() => api.hosts().length)
    const p = await until(() => (api.hosts().find(h => h.name === 'm1')?.info?.projects || []).filter(p => p.booked).map(p => ({ ...p, host: 'm1' }))[0]); await nap(2000)
    const c = await until(() => api.chat.create(p, 'claude').catch(e => { say('…', e.message) }), 20000); await nap(3000)
    const t = api.chat.tabs.get('m1' + c.id), send = text => t.take({ do: 'send', text, images: [] }), posts = [], post = t.post.bind(t); t.post = m => { posts.push(m); post(m) }
    const now = () => posts.findLast(m => m.ev === 'state')
    check('the mode button says how the agent is controlled', await ask('web:Manual') === 'yes'); await nap(500); await ask('1-modes')
    check('Accept edits can be chosen', await ask('web:Accept editsAutomatically accept all file edits') === 'yes'); check('and the agent switches', await until(() => now()?.options.find(o => o.id === 'mode').currentValue === 'acceptEdits', 5000))
    { const got = await ask('shield:'); check('the shield shows the level by its colour, and each level has its own', got === 'edits, 5 levels, 5 colours', got) }
    for (const w of [560, 380, 280]) { const got = await ask(`bar:${w}`); check(`the message box is one frame with one row at ${w} px`, got === 'one row', got); if (w !== 560) await ask(`5-bar-${w}`) }
    await ask('bar:0')
    await send('chào'); await until(() => now()?.state === 'idle' && posts.some(m => m.ev === 'usage'), 8000); await nap(400)
    const got = await ask('foot:'); check('the badge, the short model name and the context ring are in the message bar, none in the header', got === 'C|Claude Code|Model A|42%|42 100|Hybrid,Favorite,New Session', got); await ask('6-ring')
    check('the ring opens context stats and compacts on Compact Now', await ask('web:42%') === 'yes' && await until(() => ask('web:Compact Now').then(x => x === 'yes'), 5000) && await until(() => posts.some(m => m.ev === 'event' && m.e?.t === 'user' && m.e.text === '/compact'), 5000)); await until(() => now()?.state === 'idle', 5000)
    { const plain = await ask('tab:'); check('without a suggestion the box names the agent, and Tab leaves it empty', plain === 'Message Claude Code|', plain)
      await send('đoán'); await until(() => now()?.guess, 8000); await nap(400); await ask('6b-guess'); const got = await ask('tab:'); check('Tab takes the suggested message, and does not send it', got === 'Ừ, sửa đi   ⇥ Tab|Ừ, sửa đi' && now().state === 'idle', got) }
    for (const x of ['slow: đọc phần đặt lịch', 'Thêm test cho giờ khám trùng nhau, rồi chạy lại toàn bộ bài thử của phần đặt lịch và báo số bài hỏng', 'Đổi tên hàm', 'Viết ghi chú']) await send(x)
    await nap(900); await ask('2-queue')
    check('a queued message opens for editing', await ask('web:Edit') === 'yes'); await nap(500); await ask('3-edit')
    check('the queue waits while it is open', await until(() => now().state === 'idle', 8000) && now().queue.length === 3, JSON.stringify(now().queue))
    check('and goes on when it is saved', await ask('web:Save') === 'yes' && await until(() => now().state === 'idle' && !now().queue.length, 8000))
    await send('slow 2'); await send('bỏ tin này'); await nap(600)
    check('a queued message can be deleted', await ask('web:Delete') === 'yes' && await until(() => !now().queue.length, 3000))
    await send('gửi ngay tin này'); await nap(400); check('or sent now', await ask('web:Send Now') === 'yes' && await until(() => !now().queue.length && now().state === 'running', 1500)); await nap(400); await ask('4-now')
    // Máy khởi động lại giữa lượt, rồi máy chưa lên. Bấm nút thật, gõ chữ thật.
    await until(() => now()?.state === 'idle', 8000); const demo = require('path').dirname(process.env.IDEV_TEST_IDEV), die = () => require('child_process').spawnSync('launchctl', ['kill', 'SIGKILL', `gui/${process.getuid()}/${fs.readFileSync(demo + '/label', 'utf8')}`])
    await send('slow: đang làm dở'); await nap(800); posts.length = 0; die()
    check('after a restart the session is back by itself, and says the turn was cut', await until(() => posts.find(m => m.ev === 'full')?.cut, 20000)); await nap(500); await ask('7-cut')
    check('Resume carries on', await ask('web:Resume') === 'yes' && await until(() => posts.some(m => m.ev === 'more' || m.ev === 'event' && m.e.t === 'say'), 5000) && await until(() => now()?.state === 'idle' && !now().cut, 8000))
    fs.writeFileSync(demo + '/down', ''); posts.length = 0; die(); await until(() => posts.some(m => m.ev === 'link' && !m.trying), 15000)
    check('typing works while the host is away', await ask('type:gõ lúc máy chưa lên') === 'yes' && await until(() => posts.some(m => m.ev === 'unsent' && m.held), 3000)); await nap(500); await ask('8-away')
    fs.rmSync(demo + '/down'); let back = false; for (let i = 0; i < 20 && !back; i++) { back = await ask('web:Reconnect') === 'yes'; await nap(300) }
    check('Reconnect brings it back and sends what was held', back && await until(() => posts.some(m => m.ev === 'event' && m.e.text === 'gõ lúc máy chưa lên') && posts.some(m => m.ev === 'sent'), 15000)); await nap(700); await ask('9-back')
    // Trang Plan mở lúc máy chưa lên, như sau khi khởi động lại: tự đọc khi máy lên, và mất nối thì vẫn giữ thứ đã đọc.
    { const l = () => api.chat.links.get('m1'), plan = () => api.plan.tabs.get('m1' + p.path), heard = []; fs.writeFileSync(demo + '/down', ''); die(); await until(() => !l().up, 10000)
      api.plan.open(p); const pp = plan().post.bind(plan()); plan().post = m => { heard.push(m); pp(m) }
      check('Plan says the host is away, not a red error', await until(() => heard.some(m => m.ev === 'away' && m.why), 8000) && !heard.some(m => m.ev === 'oops')); await nap(500); await ask('11-plan-away')
      fs.rmSync(demo + '/down'); back = false; for (let i = 0; i < 20 && !back; i++) { back = await ask('web:Reconnect') === 'yes'; await nap(300) }
      check('and reads the plan once the host is up', back && await until(() => heard.some(m => m.ev === 'plan'), 15000)); await until(() => l().up, 15000); await nap(2500); await ask('12-plan-back')
      heard.length = 0; fs.writeFileSync(demo + '/down', ''); await plan().load(); await nap(400); await ask('13-plan-kept'); fs.rmSync(demo + '/down')
      check('it comes back without a click', heard.some(m => m.ev === 'away') && await until(() => heard.some(m => m.ev === 'plan'), 12000)); await nap(500); await ask('14-plan-same'); plan().panel.dispose(); await nap(300); t.panel.reveal(); await nap(500) }

    // Favorites: bấm sao trên đầu khung chat, nhóm hiện ngang hàng với các máy, còn đó khi máy chưa nối được.
    const favs = () => api.views['idev.sessions']().find(n => n.label === 'Favorites'); await vscode.commands.executeCommand('idev.sessions.focus')
    check('no Favorites group while there are none', !favs())
    check('the star in the header adds the session', await ask('web:Favorite') === 'yes' && await until(() => favs()?.kids.length === 1, 5000)); await nap(700); await ask('10-favorite')
    { const top = api.views['idev.sessions']().map(n => n.label), k = favs().kids[0]; check('beside the hosts, and it says where the session is', top.indexOf('Favorites') < top.indexOf('m1') && k.description.startsWith(`${p.name} · m1 · `), top.join() + ' ' + k.description)
      t.panel.dispose(); await nap(400); await vscode.commands.executeCommand(k.command.command, ...k.command.arguments); check('one click opens it', await until(() => api.chat.tabs.get('m1' + c.id)?.panel.active, 5000)) }
    { const l = api.chat.links.get('m1'); api.chat.links.delete('m1'); const k = favs()?.kids[0]; check('it is listed before the host is connected', k?.description.endsWith('not connected') && k.label !== 'Session', k?.description); api.chat.links.set('m1', l) }
    await nap(1500); check('the same star takes it off', await ask('web:Favorite') === 'yes' && await until(() => !favs(), 5000))
    // Màu như Finder, và tìm trên cây.
    { const roots = () => api.views['idev.sessions'](), flat = (ns = roots()) => ns.flatMap(n => [n, ...flat(n.kids || [])]), node = f => flat().find(f), proj = () => node(n => n.label === p.name && /^project/.test(n.contextValue)), ses = () => node(n => n.contextValue?.startsWith('chat') && n.data.id === c.id), task = () => node(n => n.contextValue?.startsWith('task')), col = n => n.resourceUri?.path.split('/')[1] || ''
      const all = [proj(), ses(), task()]; await vscode.commands.executeCommand('idev.colorRed', all[0], all); check('a color goes on a project, a session and a task at once', await until(() => col(proj()) === 'red' && col(ses()) === 'red' && col(task()) === 'red', 5000), [proj(), ses(), task()].map(col).join())
      await vscode.commands.executeCommand('idev.colorBlue', ses()); check('and can be changed one by one', await until(() => col(ses()) === 'blue' && col(proj()) === 'red', 5000)); await nap(700); await ask('15-colors')
      const names = q => api.find.search(roots(), q).map(t => t.n.label), kinds = q => api.find.search(roots(), q).map(t => t.n.contextValue.split(' ')[0])
      check('search does not need accents', names('dat coc').some(n => /Đặt cọc/.test(n)), names('dat coc').join()); check('a project comes first, before what is in it', names('dat-lich')[0] === 'dat-lich' && !kinds('dat-lich').includes('chat'), names('dat-lich').join())
      check('words can name the project and the thing in it', kinds('dat-lich session').join() === 'chat', kinds('dat-lich session').join()); check('or a color', names('color:blue').join() === 'chào' && names('color:red').length === 2, names('color:red').join())
      await vscode.commands.executeCommand('idev.search'); await nap(500); await ask('16-search'); await ask('text:chao'); await nap(500); await ask('17-found'); api.chat.tabs.get('m1' + c.id)?.panel.dispose(); await nap(300); await ask('key:Enter'); check('Enter opens the best match', await until(() => api.chat.tabs.get('m1' + c.id)?.panel.active, 5000))
      await vscode.commands.executeCommand('idev.search'); await nap(400); await ask('text:trang-chu'); await nap(400); await ask('key:Enter'); check('or shows it in the tree', await until(() => api.trees['idev.sessions'].selection[0]?.label === 'trang-chu', 5000), api.trees['idev.sessions'].selection[0]?.label)
      await vscode.commands.executeCommand('idev.search'); await nap(400); await ask('text:hoan coc'); await nap(400); await ask('click:.quick-input-list .monaco-list-row:in the Tree'); await nap(900); await ask('18-filtered')
      check('the tree can show only what matches', flat().filter(n => /^(chat|task)( |$)/.test(n.contextValue || '')).every(n => /Hoàn cọc/.test(n.label)) && flat().some(n => /Hoàn cọc/.test(n.label)) && /hoan coc/.test(api.trees['idev.sessions'].message), flat().map(n => n.label).join())
      await vscode.commands.executeCommand('idev.clearSearch'); check('and everything again', !!ses() && !api.trees['idev.sessions'].message)
      await vscode.commands.executeCommand('idev.colorNone', proj(), [proj(), ses(), task()]); check('No Color takes them off', await until(() => !col(proj()) && !col(ses()) && !col(task()), 5000)); api.chat.open('m1', c.id); await nap(500) }
    const at = fs.mkdtempSync(log + '-ext'), put = v => fs.writeFileSync(at + '/extensions.json', JSON.stringify([{ identifier: { id: 'a.b' }, version: '9.0.0' }, { identifier: { id: 'stevevu.idev' }, version: v }]))
    put('0.9.0'); const old = api.stale(at, '0.8.0'); put('0.8.0'); check('a window knows when a newer iDev is installed', old === '0.9.0' && api.stale(at, '0.8.0') === '' && api.stale('/nowhere', '0.8.0') === '')
    say('END ok')
  } catch (e) { say('END', e.stack) }
}
