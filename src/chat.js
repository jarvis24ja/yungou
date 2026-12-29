import { data, config, request } from './api.js'
import { flat, byId, keyOf, texts, images } from './shared.js'
import { $, button, choice, click, el, img, gallery, modal, notify } from './ui.js'

const modes = [10521, 10532, 15943]
const modeNames = ['智能识别', '复合检索', '智能生成']
const sampleNext = {
  10521: 10371,
  10532: 10384,
  15943: 10497,
  10371: 10337,
  10337: 10360,
  10348: 10360,
  10360: 10384,
  10384: 10425,
  10425: 10467,
  10467: 10398,
  10398: 10497,
  10497: 15943
}
const back = { 10384: 10532, 10425: 10384, 10467: 10425, 10398: 10467 }
const lookup = {
  燕尾脊: 9908,
  闽南红瓦屋面: 10048,
  红瓦屋面: 10048,
  绿釉花窗: 9978,
  山墙灰塑: 10013,
  出丁墙: 9943,
  闽南传统民居: 10324
}
const history = []
function findLocal(term, go) {
  const items = [...data.crafts, ...data.buildings, ...data.documents]
  const found = items.filter((x) =>
    [x.name, x.summary, x.tags, x.description].some((s) => s && String(s).includes(term))
  )
  if (!found.length)
    return modal(
      '本地资料检索',
      '未找到与「' + term + '」直接匹配的资料。当前未接入问答模型，可浏览设计稿示例。',
      button('体验示例', () => go(10337))
    )
  choice(
    '本地资料检索',
    found.map((x) => [
      x.name,
      () =>
        x.frame
          ? go(x.frame)
          : modal(x.name, x.image && img(x.image), x.summary || x.description, x.tags?.toString())
    ])
  )
}
export function chatPage(board, frame, go, signal) {
  const key = +keyOf(frame)
  const form = frame.children.find((c) => c.name === 'Component 20')
  const panel = $(board, form.id)
  panel.classList.add('chat-form')
  const prompt = byId(form, '2101:9421')?.text || ''
  const demo = !(config.apiBase && config.enableAI)
  const mode = modes.indexOf(key)
  const label = modeNames[mode] || texts(frame).find((t) => t.endsWith('模式')) || '问答模式'
  const target = form.actions?.ON_CLICK || byId(form, '3305:9969')?.actions?.ON_CLICK
  const forward = () => {
    if (key === 15943) return go(10497, form.actions?.DRAG)
    return go(target?.to || sampleNext[key], target)
  }
  if (mode !== -1) {
    const master = frame.children.find((c) => c.name === 'Component 22')
    const buttons = flat(master).filter((x) => x.text)
    buttons.forEach((n, i) => {
      const btn = $(board, n.id)
      btn.classList.add('mode')
      if (!n.actions?.ON_CLICK) click(btn, () => go(modes[i]), n.text)
    })
    const chips = frame.children.find((c) => c.name === '数字基因子页')
    for (const c of chips.children[0].children)
      click($(board, c.id), () => findLocal(texts(c)[0].replace('闽南红瓦', '红瓦'), go))
  }
  if (back[key]) click($(board, '293:2715'), () => go(back[key]), '返回')
  click(
    $(board, '293:2720'),
    () =>
      choice(
        '切换模式',
        modeNames.map((name, i) => [name, () => go(modes[i])])
      ),
    '切换模式'
  )
  const input = el('textarea', 'prompt')
  input.placeholder = prompt.replace(/\/$/, '') || '发消息或创建任务…'
  input.setAttribute('aria-label', '输入问题')
  input.maxLength = 3000
  let attachment,
    previewUrl,
    busy = false
  const upload = el('input')
  upload.type = 'file'
  upload.accept = 'image/png,image/jpeg,image/webp'
  upload.hidden = true
  const thumb = el('button', 'attachment')
  thumb.title = '移除图片'
  thumb.hidden = true
  function clear() {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    attachment = previewUrl = null
    upload.value = ''
    thumb.hidden = true
    panel.classList.remove('with-file')
  }
  signal.addEventListener('abort', clear, { once: true })
  function add(file) {
    clear()
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024)
      return notify('请选择 10 MB 以内的 JPG、PNG 或 WebP 图片。')
    attachment = file
    previewUrl = URL.createObjectURL(file)
    thumb.replaceChildren(img(previewUrl, file.name), el('span', '', '×'))
    thumb.hidden = false
    panel.classList.add('with-file')
    input.focus()
  }
  click(thumb, clear, '移除图片')
  upload.onchange = () => add(upload.files[0])
  panel.ondragover = (e) => e.preventDefault()
  panel.ondrop = (e) => {
    e.preventDefault()
    add(e.dataTransfer.files[0])
  }
  $(panel, '2101:9421')?.remove()
  panel.append(input, upload, thumb)
  input.onclick = (e) => e.stopPropagation()
  upload.onclick = (e) => e.stopPropagation()
  click($(panel, '3305:9968'), () => upload.click(), '添加图片')
  click($(panel, '2101:9411')?.parentElement, () => upload.click(), '上传图片')
  click($(panel, '2101:9413'), () => {
    input.value = '请帮我修复一下这幢传统建筑'
    input.focus()
  })
  if (panel.getAttribute('role') === 'button') panel.setAttribute('role', 'group')
  const send = $(panel, '3305:9969')
  const state = button(
    demo ? '原型演示' : '在线问答',
    () =>
      demo
        ? modal(
            '原型演示',
            '点击发送箭头可按设计稿体验示例流程。输入文字会检索本地资料。上传的图片仅在此预览，未连接模型时不会发送。',
            button('下一步', forward)
          )
        : modal('在线问答', '发送后，问题和所选图片将提交到已配置的问答服务。'),
    'mode-state'
  )
  panel.append(state)
  async function submit() {
    if (busy) return
    const q = input.value.trim()
    if (demo) {
      if (attachment)
        return modal(
          '图片已在本地预览',
          '尚未接入图片识别服务，示例结果只对应设计稿中的原图。',
          button('浏览示例', forward)
        )
      if (!q || q === prompt) return forward()
      return findLocal(q, go)
    }
    if (!q && !attachment) return notify('请输入问题或选择图片。')
    busy = true
    state.textContent = '正在处理…'
    try {
      const formData = new FormData()
      formData.set('question', q)
      formData.set('mode', label)
      if (attachment) formData.set('image', attachment)
      const result = await request('ask', null, formData, signal)
      if (!result.answer && !result.image) throw Error('服务没有返回结果')
      history.unshift([q || '图片提问', result])
      modal(q || '图片提问', result.answer, result.image && img(result.image))
      input.value = ''
      clear()
    } catch (e) {
      if (!signal.aborted) notify('问答请求失败，已保留输入。' + e.message)
    } finally {
      busy = false
      state.textContent = '在线问答'
    }
  }
  click(send, submit, '发送')
  input.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing && !e.shiftKey) {
      e.preventDefault()
      submit()
    }
  }
  if (!target)
    panel.onclick = (e) => {
      if (e.target === panel) input.focus()
    }
  for (const n of flat(frame)) {
    const b = $(board, n.id)
    if (!b || !n.text || n.actions?.ON_CLICK) continue
    if (lookup[n.text]) click(b, () => go(lookup[n.text]))
    else if (n.text === '新对话') click(b, () => go(10521))
    else if (n.text === '新工作任务') click(b, () => go(10532))
    else if (n.text.startsWith('用户00'))
      click(b, () =>
        history.length
          ? choice(
              '本次问答',
              history.map(([q, r]) => [q, () => modal(q, r.answer, r.image && img(r.image))])
            )
          : notify('尚无在线问答记录。')
      )
    else if (['中国传统古建筑', '西北地区古建筑类型', '建筑风格', '分析建筑类型'].includes(n.text))
      click(b, () => go(10337))
    else if (n.text.startsWith('请帮我生成')) click(b, () => go(10497))
    else if (n.text.startsWith('试着说')) continue
    else if (n.text.length > 250) {
      b.parentElement.classList.add('scrollable')
      b.style.height = 'auto'
      b.style.paddingBottom = '16px'
    }
  }
  if (key === 10337) {
    const fold = $(board, '2111:9140')
    if (fold) click(fold.parentElement, () => go(10348), '收起侧栏')
  }
  if (key === 10425) {
    const labels = byId(frame, 10451).children.filter((n) => n.text)
    labels.forEach((n, i) => {
      const action = () =>
        n.actions?.ON_CLICK
          ? go(n.actions.ON_CLICK.to, n.actions.ON_CLICK)
          : i === 6
            ? go(10337)
            : lookup[n.text]
              ? go(lookup[n.text])
              : findLocal(n.text, go)
      click($(board, 10452 + i), action, n.text)
      click($(board, n.id), action, n.text)
    })
    byId(frame, 10442)
      .children.filter((n) => n.kind === 'ELLIPSE')
      .forEach((n, i) => click($(board, n.id), () => $(board, 10452 + (i % 6)).click(), '识别点 ' + (i + 1)))
  }
  if (key === 10398) {
    for (const n of flat(byId(frame, 10417)).filter((n) => n.text))
      click($(board, n.id), () => findLocal(n.text, go))
  }
  const photos = frame.children.filter((n) => n.src && n.w < 1200)
  photos.forEach((n, i) =>
    click(
      $(board, n.id),
      () =>
        gallery(
          photos.map((x) => x.src),
          i,
          '问答示例'
        ),
      '查看图片'
    )
  )
}
