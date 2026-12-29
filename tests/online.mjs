import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { homepage, network, verifyOnline } from '../scripts/network.mjs'
import fs from 'node:fs'
const version = JSON.parse(fs.readFileSync('docs/version.json')).id
console.log('核对公开首页及版本', await verifyOnline(version))
const proxy = network().HTTPS_PROXY
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  ...(proxy ? { proxy: { server: proxy } } : {})
})
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 827 }, reducedMotion: 'reduce' })
  const bad = []
  p.on('pageerror', (e) => bad.push(e.message))
  p.on('response', (r) => {
    if (r.url().startsWith(homepage) && r.status() >= 400) bad.push(r.status() + ' ' + r.url())
  })
  const deep = await p.goto(homepage + '#/3421:10647', { waitUntil: 'domcontentloaded', timeout: 45000 })
  assert.equal(deep.status(), 200)
  await p.locator('[data-frame="3421:10647"]').waitFor()
  console.log('数字基因直达链接已验证', p.url(), await p.title())
  await p.locator('input.search').fill('闽南')
  assert.equal(await p.locator('.document').count(), 1)
  await p.goto('about:blank')
  const res = await p.goto(homepage, { waitUntil: 'domcontentloaded', timeout: 45000 })
  assert.equal(res.status(), 200)
  await p.locator('[data-frame="3421:9862"] .map').waitFor()
  assert.equal(await p.locator('path[data-area]').count(), 34)
  console.log(await p.title(), p.url())
  await p.getByRole('button', { name: '清屏显示', exact: true }).click()
  assert.ok(!(await p.locator('nav').isVisible()))
  await p.getByRole('button', { name: '恢复视图', exact: true }).click()
  await p.locator('.leaflet-tile-loaded').first().waitFor({ state: 'attached', timeout: 16000 })
  console.log('在线底图已加载', await p.locator('.leaflet-tile-loaded').count())
  await p.locator('path[data-area="350000"]').click()
  await p.locator('[data-frame="3421:9810"]').waitFor()
  await p.goto(homepage + '#/3421:9908')
  await p.locator('[data-frame="3421:9908"]').waitFor()
  await p.waitForFunction(() => [...document.images].some((i) => i.naturalWidth > 0))
  console.log('福建省跳转、营造技艺通过')
  await p.setViewportSize({ width: 390, height: 844 })
  await p.goto(homepage + '#/3421:9794')
  await p.locator('[data-frame="3421:9794"]').waitFor()
  assert.deepEqual(bad, [])
  console.log('移动端入口通过')
} finally {
  await browser.close()
}
