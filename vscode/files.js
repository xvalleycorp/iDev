// Files: cây tệp của một dự án ở bất kỳ máy nào, chỉ đọc. Dữ liệu tới từ hub của máy đó (bin/idev_files.py).
const vscode = require('vscode')
const path = require('path').posix
const chat = require('./chat')
const { tr } = require('./words')

const EVERY = 10000 // đang nhìn thì hỏi lại mỗi ngần này, vì agent sửa tệp bất cứ lúc nào
const COLOR = { M: 'modified', A: 'added', U: 'untracked', D: 'deleted', C: 'conflicting', I: 'ignored' }, say = k => ({ M: tr('Changed'), A: tr('Added'), U: tr('New, not in git yet'), D: tr('Deleted'), C: tr('Conflict'), I: tr('Ignored by git') })[k]
let o, ctx, view, at = null, dirs = new Map(), git = {}, sig = '', problem = '', timer, marks = new Map()
const open = new Set(['']), changed = new vscode.EventEmitter(), painted = new vscode.EventEmitter(), written = new vscode.EventEmitter(), stamps = new Map()

const ask = (p, what, more) => chat.link(p.host).ask('tree', { do: what, path: p.path, ...more }).catch(e => { throw /no such session/.test(e.message) ? new Error(tr('{0} is still running the previous iDev. It switches by itself once no session is working there.', p.host)) : e })
const badge = name => vscode.Uri.from({ scheme: 'idev-item', authority: at.host, path: path.join(at.path, name) }) // chỉ để có biểu tượng và màu
const same = (a, b) => a && b && a.host === b.host && a.path === b.path

// Trạng thái git của từng dòng; thư mục lấy màu của thứ đã đổi bên trong.
function mark() {
  const next = new Map(), put = (name, k, own) => { const key = badge(name).toString(), was = next.get(key); if (!was || own || (was.k === 'I') || k === 'C') next.set(key, { k, own }) }
  for (const [raw, k] of Object.entries(git)) {
    const name = raw.replace(/\/$/, ''); put(name, k, true)
    if (k !== 'I') for (let d = path.dirname(name); d !== '.'; d = path.dirname(d)) if (!next.get(badge(d).toString())?.own) put(d, k === 'C' ? 'C' : 'M', false)
  }
  marks = next
}
function stateOf(name) { // tệp trong thư mục mới hay bị bỏ qua thì theo thư mục đó
  if (git[name]) return git[name]
  for (let d = name; d !== '.'; d = path.dirname(d)) if (git[d + '/']) return git[d + '/']
  return ''
}

async function load(names) {
  const p = at, got = await ask(p, 'dir', { paths: names }); if (!same(p, at)) return false
  for (const [k, v] of Object.entries(got.dirs)) dirs.set(k, v)
  git = got.git; mark(); return true
}

// Đọc lại mọi thư mục đang mở; có gì đổi mới vẽ.
async function refresh() {
  clearTimeout(timer)
  if (at) {
    try {
      const names = [...open]
      if (await load(names)) {
        const now = JSON.stringify([names.map(n => [n, dirs.get(n)]), git])
        if (now !== sig || problem) { sig = now; problem = ''; changed.fire(); painted.fire(undefined) }
        await touched()
      }
    } catch (e) { if (problem !== e.message) { problem = e.message; changed.fire() } }
  }
  if (view.visible) { clearTimeout(timer); timer = setTimeout(refresh, EVERY) }
}

// Tệp đang mở mà agent vừa sửa thì nạp lại.
async function touched() {
  for (const d of vscode.workspace.textDocuments.filter(d => d.uri.scheme === 'idev-file' && !d.isClosed)) {
    const was = stamps.get(d.uri.toString()), now = await stat(d.uri).catch(() => null)
    if (now && was && was !== now.mtime) written.fire([{ type: vscode.FileChangeType.Changed, uri: d.uri }])
  }
}

function show(p) {
  if (!p?.host || !p.path || same(p, at)) return
  at = { host: p.host, path: p.path, name: p.name || path.basename(p.path) }
  dirs = new Map(); git = {}; sig = ''; problem = ''; marks = new Map(); open.clear(); open.add('')
  ctx.workspaceState.update('files', at); view.description = `${at.name} · ${at.host}`; view.message = undefined; changed.fire()
  return refresh()
}

const tree = {
  onDidChangeTreeData: changed.event,
  async getChildren(n) {
    if (!at) return n ? [] : [Object.assign(new vscode.TreeItem(tr('Choose Project')), { iconPath: new vscode.ThemeIcon('folder-opened'), tooltip: tr('Click a project above to see its files here.'), description: tr('Click a project above to see its files here.'), command: { command: 'idev.filesOf', title: '' } })]
    if (problem && !n) return [Object.assign(new vscode.TreeItem(problem), { iconPath: new vscode.ThemeIcon('warning', new vscode.ThemeColor('list.warningForeground')), tooltip: problem })]
    const here = n ? n.rel : ''; open.add(here)
    if (!dirs.has(here)) { try { if (!await load([here])) return [] ; painted.fire(undefined) } catch (e) { if (!n) { problem = e.message; return tree.getChildren() } throw e } }
    const d = dirs.get(here); if (d.error) return [Object.assign(new vscode.TreeItem(d.error), { iconPath: new vscode.ThemeIcon('lock') })]
    const self = chat.links.get(at.host)?.self
    return [...d.rows.map(([name, kind, link]) => {
      const rel = path.join(here, name), dir = kind === 'd', uri = badge(rel), s = stateOf(rel), x = new vscode.TreeItem(uri, dir ? 1 : 0)
      return Object.assign(x, {
        id: at.host + at.path + '/' + rel, rel, p: at, label: name, iconPath: dir ? vscode.ThemeIcon.Folder : vscode.ThemeIcon.File, description: link ? tr('link') : '', tooltip: [rel, say(s)].filter(Boolean).join('\n'),
        contextValue: `${dir ? 'dir' : 'file'} ${self ? 'here' : 'away'}${!dir && 'MACD'.includes(s || '-') ? ' changed' : ''}`, ...(dir ? {} : { command: { command: 'idev.openFile', title: '', arguments: [at, rel] } }),
      })
    }), ...(d.more ? [Object.assign(new vscode.TreeItem(tr('{0} more not shown', d.more)), { iconPath: new vscode.ThemeIcon('ellipsis') })] : [])]
  },
  getTreeItem: n => n,
}

