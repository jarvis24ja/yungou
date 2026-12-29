import { execFileSync } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'

export const repo = 'jarvis24ja/yungou'
export const repositoryId = 1515967771
const [owner, project] = repo.split('/')
export const homepage = 'https://' + owner.toLowerCase() + '.github.io/' + project + '/'
export const figmaKey = 'wNGzuzuKk2CZiPRltjMUAe'
export const designUrl = 'https://www.figma.com/design/' + figmaKey + '/?node-id=3421-9673'

// macOS GUI apps use the system proxy. Apply it only to this child process tree.
export function network(env = { ...process.env }) {
  if (process.platform === 'darwin' && !env.HTTPS_PROXY && !env.https_proxy) {
    try {
      const s = execFileSync('/usr/sbin/scutil', ['--proxy'], { encoding: 'utf8' })
      const match = (key) => s.match(new RegExp('\\b' + key + ' : ([^\\s]+)'))?.[1]
      const host = match('HTTPSProxy'),
        port = match('HTTPSPort')
      if (match('HTTPSEnable') === '1' && /^[A-Za-z0-9.-]+$/.test(host) && /^\d+$/.test(port)) {
        env.HTTPS_PROXY = 'http://' + host + ':' + port
        env.NO_PROXY = [env.NO_PROXY || env.no_proxy, '127.0.0.1', 'localhost'].filter(Boolean).join(',')
      }
    } catch {}
  }
  return {
    ...env,
    GODEBUG: env.GODEBUG || 'http2client=0',
    GH_HOST: 'github.com',
    GIT_TERMINAL_PROMPT: '0',
    GH_PROMPT_DISABLED: '1',
    GH_NO_UPDATE_NOTIFIER: '1'
  }
}
export function run(program, args, options = {}) {
  try {
    return execFileSync(program, args, {
      timeout: 120000,
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
      env: network(),
      stdio: 'pipe',
      ...options
    })
  } catch (e) {
    const err = Error(
      e.code === 'ETIMEDOUT'
        ? program + ' 网络请求超时，请稍后重试。'
        : e.code === 'ENOENT'
          ? '没有安装 ' + program + '，请查看使用说明。'
          : (e.stderr?.toString().trim() || program + ' 执行失败，请检查网络和权限。').slice(0, 800)
    )
    err.status = e.status
    throw err
  }
}
export function github(path, method = 'GET', body) {
  const args = ['api', '--hostname', 'github.com', '-X', method, path]
  if (body) args.push('--input', '-')
  const result = run('gh', args, { input: JSON.stringify(body) })
  return result.trim() ? JSON.parse(result) : null
}
export function publicFile(file) {
  return run(
    'curl',
    [
      '-q',
      '--fail',
      '--silent',
      '--show-error',
      '--max-time',
      '20',
      '--retry',
      '1',
      homepage + file + '?check=' + Date.now()
    ],
    { encoding: null }
  )
}
export async function verifyOnline(expected, tries = 1) {
  let issue
  for (let i = 0; i < tries; i++) {
    try {
      const version = JSON.parse(publicFile('version.json'))
      if (!/^[a-f0-9]{64}$/.test(version.id) || (expected && expected !== version.id))
        throw Error('仍是上一版本')
      const html = publicFile('').toString()
      if (!html.includes('app.js?v=' + version.id.slice(0, 12)) || !html.includes('云构'))
        throw Error('首页正在刷新')
      return version.id
    } catch (e) {
      issue = e.message
    }
    if (i + 1 < tries) await wait(5000)
  }
  throw Error('暂时无法确认公开站点。' + issue + '。请稍后点「检查上线」，无需重复提交。')
}
export function pages() {
  let current
  try {
    current = github('repos/' + repo + '/pages')
  } catch (e) {
    if (!e.message.includes('404')) throw e
    console.log('正在启用 GitHub Pages')
    current = github('repos/' + repo + '/pages', 'POST', {
      source: { branch: 'main', path: '/docs' },
      build_type: 'legacy'
    })
  }
  if (current.source?.branch !== 'main' || current.source?.path !== '/docs' || current.html_url !== homepage)
    throw Error('Pages 的地址或发布目录已变更。请核对仓库 Settings → Pages 里的 main 和 /docs。')
  return current
}
