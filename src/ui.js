import { fid } from './shared.js'
export const $ = (parent, id) => parent.querySelector('[data-id="' + fid(id) + '"]')
export function el(tag, cls = '', content = '') {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  if (content !== '' && content != null) node.textContent = content
  return node
}
export function click(node, fn, label) {
  if (!node) return
  if (!['BUTTON', 'A', 'INPUT', 'SELECT'].includes(node.tagName)) {
    node.tabIndex = 0
    node.setAttribute('role', 'button')
    node.onkeydown = (e) => {
      if (e.target === node && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault()
        node.click()
      }
    }
  }
  if (label) node.setAttribute('aria-label', label)
  node.classList.add('action')
  node.onclick = (e) => {
    e.stopPropagation()
    fn(e)
  }
  return node
}
export function button(label, fn, cls = 'pill') {
  return click(el('button', cls, label), fn)
}
export function img(src, alt = '') {
  const pic = el('img')
  pic.alt = alt
  pic.draggable = false
  if (src) pic.src = src
  pic.onerror = () => {
    pic.removeAttribute('src')
    pic.classList.add('missing')
    pic.alt = alt || '图片暂不可用'
  }
  return pic
}
let timer
export function notify(message, delay = 4200, variant = '') {
  const t = document.getElementById('status')
  t.textContent = message
  t.className = variant
  t.classList.add('show')
  clearTimeout(timer)
  timer = setTimeout(() => t.classList.remove('show'), delay)
}
const dialog = document.querySelector('#detail')
export function close() {
  dialog.close()
}
dialog.querySelector('.close').onclick = close
dialog.onclick = (e) => {
  if (e.target === dialog) close()
}
dialog.onclose = () => {
  dialog.querySelector('section').replaceChildren()
}
export function modal(title, ...parts) {
  const box = dialog.querySelector('section')
  box.replaceChildren(
    el('h2', '', title),
    ...parts.filter(Boolean).map((p) => (typeof p === 'string' ? el('p', '', p) : p))
  )
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
  return box
}
export function gallery(sources, at = 0, title = '精选案例') {
  const list = sources.filter(Boolean)
  if (!list.length) return notify('暂无图片')
  let i = Math.max(0, at)
  const pic = img(list[i], title),
    tools = el('div', 'photo-controls'),
    index = el('span')
  const move = (offset) => {
    i = (i + offset + list.length) % list.length
    pic.src = list[i]
    index.textContent = i + 1 + ' / ' + list.length
  }
  tools.append(
    button('←', () => move(-1)),
    index,
    button('→', () => move(1))
  )
  move(0)
  const box = modal(title, pic, list.length > 1 && tools)
  box.onkeydown = (e) => {
    if (e.key === 'ArrowLeft') move(-1)
    if (e.key === 'ArrowRight') move(1)
  }
  box.tabIndex = -1
  box.focus()
}
export function choice(title, rows) {
  const list = el('div', 'choices')
  for (const [name, fn] of rows)
    list.append(
      button(
        name,
        () => {
          close()
          fn()
        },
        'choice'
      )
    )
  modal(title, list)
}
export function field(hint, change) {
  const input = el('input', 'search')
  input.type = 'search'
  input.placeholder = hint
  input.setAttribute('aria-label', hint)
  input.oninput = () => change(input.value)
  return input
}
export function select(title, values, onChange) {
  const s = el('select', 'select')
  s.setAttribute('aria-label', title)
  for (const v of ['', ...new Set(values.filter(Boolean))]) s.add(new Option(v || title, v))
  s.onchange = () => onChange(s.value)
  return s
}