// ---------------------------------------------------------------- mở tệp ở máy khác, chỉ đọc

function where(uri) { // dự án chứa tệp này: gốc sâu nhất khớp
  const roots = [...o.projects(), ...chat.chats(), ...(at ? [at] : [])].filter(p => p.host === uri.authority && (uri.path + '/').startsWith(p.path + '/')).sort((a, b) => b.path.length - a.path.length)
  if (!roots.length) throw vscode.FileSystemError.FileNotFound(uri)
  return [roots[0], path.relative(roots[0].path, uri.path)]
}
const stat = async uri => { const [p, name] = where(uri); return ask(p, 'stat', { name }) }
const disk = {
  onDidChangeFile: written.event, watch: () => ({ dispose() {} }),
  async stat(uri) { try { const s = await stat(uri); stamps.set(uri.toString(), s.mtime); return { type: s.dir ? 2 : 1, ctime: 0, mtime: s.mtime, size: s.size, permissions: vscode.FilePermission.Readonly } } catch (e) { throw /No such file/.test(e.message) ? vscode.FileSystemError.FileNotFound(uri) : vscode.FileSystemError.Unavailable(e.message) } },
  async readFile(uri) { const [p, name] = where(uri); try { return Buffer.from(await ask(p, 'data', { name }), 'base64') } catch (e) { throw vscode.FileSystemError.Unavailable(e.message) } },
  readDirectory: () => [],
  ...Object.fromEntries(['createDirectory', 'writeFile', 'delete', 'rename'].map(k => [k, uri => { throw vscode.FileSystemError.NoPermissions(tr('Read-only here. Open the project to edit its files.')) }])),
}

const DO = {
  openFile: (p, rel) => vscode.commands.executeCommand('vscode.open', chat.fileUri(p, rel), { preview: true }), // vscode.open để ảnh, PDF mở bằng đúng trình xem
  filesHere: async n => { await show(n.data); await vscode.commands.executeCommand('idev.files.focus') },
  filesOf: async () => { const p = await o.pickProject(null, tr('Switch Files To')); if (p) await show(p) },
  filesRefresh: () => refresh(),
  goToFile: async () => {
    if (!at) await DO.filesOf(); if (!at) return
    const p = at, names = await ask(p, 'names')
    const x = await vscode.window.showQuickPick(names.map(n => ({ label: path.basename(n), description: path.dirname(n) === '.' ? '' : path.dirname(n), n })), { title: tr('Go to File in {0}', p.name), matchOnDescription: true })
    if (x) await DO.openFile(p, x.n)
  },
  fileChanges: async n => o.page(`${n.rel}.diff`, await ask(n.p, 'diff', { name: n.rel }) || tr('No changes since the last commit.'), 'diff'),
  filePath: n => vscode.env.clipboard.writeText(path.join(n.p.path, n.rel)),
  fileRelative: n => vscode.env.clipboard.writeText(n.rel),
  fileFinder: n => vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(path.join(n.p.path, n.rel))),
}

function activate(context, tools) {
  ctx = context; o = tools
  view = vscode.window.createTreeView('idev.files', { treeDataProvider: tree, showCollapseAll: true })
  ctx.subscriptions.push(view, changed, painted, written, { dispose: () => clearTimeout(timer) },
    view.onDidChangeVisibility(e => { if (e.visible) refresh(); else clearTimeout(timer) }),
    view.onDidCollapseElement(e => { for (const d of [...open]) if (d === e.element.rel || d.startsWith(e.element.rel + '/')) { open.delete(d); dirs.delete(d) } }),
    vscode.window.registerFileDecorationProvider({ onDidChangeFileDecorations: painted.event, provideFileDecoration: u => {
      if (u.scheme !== 'idev-item' || !at) return
      const m = marks.get(u.toString()), k = m?.k || stateOf(path.relative(at.path, u.path)); if (!k) return
      return { badge: k === 'I' ? undefined : m && !m.own ? '●' : k, color: new vscode.ThemeColor(`gitDecoration.${COLOR[k]}ResourceForeground`), tooltip: m && !m.own ? tr('Contains changes') : say(k) }
    } }),
    vscode.workspace.registerFileSystemProvider('idev-file', disk, { isReadonly: true, isCaseSensitive: true }))
  const was = ctx.workspaceState.get('files'); if (was) show(was)
}

const name = () => { view.title = tr('Files') }
module.exports = { activate, name, show, refresh, tree, DO, current: () => at, view: () => view, state: stateOf }
