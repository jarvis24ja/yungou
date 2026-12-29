const $ = (id) => document.getElementById(id)
const session = document.querySelector('meta[name=yungou]').content
const time = (ms) =>
  new Date(ms).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  })
const labels = {
  preview: '本机预览',
  publish: '网站发布',
  'publish-current': '当前预览发布',
  share: '访客包生成',
  check: '上线检查',
  account: 'GitHub 连接',
  login: 'GitHub 登录',
  'cloud-preview': '文字预览',
  'cloud-publish': '云端文字发布'
}
let cloud = false,
  latest,
  pending = false,
  delay,
  offline = false
function notice(msg) {
  $('notice').hidden = false
  $('notice').textContent = msg
  clearTimeout(delay)
  delay = setTimeout(() => ($('notice').hidden = true), 3300)
}
async function request(path, body) {
  const response = await fetch(path, {
    method: body ? 'POST' : 'GET',
    headers: { 'X-Yungou': session, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body)
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw Error(data.error || '本地服务不可用，请重新打开工作台。')
  return data
}
function setMode(mode) {
  cloud = mode
  $('local-box').hidden = mode
  $('cloud-box').hidden = !mode
  $('full').setAttribute('aria-pressed', String(!mode))
  $('cloud').setAttribute('aria-pressed', String(mode))
  if (!mode) $('fig-token').value = ''
  if (latest) paint(latest)
}
function stateButtons(job) {
  const busy = pending || job?.phase === 'working' || offline
  for (const e of document.querySelectorAll('.job')) e.disabled = busy
  for (const e of [$('full'), $('cloud')]) e.disabled = busy
  if (!busy && !cloud && !latest?.file) {
    $('publish').disabled = true
    $('import').disabled = true
  }
}
function paint(s) {
  latest = s
  const job = s.job
  const active = job.phase === 'working'
  $('count').textContent = s.frames
  $('filename').textContent = s.file?.name || '还没有设计副本'
  $('timestamp').textContent = s.file
    ? time(s.file.time) + ' · ' + (s.file.size / 1048576).toFixed(1) + ' MB'
    : '请将完整 .fig 放入「设计稿」'
  $('preview').href = s.preview
  $('figma').href = s.designUrl
  $('site').href = s.homepage
  $('site').textContent = s.homepage.slice(8)
  $('repo-name').textContent = s.repo
  $('gene').href = s.homepage + '#/3421:10647'
  $('repo').href = 'https://github.com/' + s.repo
  $('tool').href = $('repo').href + '/archive/refs/heads/main.zip'
  $('user').textContent = s.account
    ? '可发布 · ' + s.account
    : s.auth === 'waiting'
      ? '正在检查 GitHub…'
      : '请登录或检查仓库权限'
  $('connect').textContent = s.auth === 'unknown' ? '登录 GitHub' : '检查连接'
  $('connect').dataset.task = s.auth === 'unknown' ? 'login' : 'account'
  $('status').textContent = s.verified ? '可访问' : job.action === 'check' && active ? '检查中' : '待检查'
  $('status').classList.toggle('ok', !!s.verified)
  $('version').textContent =
    (s.verified ? '线上 ' : '本机 ') + (s.online && s.verified ? s.online : s.version)
  $('download').hidden = !s.archive
  $('progress').className = job.phase
  $('summary').textContent =
    job.phase === 'idle'
      ? s.file
        ? '准备就绪'
        : '等待设计副本'
      : labels[job.action] + ({ working: '进行中…', done: '完成', failed: '未完成' }[job.phase] || '')
  let message = job.lines.at(-1) || '你可以先在本机预览，确认后再发布。'
  if (active && !job.lines.length) message = '正在启动，请保留工作台窗口。'
  if (job.phase === 'done' && job.action === 'share')
    message = '已生成云构访客版.zip，解压后打开 Yungou.html。'
  if (job.phase === 'idle' && !s.file) message = '可以直接预览已打包的网站，更新设计时请打开目录并放入 .fig。'
  $('message').textContent = message
  const detail = job.lines.join('\n') || '暂无任务记录'
  if ($('detail').textContent !== detail) {
    $('detail').textContent = detail
    $('detail').scrollTop = $('detail').scrollHeight
  }
  $('device').hidden = !job.device
  $('device').querySelector('b').textContent = job.device || ''
  const show = job.phase === 'done'
  const result = $('result')
  result.hidden = !show || job.action === 'account'
  if (show) {
    const isPreview = job.action.includes('preview')
    const download = job.action === 'share'
    result.href = isPreview ? s.preview : download ? '/visitor.zip' : s.homepage
    result.textContent = download ? '下载访客包 ↓' : isPreview ? '查看预览 ↗' : '打开网站 ↗'
  }
  stateButtons(job)
}
async function refresh() {
  try {
    const state = await request('/state')
    offline = false
    paint(state)
  } catch {
    offline = true
    stateButtons()
    $('summary').textContent = '工作台连接中断'
    $('message').textContent = '请重新双击「打开云构工作台.command」，在新标签页操作。'
  }
}
async function poll() {
  await refresh()
  setTimeout(poll, latest?.job.phase === 'working' ? 750 : 3200)
}
async function run(action) {
  const hasToken = action.startsWith('cloud-')
  const token = hasToken ? $('fig-token').value.trim() : undefined
  if (hasToken && !token) {
    $('fig-token').focus()
    notice('请填写 Figma 只读令牌，或使用完整副本。')
    return
  }
  if (
    action === 'publish-current' &&
    !window.confirm('将当前本机数据、配置和网页发布到 GitHub Pages，不读取新的设计副本。确定继续吗？')
  )
    return
  const open = ['folder', 'archives', 'guide', 'index'].includes(action)
  if (!open) {
    pending = true
    stateButtons()
  }
  try {
    await request('/run', { action, token })
    if (hasToken) $('fig-token').value = ''
    if (!open) await refresh()
  } catch (e) {
    notice(e.message)
  } finally {
    pending = false
    stateButtons(latest?.job)
  }
}
$('copyurl').onclick = async () => {
  try {
    await navigator.clipboard.writeText(latest.homepage)
    notice('已复制公开网址')
  } catch {
    window.prompt('请复制网址', latest.homepage)
  }
}
$('full').onclick = () => setMode(false)
$('cloud').onclick = () => setMode(true)
$('toggle').onclick = () => {
  const open = $('detail').hidden
  $('detail').hidden = !open
  $('toggle').textContent = open ? '收起详情' : '展开详情'
  $('toggle').setAttribute('aria-expanded', String(open))
}
$('publish').onclick = () => run(cloud ? 'cloud-publish' : 'publish')
$('import').onclick = () => run(cloud ? 'cloud-preview' : 'preview')
for (const btn of document.querySelectorAll('[data-task],[data-open]'))
  btn.onclick = () => run(btn.dataset.task || btn.dataset.open)
poll()
