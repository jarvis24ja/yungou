import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'
process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const site = fs.realpathSync('site')
const types = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mp4': 'video/mp4',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8'
}

export function app(db, watch = false) {
  return http.createServer((req, res) => {
    const reply = (code, text) => {
      res.writeHead(code)
      res.end(text)
    }
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cache-Control', 'no-cache')
    try {
      const url = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
      if (!['HEAD', 'GET'].includes(req.method)) return reply(405, 'Read-only demo')
      if (watch && url === '/revision') return reply(200, String(fs.statSync('site/app.js').mtimeMs))
      if (url.startsWith('/api/v1/')) {
        res.setHeader('Content-Type', types['.json'])
        const data = db?.query(url.slice(7))
        return data
          ? reply(200, JSON.stringify({ data }))
          : reply(404, JSON.stringify({ message: '未找到资源' }))
      }
      const file = path.resolve(site, '.' + (url === '/' ? '/index.html' : url))
      const type = types[path.extname(file)]
      if (
        !file.startsWith(site + path.sep) ||
        !type ||
        !fs.existsSync(file) ||
        !fs.realpathSync(file).startsWith(site + path.sep)
      )
        return reply(404, 'Not found')
      res.setHeader('Content-Type', type)
      if (watch && url === '/config.js')
        return reply(
          200,
          fs.readFileSync(file, 'utf8') +
            `
        {const v='${fs.statSync('site/app.js').mtimeMs}';
        setInterval(async()=>{try{const r=await fetch('/revision',{cache:'no-store'});if(r.ok&&await r.text()!==v)location.reload()}catch{}},1800)}
      `
        )
      if (db && url === '/config.js')
        return reply(
          200,
          fs.readFileSync(file, 'utf8') +
            "\nwindow.YUNGOU.apiBase='/api/v1';window.YUNGOU.fallback=false;window.YUNGOU.enableAI=false;"
        )
      const { size } = fs.statSync(file)
      let start = 0,
        end = size - 1
      const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/)
      if (range) {
        start = Number(range[1])
        if (range[2]) end = Math.min(end, Number(range[2]))
        if (start > end) {
          res.setHeader('Content-Range', 'bytes */' + size)
          return reply(416, '')
        }
        res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + size)
        res.statusCode = 206
      }
      res.setHeader('Accept-Ranges', 'bytes')
      res.setHeader('Content-Length', end - start + 1)
      if (req.method === 'HEAD' || !size) return res.end()
      const stream = fs.createReadStream(file, { start, end })
      stream.on('error', () => res.destroy())
      res.on('close', () => stream.destroy())
      stream.pipe(res)
    } catch {
      if (!res.headersSent) reply(400, 'Invalid request')
      else res.destroy()
    }
  })
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const demo = process.argv.includes('--demo')
  const db = demo ? (await import('./demo-db.mjs')).database() : null
  const watch = process.argv.includes('--watch')
  if (watch) (await import('./watch.mjs')).watchDesign()
  const server = app(db, watch)
  let port = Number(process.env.PORT || (demo ? 5194 : 5193))
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE' && port < 65535) server.listen(++port, '127.0.0.1')
    else throw err
  })
  server.on('listening', () => {
    const url = 'http://127.0.0.1:' + server.address().port + '/'
    console.log(demo ? '云构 · SQLite 联调模式' : '云构 · 本地预览', url, '\n按 Control + C 停止服务。')
    if (process.argv.includes('--open')) spawn('open', [url])
  })
  server.listen(port, '127.0.0.1')
}
