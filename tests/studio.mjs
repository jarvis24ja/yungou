import { chromium } from 'playwright-core'
import { serve } from '../scripts/studio.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const real = process.argv.includes('--connected')
const { url, close } = await serve({ autoCheck: real })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 990 }, reducedMotion: 'reduce' })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 180))
  })
  await page.goto(url)
  await page.waitForFunction(() => !!document.querySelector('#site').href)
  assert.equal(await page.locator('#site').getAttribute('href'), 'https://jarvis24ja.github.io/yungou/')
  assert.equal(await page.locator('#repo').getAttribute('href'), 'https://github.com/jarvis24ja/yungou')
  assert.equal(
    await page.locator('#gene').getAttribute('href'),
    'https://jarvis24ja.github.io/yungou/#/3421:10647'
  )
  const nonce = await page.locator('meta[name=yungou]').getAttribute('content')
  const headers = { 'x-yungou': nonce, 'Content-Type': 'application/json', Origin: url }
  const post = (extra, action = 'nonsense') =>
    fetch(url + '/run', {
      method: 'POST',
      headers: { ...headers, ...extra },
      body: JSON.stringify({ action })
    })
  assert.equal((await post({ Origin: 'https://example.org' })).status, 403)
  assert.equal((await post({ 'x-yungou': 'invalid' })).status, 403)
  assert.equal((await post({})).status, 400)
  assert.equal((await fetch(url + '/state')).status, 404)
  assert.equal((await fetch(url + '/scripts/github.mjs')).status, 404)
  assert.equal((await fetch(url + '/data/design.json')).status, 404)
  assert.equal((await fetch(url + '/run')).status, 405)
  if (real) {
    await page.waitForFunction(
      () =>
        document.querySelector('#status').textContent === '可访问' &&
        document.querySelector('#user').textContent.includes('可发布'),
      null,
      { timeout: 90000 }
    )
  } else
    await page.evaluate(() => {
      document.querySelector('#user').textContent = '本机预览模式'
    })
  fs.mkdirSync('.work', { recursive: true })
  await page.screenshot({ path: '.work/studio.png', fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: '.work/mobile.png', fullPage: true })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 390))
  await page.locator('#cloud').click()
  assert.ok(await page.locator('#fig-token').isVisible())
  await page.locator('#full').click()
  await page.locator('#toggle').click()
  assert.ok(await page.locator('#detail').isVisible())
  console.log('工作台桌面与手机视图、连接地址、任务权限检查通过')
  if (process.argv.includes('--sync')) {
    await page.locator('#import').click()
    await page.waitForFunction(
      () =>
        document.querySelector('#progress').classList.contains('done') ||
        document.querySelector('#progress').classList.contains('failed'),
      null,
      { timeout: 120000 }
    )
    console.log(await page.locator('#detail').textContent())
    assert.equal(await page.locator('#summary').textContent(), '本机预览完成')
  }
  const [preview] = await Promise.all([page.waitForEvent('popup'), page.locator('#preview').click()])
  await preview.locator('[data-frame="3421:9862"]').waitFor()
  await preview.close()
  if (process.argv.includes('--share')) {
    await page.locator('button[data-task=share]').click()
    await page.waitForFunction(
      () => document.querySelector('#summary').textContent === '访客包生成完成',
      null,
      { timeout: 90000 }
    )
    const res = await fetch(url + '/visitor.zip')
    assert.equal(res.status, 200)
    assert.ok((await res.arrayBuffer()).byteLength > 10000000)
    console.log('访客包下载通过')
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  close()
}
