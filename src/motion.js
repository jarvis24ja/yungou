// Match unchanged layers across screens using their stable master or unique layer name.
// The browser interpolates their positions and sizes and cross-fades the rest.
import { $ } from './ui.js'
export function matchLayers(host, board, frame) {
  const names = new Map()
  function tag(el, key) {
    if (!el || !key) return
    const name = 'yg-' + key.replace(/[^\p{L}\d_-]/gu, '-')
    if (names.has(name)) {
      names.get(name).style.viewTransitionName = ''
      return
    }
    names.set(name, el)
    el.style.viewTransitionName = name
  }
  for (const node of frame.children) {
    const layer = $(board, node.id)
    if (!layer) continue
    const key = node.master === '234:646' ? 'navigation' : node.name
    if (node.kind === 'INSTANCE' || node.kind === 'FRAME') tag(layer, key)
    if (node.name === 'Component 22') tag(layer.firstElementChild, 'mode-indicator')
    if (node.src && node.kind !== 'TEXT') tag(layer, 'image-' + node.src.slice(6, 20))
  }
  tag(host.querySelector('.map'), 'atlas')
}
export function transitionTo(draw, action) {
  const duration = action?.duration ?? 300
  const easing = action?.easing ? 'cubic-bezier(' + action.easing + ')' : 'ease-out'
  if (!duration || matchMedia('(prefers-reduced-motion:reduce)').matches) return draw()
  if (document.startViewTransition && innerWidth >= 760) {
    document.documentElement.style.setProperty('--time', duration + 'ms')
    document.documentElement.style.setProperty('--ease', easing)
    document.startViewTransition(draw)
  } else {
    draw()
    document.querySelector('.screen')?.animate(
      [
        { opacity: 0.2, translate: '0 6px' },
        { opacity: 1, translate: '0' }
      ],
      { duration, easing }
    )
  }
}
