import { el, img, click } from './ui.js'
import { texts } from './shared.js'
import { data } from './api.js'

const px = (x) => x + 'px'
const svgNS = 'http://www.w3.org/2000/svg'
function vectors(layer, node) {
  const svg = document.createElementNS(svgNS, 'svg')
  svg.setAttribute('width', Math.max(1, node.w))
  svg.setAttribute('height', Math.max(1, node.h))
  svg.style.overflow = 'visible'
  for (const [d, fill, rule] of node.paths) {
    const path = document.createElementNS(svgNS, 'path')
    path.setAttribute('d', d)
    path.setAttribute('fill', fill)
    path.setAttribute('fill-rule', rule)
    svg.append(path)
  }
  layer.append(svg)
}
export function render(frame, go) {
  const patches = data.pages?.[frame.id] || {}
  function create(n, root = false) {
    const patch = patches[n.id] || {}
    const layer = el(n.name === '顶部导航栏' ? 'nav' : 'div', 'layer ' + n.kind.toLowerCase())
    layer.dataset.id = n.id
    if (n.master) layer.dataset.master = n.master
    const style = layer.style
    Object.assign(style, { left: px(n.x), top: px(n.y), width: px(n.w), height: px(n.h) }, n.css)
    if (n.matrix) style.transform = 'matrix(' + [...n.matrix, 0, 0] + ')'
    if (root) {
      layer.classList.add('board')
      style.overflow = 'visible'
      if (n.scroll === 'VERTICAL') style.height = px(Math.max(n.h, ...n.children.map((x) => x.h + x.y + 40)))
    }
    if (n.text != null) {
      layer.textContent = patch.text ?? n.text
      if (n.line) layer.classList.add('line')
      if (parseFloat(n.css.fontSize) > 34) {
        layer.setAttribute('role', 'heading')
        layer.setAttribute('aria-level', '1')
      }
    }
    if (n.src) {
      const box = el('div', 'picture')
      const pic = img(patch.image || n.src)
      if (n.fit) pic.style.objectFit = n.fit
      if (n.alpha != null) pic.style.opacity = n.alpha
      if (n.crop) {
        pic.style.transform = 'matrix(' + n.crop + ')'
        pic.style.objectFit = 'fill'
      }
      box.append(pic)
      if (n.overlay) {
        const cover = el('div', 'cover')
        cover.style.background = n.overlay
        box.append(cover)
      }
      layer.append(box)
    }
    if (n.paths) vectors(layer, n)
    for (const c of n.children || []) layer.append(create(c))
    const tap = n.actions?.ON_CLICK,
      drag = n.actions?.DRAG,
      hover = n.actions?.ON_HOVER
    if (tap?.mode === 'NAVIGATE') click(layer, () => go(tap.to, tap), texts(n)[0] || n.name)
    if (drag?.mode === 'NAVIGATE') {
      let origin
      layer.addEventListener('pointerdown', (e) => {
        origin = [e.clientX, e.clientY]
      })
      layer.addEventListener('pointerup', (e) => {
        if (origin && Math.hypot(e.clientX - origin[0], e.clientY - origin[1]) > 28) go(drag.to, drag)
        origin = null
      })
    }
    if (hover) {
      layer.classList.add('hoverable')
      style.setProperty('--delay', hover.duration + 'ms')
    }
    return layer
  }
  return create(frame, true)
}
