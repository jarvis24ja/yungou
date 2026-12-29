import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import { repo, repositoryId, homepage, network, run, github, pages, verifyOnline } from './network.mjs'
import { projectFiles, writeFiles } from './pages.mjs'
import { allowed } from './publisher/protocol.mjs'
import { prepareRelease, exportChecked, latestDesign } from './fig-release.mjs'
import { share } from './share.mjs'

const root = path.resolve(import.meta.dirname, '..')
const remote = 'https://github.com/' + repo + '.git'
const cache = path.join(root, '.work', 'pages.git')
const generated = [
  'data/catalog.json',
  'data/design.json',
  'data/overrides.json',
  '原型连线.tsv',
  '页面索引.html'
]
export const managed = (name) =>
  generated.includes(name) ||
  ['docs/.nojekyll', 'docs/version.json'].includes(name) ||
  (/^(docs|site)\//.test(name) && allowed(name.slice(5)))
export function safeContent(content) {
  for (const [name, bytes] of content) {
    if (!managed(name) || name.includes('..')) throw Error('已阻止上传意外文件 ' + name)
    if (/\.(js|json|html|tsv|css)$/.test(name)) {
      const src = bytes.toString()
      if (
        /(?:-----BEGIN [^\n]*PRIVATE KEY-----|github_pat_[\w]{25,}|gh[pousr]_[A-Za-z0-9_]{30,}|figd_[a-zA-Z0-9_-]{20,}|\/Users\/[^/]+\/|file:\/\/)/i.test(
          src
        )
      )
        throw Error('文件可能含私密信息，已取消上传。请检查 ' + name)
    }
  }
}
function localVersion() {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, 'docs/version.json'))).id
  } catch {
    return ''
  }
}
export function checkVersion(base, upstream, planned) {
  if (!/^[0-9a-f]{64}$/.test(upstream) || (base !== upstream && upstream !== planned))
    throw Error('仓库已有其他版本，已停止覆盖。请下载最新工作台，再放入你的新设计稿。')
}
export function gitCommand(storage, tmp, args, input) {
  return run(
    'git',
    [
      '-c',
      'credential.helper=',
      '-c',
      'credential.helper=!gh auth git-credential',
      '-c',
      'core.hooksPath=' + path.join(tmp, '.no-hooks'),
      '-c',
      'core.autocrlf=false',
      '-c',
      'commit.gpgSign=false',
      '-c',
      'pack.useSparse=false',
      '-c',
      'http.lowSpeedLimit=64',
      '-c',
      'http.lowSpeedTime=40',
      '-c',
      'http.postBuffer=67108864',
      '-c',
      'http.version=HTTP/1.1',
      '--git-dir=' + storage,
      '--work-tree=' + tmp,
      ...args
    ],
    { cwd: tmp, input, timeout: 180000 }
  )
}
export function stageVersion({ storage, tmp, upstreamUrl, content, id, base, user }) {
  const git = (args, input) => gitCommand(storage, tmp, args, input)
  if (!fs.existsSync(storage)) run('git', ['init', '--bare', '--quiet', storage])
  if (!fs.lstatSync(storage).isDirectory()) throw Error('本地缓存目录异常。')
  console.log('正在核对 GitHub 远端版本')
  git(['fetch', '--no-tags', '--depth=1', upstreamUrl, 'refs/heads/main'])
  const parent = git(['rev-parse', 'FETCH_HEAD']).trim()
  // Record the fetched head as a local ref so Git can negotiate an incremental push.
  git(['update-ref', 'refs/heads/main', parent])
  const upstream = JSON.parse(git(['show', parent + ':docs/version.json'])).id
  checkVersion(base, upstream, id)
  safeContent(content)
  git(['read-tree', parent])
  writeFiles(tmp, content)
  const prior = git(['ls-tree', '-r', '-z', '--name-only', parent, '--', 'site', 'docs']).split('\0')
  const expired = prior.filter((f) => managed(f) && !content.has(f))
  if (expired.length) git(['update-index', '--force-remove', '-z', '--stdin'], expired.join('\0') + '\0')
  git(['add', '-f', '--pathspec-from-file=-', '--pathspec-file-nul'], [...content.keys()].join('\0') + '\0')
  const tree = git(['write-tree']).trim()
  if (tree === git(['rev-parse', parent + '^{tree}']).trim()) {
    console.log('仓库内容相同，无需新提交。')
    return null
  }
  const changed = git(['diff-tree', '--no-commit-id', '-r', '-z', '--name-only', parent, tree])
    .split('\0')
    .filter(Boolean)
  if (changed.some((name) => !managed(name))) throw Error('文件范围异常，已取消。')
  const email = user.id + '+' + user.login + '@users.noreply.github.com'
  const commit = git([
    '-c',
    'user.name=' + user.login,
    '-c',
    'user.email=' + email,
    'commit-tree',
    tree,
    '-p',
    parent,
    '-m',
    '同步云构设计与网站 ' + id.slice(0, 12)
  ]).trim()
  console.log('准备更新 ' + changed.length + ' 个文件，版本 ' + id.slice(0, 12))
  return commit
}
async function deploy(release, user) {
  const { id, content } = projectFiles(release)
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yungou-pages-'))
  try {
    const commit = stageVersion({
      storage: cache,
      tmp,
      upstreamUrl: remote,
      content,
      id,
      base: localVersion(),
      user
    })
    if (commit) {
      console.log('正在提交到 ' + repo + ' 的 main 分支')
      for (let i = 0; i < 2; i++) {
        try {
          gitCommand(cache, tmp, ['push', remote, commit + ':refs/heads/main'])
          break
        } catch (err) {
          const result = gitCommand(cache, tmp, ['ls-remote', remote, 'refs/heads/main']).split(/\s/)[0]
          if (result === commit) break
          if (i || result !== gitCommand(cache, tmp, ['rev-parse', commit + '^']).trim()) throw err
          console.log('网络中断，已确认远端未变化，正在重试同一提交。')
        }
      }
      gitCommand(cache, tmp, ['update-ref', 'refs/heads/main', commit])
      console.log('提交已上传 ' + commit.slice(0, 9))
    }
    // Keep a local mirror of the public folder. Never clean unrelated files.
    const docs = path.join(root, 'docs')
    fs.mkdirSync(docs, { recursive: true })
    for (const folder of ['', 'images', 'media']) {
      const dir = path.join(docs, folder)
      if (fs.existsSync(dir) && !fs.lstatSync(dir).isDirectory()) throw Error('本机 docs 目录异常')
    }
    for (const f of fs.readdirSync(docs, { recursive: true })) {
      const name = 'docs/' + f.replaceAll(path.sep, '/')
      if (managed(name) && !content.has(name) && fs.lstatSync(path.join(root, name)).isFile())
        fs.unlinkSync(path.join(root, name))
    }
    for (const [name, bytes] of content)
      if (name.startsWith('docs/')) {
        const dest = path.join(root, name)
        if (fs.lstatSync(dest, { throwIfNoEntry: false })?.isSymbolicLink())
          throw Error('本机文件异常 ' + name)
        writeFiles(root, new Map([[name, bytes]]))
      }
  } finally {
    fs.rmSync(tmp, { force: true, recursive: true })
  }
  console.log('等待 GitHub Pages 更新，正在匿名检查网页…')
  await verifyOnline(id, 24)
  console.log('已核对公开网站 ' + homepage + ' · ' + id.slice(0, 12))
}
export function account() {
  const user = github('user')
  const info = github('repos/' + repo)
  if (info.id !== repositoryId) throw Error('仓库编号不匹配，已停止。请检查改名后的 GitHub 账号和仓库归属。')
  if (!info.permissions?.push || info.full_name !== repo || info.default_branch !== 'main' || info.private)
    throw Error('此账号没有发布权限，或仓库设置已变化。预览和生成访客包仍然可用。')
  return { login: user.login, id: user.id }
}
export function lock() {
  fs.mkdirSync('.work', { recursive: true })
  const name = '.work/busy.json'
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      fs.writeFileSync(name, JSON.stringify({ pid: process.pid }), { flag: 'wx' })
      return () => fs.unlinkSync(name)
    } catch (e) {
      if (e.code !== 'EEXIST') throw e
      const pid = JSON.parse(fs.readFileSync(name)).pid
      try {
        process.kill(pid, 0)
      } catch (err) {
        if (err.code === 'ESRCH') {
          fs.unlinkSync(name)
          continue
        }
        throw err
      }
      throw Error('有任务正在运行，请等待它结束。')
    }
  }
  throw Error('未取得工作台任务锁。')
}
export async function task(action) {
  process.chdir(root)
  if (action === 'check') {
    const id = await verifyOnline()
    console.log('公开网站可访问 ' + homepage + ' · ' + id.slice(0, 12))
    if (id !== localVersion()) throw Error('线上与本机 docs 版本不同，请检查 GitHub Pages 部署状态。')
    return
  }
  if (action === 'account') {
    console.log('已连接 GitHub · ' + account().login)
    return
  }
  const releaseLock = lock()
  try {
    const publishing = ['publish', 'publish-current', 'cloud-publish'].includes(action)
    let user
    if (publishing) {
      console.log('检查 GitHub 账号和发布目录')
      user = account()
      pages()
      console.log('已连接 GitHub · ' + user.login)
    }
    let release
    if (action === 'publish' || action === 'preview') {
      const design = latestDesign()
      const cloud = fs.statSync('.work/cloud.json', { throwIfNoEntry: false })
      if (cloud && fs.statSync(design.file).mtimeMs <= cloud.mtimeMs)
        throw Error('此副本早于最近的云端文字导入。请在 Figma 重新保存完整副本后再试。')
      console.log('读取最新 Figma 副本 · ' + path.basename(design.file))
      process.env.YUNGOU_EXPORT_ONLY = '1'
      release = await prepareRelease()
    } else if (['share', 'publish-current', 'cloud-preview', 'cloud-publish'].includes(action)) {
      if (action.startsWith('cloud-')) {
        const { importCloud } = await import('./figma-cloud.mjs')
        await importCloud(fs.readFileSync(0, 'utf8').trim())
      }
      process.env.YUNGOU_EXPORT_ONLY = '1'
      release = await exportChecked()
    } else throw Error('不支持的任务')
    if (publishing) await deploy(release, user)
    else if (action === 'share') share(release)
    else console.log('本机预览已更新，未上传。')
  } finally {
    releaseLock()
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv[2] === 'login')
      run('gh', ['auth', 'login', '--hostname', 'github.com', '--git-protocol', 'https', '--web'], {
        stdio: 'inherit',
        timeout: 930000,
        env: { ...network(), GODEBUG: 'http2client=0' }
      })
    else await task(process.argv[2] || 'publish')
  } catch (e) {
    console.error(e.message)
    process.exitCode = 1
  }
}
