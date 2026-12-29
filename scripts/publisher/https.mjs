import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

// Use the Mac's standard Python HTTPS stack. Pass binary uploads through stdin, never argv.
export function request(url, init = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      '/usr/bin/python3',
      ['-I', fileURLToPath(new URL('https.py', import.meta.url)), url],
      { signal: init.signal }
    )
    const out = [],
      err = []
    child.stdout.on('data', (chunk) => out.push(chunk))
    child.stderr.on('data', (chunk) => err.push(chunk))
    child.stdin.on('error', reject)
    child.on('error', reject)
    child.on('close', (code) => {
      try {
        if (code !== 0) throw Error(Buffer.concat(err).toString().slice(0, 200) || '请求失败')
        const result = Buffer.concat(out),
          split = result.indexOf(10)
        const [status, type] = JSON.parse(result.subarray(0, split).toString())
        resolve(new Response(result.subarray(split + 1), { status, headers: { 'content-type': type } }))
      } catch (error) {
        reject(error)
      }
    })
    child.stdin.end(init.body)
  })
}
