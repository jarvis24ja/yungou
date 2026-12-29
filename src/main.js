import { matchLayers, transitionTo } from './motion.js'
import frames from '../data/design.json'
import { load, config, data } from './api.js'
import { render } from './render.js'
import { showMap, setupMapVisibility } from './map.js'
import { $, el, click, close, choice, modal, button } from './ui.js'
import { keyOf, fid } from './shared.js'
import { collections } from './crafts.js'
import { genePages } from './genes.js'
import { chatPage } from './chat.js'
import { mobileLayout } from './mobile.js'

const app = document.querySelector('#app')
const index = new Map(frames.map((f) => [f.id, f]))
let ctrl, transition
export function go(id, animation) {
  close()
  const hash = '#/' + fid(id)
  transition = animation
  if (location.hash === hash) display()
  else location.hash = hash
}
function menu() {
  const rows = frames
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true }))
    .map((f) => {
      const desc = { '3421:15943': ' · 生成入口', '3421:10384': ' · 识别任务' }[f.id] || ''
      return [f.name + desc, () => go(f.id)]
    })
  choice('页面导航', rows)
}
function display() {
  close()
  ctrl?.abort()
  ctrl = new AbortController()
  const { signal } = ctrl
  const target = location.hash.slice(2) || config.start
  const detail = target.match(/^province\/(\d{6})$/)?.[1]
  const custom = target.match(/^craft\/([\w-]+)$/)?.[1]
  const requested =
    index.get(detail ? fid(9862) : custom ? fid(9908) : target) || index.get(config.start) || frames[0]
  const startClear = keyOf(requested) === '9890'
  const frame = startClear ? index.get(fid(9876)) : requested
  const key = keyOf(frame)
  const isMap = ['9862', '9876'].includes(key)
  const host = el('div', isMap ? 'screen geo' : 'screen')
  host.dataset.frame = requested.id
  const board = render(frame, go)
  const wrap = el('div', 'wrap')
  wrap.append(board)
  host.append(wrap)
  app.replaceChildren(host)
  document.title = frame.name + ' · 云构'
  window.scrollTo(0, 0)
  const wide = () => {
    const scale = isMap
      ? Math.min(innerWidth / frame.w, Math.max(0.72, innerHeight / frame.h))
      : Math.min(innerWidth / frame.w, Math.max(innerWidth / 1510, innerHeight / frame.h))
    const s = innerWidth < 760 ? innerWidth / frame.w : scale
    host.style.setProperty('--scale', s)
    wrap.style.width = frame.w * s + 'px'
    wrap.style.height = (isMap ? innerHeight : board.scrollHeight * s) + 'px'
    board.style.transform = 'scale(' + s + ')'
    if (isMap) {
      const clear = $(board, key === '9876' ? 9879 : 9866)
      if (clear) clear.style.top = innerHeight / s - 86 + 'px'
    }
  }
  wide()
  const narrow = innerWidth < 760
  window.addEventListener(
    'resize',
    () => {
      if (narrow !== innerWidth < 760) display()
      else wide()
    },
    { signal }
  )
  click($(board, '282:1353'), () => go(9862), '云构首页')
  click($(board, '234:627'), menu, '页面导航')
  if (isMap) {
    if (detail) $(board, 9867)?.remove()
    showMap(host, board, frame, go, signal, detail)
  } else if (frame.name.startsWith('数字基因')) genePages(board, frame, go)
  else if (frame.name.startsWith('智能问答')) chatPage(board, frame, go, signal)
  else collections(board, frame, go, signal, custom)
  if (narrow) mobileLayout(host, board, frame, go, menu)
  if (isMap) setupMapVisibility(host, startClear)
  wide()
  if (!narrow) matchLayers(host, board, frame)
  transition = null
}
load()
  .then(() => {
    window.addEventListener('hashchange', () => transitionTo(display, transition))
    display()
  })
  .catch((e) => {
    console.error(e)
    modal(
      '页面未能加载',
      e.message,
      button('重试', () => location.reload())
    )
  })
