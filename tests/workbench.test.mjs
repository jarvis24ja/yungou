import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import test from 'node:test'
import assert from 'node:assert/strict'
import { updateText, fetchFrames } from '../scripts/figma-cloud.mjs'
import { stageVersion, gitCommand, safeContent, checkVersion } from '../scripts/github.mjs'
import { pageFiles } from '../scripts/pages.mjs'

const A = 'a'.repeat(64),
  B = 'b'.repeat(64)
const demo = [
  {
    id: '1:1',
    children: [
      { id: '1:2', kind: 'TEXT', text: '标题' },
      { id: '1:3', kind: 'INSTANCE', children: [{ kind: 'TEXT', id: '2:2', text: '旧值' }] }
    ]
  }
]
const nodes = {
  '1:1': {
    document: {
      id: '1:1',
      type: 'FRAME',
      children: [
        { id: '1:2', type: 'TEXT', characters: '修订标题' },
        { id: 'I1:3;2:2', type: 'TEXT', characters: '新值' }
      ]
    }
  }
}
test('Figma 只读请求把授权放在标准输入，按图层 ID 对齐普通文字及组件', () => {
  const token = 'example-secret-only'
  const result = fetchFrames(token, demo, (program, args, opts) => {
    assert.equal(program, 'curl')
    assert.ok(args.at(-1).startsWith('https://api.figma.com/v1/files/'))
    assert.ok(!args.join(' ').includes(token))
    assert.ok(opts.input.includes(token))
    return JSON.stringify({ nodes }) + '\n200'
  })
  assert.equal(result.changed, 2)
  assert.equal(result.frames[0].children[1].children[0].text, '新值')
  assert.equal(demo[0].children[0].text, '标题')
  assert.throws(() => updateText(demo, {}), /不匹配/)
  assert.throws(() => fetchFrames(token, demo, () => '{}\n429'), /频次/)
  assert.throws(() => fetchFrames('bad\n', demo), /令牌/)
})
test('拦截误选文件、密钥、不同步的版本', () => {
  assert.throws(() => safeContent(new Map([['设计稿/test.fig', Buffer.from('x')]])), /意外/)
  assert.throws(
    () => safeContent(new Map([['docs/config.js', Buffer.from('github_pat_' + 'a'.repeat(36))]])),
    /私密/
  )
  assert.throws(() => checkVersion(A, B, A), /版本/)
  assert.doesNotThrow(() => checkVersion(A, B, B))
})
test('在临时仓库验证提交、去重、删除旧素材、保留不相关文件及并发冲突', (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'yungou-test-'))
  t.after(() => fs.rmSync(base, { recursive: true, force: true }))
  const upstreamUrl = path.join(base, 'upstream'),
    storage = path.join(base, 'cache.git')
  const tmp = path.join(base, 'tmp')
  fs.mkdirSync(tmp)
  fs.mkdirSync(path.join(upstreamUrl, 'docs/media'), { recursive: true })
  const git = (...args) =>
    execFileSync(
      'git',
      ['-c', 'user.name=Tester', '-c', 'user.email=test@example.com', '-c', 'commit.gpgSign=false', ...args],
      { cwd: upstreamUrl, encoding: 'utf8', stdio: 'pipe' }
    )
  git('init', '-q', '-b', 'main')
  git('config', 'receive.denyCurrentBranch', 'updateInstead')
  fs.writeFileSync(path.join(upstreamUrl, 'docs/version.json'), JSON.stringify({ id: A }))
  fs.writeFileSync(path.join(upstreamUrl, 'docs/CNAME'), 'other.example')
  fs.writeFileSync(path.join(upstreamUrl, 'docs/media/old.webp'), 'old')
  fs.writeFileSync(path.join(upstreamUrl, 'README.md'), 'Title')
  git('add', '.')
  git('commit', '-qm', 'initial')
  const content = new Map([
    ['docs/version.json', Buffer.from(JSON.stringify({ id: B }))],
    ['docs/index.html', Buffer.from('新版')]
  ])
  const params = { storage, tmp, upstreamUrl, content, base: A, id: B, user: { login: 'tester', id: 123 } }
  const sha = stageVersion(params)
  assert.match(sha, /^[0-9a-f]{40}$/)
  gitCommand(storage, tmp, ['push', upstreamUrl, sha + ':refs/heads/main'])
  assert.equal(git('show', 'main:README.md'), 'Title')
  assert.equal(git('show', 'main:docs/CNAME'), 'other.example')
  assert.equal(git('show', 'main:docs/index.html'), '新版')
  assert.ok(!fs.existsSync(path.join(upstreamUrl, 'docs/media/old.webp')))
  assert.equal(stageVersion(params), null)
  assert.throws(() => stageVersion({ ...params, id: A }), /已有其他版本/)
})
test('生成 Pages 入口带版本，缺少文件停止导出', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yungou-docs-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  assert.throws(() => pageFiles(dir), /不完整/)
  for (const name of ['index.html', 'config.js', 'app.js', 'style.css', 'Leaflet-LICENSE.txt'])
    fs.copyFileSync('site/' + name, dir + '/' + name)
  fs.writeFileSync(dir + '/app.js', 'console.log(123)')
  const { id, content } = pageFiles(dir)
  assert.ok(
    content
      .get('docs/index.html')
      .toString()
      .includes('app.js?v=' + id.slice(0, 12))
  )
  assert.equal(JSON.parse(content.get('docs/version.json')).id, id)
})
