import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomBytes } from 'node:crypto'
import { spawn } from 'node:child_process'
import { app } from './server.mjs'
import { repo, homepage, designUrl } from './network.mjs'

const root = path.resolve(import.meta.dirname, '..')
const policy =
  "default-src 'self'; base-uri 'none'; object-src 'none'; form-action 'none'; frame-ancestors 'none'; img-src 'self' data:; script-src 'self'; style-src 'self'; connect-src 'self'"
const actions = [
  'account',
  'check',
  'login',
  'preview',
  'publish',
  'publish-current',
  'share',
  'cloud-preview',
  'cloud-publish'
]
function latest(dir, filter) {
  try {
    if (!fs.lstatSync(dir).isDirectory()) return
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter(filter)
      .map((f) => {
        const { size, mtimeMs } = fs.lstatSync(path.join(dir, f.name))
        return { name: f.name, size, time: mtimeMs }
      })
      .sort((a, b) => b.time - a.time)[0]
  } catch {
    return null
  }
}
function visitFile() {
  const f = latest(
    '分享',
    (d) =>
      d.isDirectory() &&
      /^[0-9a-f]{12}$/.test(d.name) &&
      fs.lstatSync(path.join('分享', d.name, '云构访客版.zip'), { throwIfNoEntry: false })?.isFile()
  )
  return f ? path.join('分享', f.name, '云构访客版.zip') : null
}
const launch = (file) => {
  const command =
    process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer.exe' : 'xdg-open'
  const child = spawn(command, [file], { stdio: 'ignore', detached: true })
  child.on('error', () => console.error('请手动打开 ' + file))
  child.unref()
}
function listen(server) {
  return new Promise((resolve, reject) =>
    server
      .once('error', reject)
      .listen(0, '127.0.0.1', () => resolve('http://127.0.0.1:' + server.address().port))
  )
}
function clean(text) {
  return text
    .replaceAll(root, '项目')
    .replace(/(github_pat_|gh[pousr]_|figd_)[A-Za-z0-9_-]{14,}/g, '[已隐藏]')
    .replace(/\x1B\[[0-9;?]*[A-Za-z]/g, '')
}
export async function serve({ open = false, autoCheck = true } = {}) {
  process.chdir(root)
  fs.mkdirSync('设计稿', { recursive: true })
  const nonce = randomBytes(32).toString('hex')
  const preview = app()
  const previewURL = await listen(preview)
  const info = {
    repo,
    homepage,
    designUrl,
    preview: previewURL + '/',
    account: '',
    auth: 'waiting',
    online: '',
    verified: 0
  }
  let job = { phase: 'idle', lines: [] },
    running
  function start(action, token) {
    const item = (job = { action, phase: 'working', lines: [], started: Date.now() })
    const child = spawn(process.execPath, ['scripts/github.mjs', action], {
      cwd: root,
      stdio: ['pipe', 'pipe', 'pipe']
    })
    running = child
    child.stdin.on('error', () => {})
    child.stdin.end(token || '')
    const append = (line) => {
      const s = clean(line.trim())
      if (
        !s ||
        /^(TAP version|ok \d|#|\d+\.\.|---|\.\.\.|duration_ms:|type:|at |\(Use .node|\(node:)/.test(s)
      )
        return
      const account = s.match(/已连接 GitHub · ([-\w]+)/)
      if (account) {
        info.account = account[1]
        info.auth = 'ok'
      }
      const verified = s.match(/(?:已核对公开网站|公开网站可访问) .* · ([0-9a-f]{12})/)
      if (verified) {
        info.online = verified[1]
        info.verified = Date.now()
      }
      if (s.includes('one-time code:')) {
        item.device = s.match(/\b[A-Z0-9]{4}-[A-Z0-9]{4}\b/)?.[0]
        return
      }
      item.lines.push(s.slice(0, 360))
      if (item.lines.length > 55) item.lines.shift()
    }
    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding('utf8')
      let buffer = ''
      stream.on('data', (val) => {
        const rows = (buffer + val).split(/[\r\n]/)
        buffer = rows.pop()
        rows.forEach(append)
      })
      stream.on('end', () => {
        if (buffer) append(buffer)
      })
    }
    child.on('error', (err) => append(err.message))
    child.on('close', (code) => {
      running = null
      item.phase = code === 0 ? 'done' : 'failed'
      item.finished = Date.now()
      delete item.device
      if (action === 'account' && code !== 0) {
        info.auth = 'unknown'
        info.account = ''
      }
      if (action === 'check' && code !== 0) info.verified = 0
      if (action === 'login' && code === 0) start('account')
    })
  }
  async function background(action) {
    const child = spawn(process.execPath, ['scripts/github.mjs', action], {
      cwd: root,
      stdio: ['ignore', 'pipe', 'ignore']
    })
    let result = ''
    child.stdout.on('data', (d) => {
      result += d
    })
    child.on('error', () => {})
    child.on('close', (code) => {
      if (action === 'account' && info.auth === 'waiting') {
        info.account = code === 0 ? result.match(/已连接 GitHub · ([-\w]+)/)?.[1] || '' : ''
        info.auth = info.account ? 'ok' : 'unknown'
      }
      if (action === 'check' && code === 0 && !info.verified) {
        info.online = result.match(/ · ([0-9a-f]{12})/)?.[1] || ''
        if (info.online) info.verified = Date.now()
      }
    })
  }
  const server = http.createServer(async (req, res) => {
    const origin = 'http://127.0.0.1:' + server.address().port
    const send = (code, value = '', mime = 'application/json; charset=utf-8') => {
      res.writeHead(code, { 'Content-Type': mime })
      res.end(typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value))
    }
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Content-Security-Policy', policy)
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader('X-Frame-Options', 'DENY')
    try {
      if (req.headers.host !== origin.slice(7) || (req.headers.origin && req.headers.origin !== origin))
        return send(403)
      const name = req.url
      if (req.method === 'GET') {
        if (name === '/run') return send(405)
        if (name === '/')
          return send(
            200,
            fs.readFileSync('studio/index.html', 'utf8').replace('__SESSION__', nonce),
            'text/html; charset=utf-8'
          )
        const assets = new Map([
          ['/ui.js', 'text/javascript; charset=utf-8'],
          ['/style.css', 'text/css; charset=utf-8'],
          ['/roof.webp', 'image/webp']
        ])
        if (assets.has(name)) return send(200, fs.readFileSync('studio' + name), assets.get(name))
        if (name === '/visitor.zip') {
          const target = visitFile()
          if (!target || req.headers['sec-fetch-site'] === 'cross-site') return send(404)
          res.setHeader(
            'Content-Disposition',
            "attachment; filename=Yungou.zip; filename*=UTF-8''" + encodeURIComponent('云构访客版.zip')
          )
          return send(200, fs.readFileSync(target), 'application/zip')
        }
        if (name === '/state' && req.headers['x-yungou'] === nonce) {
          const file = latest(
            '设计稿',
            (d) => d.isFile() && !d.name.startsWith('.') && d.name.endsWith('.fig')
          )
          let frames = 0,
            version = ''
          try {
            frames = JSON.parse(fs.readFileSync('data/design.json')).length
            version = JSON.parse(fs.readFileSync('docs/version.json')).id.slice(0, 12)
          } catch {}
          return send(200, {
            ...info,
            job,
            file,
            frames,
            version,
            archive: !!visitFile(),
            canOpen: process.platform === 'darwin'
          })
        }
        return send(404)
      }
      if (req.method !== 'POST' || name !== '/run') return send(405)
      if (
        req.headers.origin !== origin ||
        req.headers['x-yungou'] !== nonce ||
        req.headers['content-type'] !== 'application/json'
      )
        return send(403)
      let raw = ''
      for await (const data of req) {
        raw += data
        if (raw.length > 1024) return send(413)
      }
      const { action, token } = JSON.parse(raw)
      const folders = new Map([
        ['folder', '设计稿'],
        ['guide', '00 使用说明.html'],
        ['archives', '分享'],
        ['index', '页面索引.html']
      ])
      if (folders.has(action)) {
        const file = folders.get(action)
        if (!fs.existsSync(file)) return send(404, { error: '文件还未生成。' })
        launch(path.resolve(root, file))
        return send(200, { opened: true })
      }
      if (!actions.includes(action)) return send(400, { error: '操作无效。' })
      if (running) return send(409, { error: '请等待当前任务结束。' })
      if (
        action.startsWith('cloud-') &&
        (typeof token !== 'string' || !/^[a-zA-Z0-9_.-]{12,256}$/.test(token))
      )
        return send(400, { error: '请先输入 Figma 只读令牌。' })
      start(action, action.startsWith('cloud-') ? token : '')
      send(202, { started: true })
    } catch {
      send(400, { error: '工作台无法处理这个请求，请重新打开。' })
    }
  })
  const url = await listen(server)
  if (autoCheck) {
    background('account')
    background('check')
  }
  if (open) launch(url)
  return {
    url,
    previewURL,
    close: () => {
      server.close()
      preview.close()
    }
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { url } = await serve({ open: process.argv.includes('--open') })
  console.log('云构工作台已启动', url, '\n请保留这个窗口，工作完成后按 Control + C 退出。')
}
