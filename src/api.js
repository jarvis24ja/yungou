import raw from '../data/catalog.json'
import overrides from '../data/overrides.json'
import { applyOverrides } from './shared.js'
const seed = applyOverrides(raw, overrides)
import { notify } from './ui.js'
export const config = window.YUNGOU
export let data = seed
export const isRemote = () => !!config.apiBase
export async function request(kind, key = '', body, signal) {
  const controller = new AbortController()
  const abort = () => controller.abort()
  signal?.addEventListener('abort', abort, { once: true })
  const timer = setTimeout(abort, kind === 'ask' ? 120000 : config.timeout)
  try {
    const url =
      config.apiBase.replace(/\/$/, '') + config.routes[kind].replace('{id}', encodeURIComponent(key))
    const res = await fetch(url, {
      method: body ? 'POST' : 'GET',
      headers: { Accept: 'application/json' },
      body,
      signal: controller.signal,
      cache: 'no-store'
    })
    if (!res.ok) throw Error('HTTP ' + res.status)
    const json = await res.json()
    const item = json.data ?? json
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw Error('数据格式不正确')
    return item
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
}
export async function load() {
  if (!isRemote()) return
  try {
    const live = await request('catalog')
    for (const k of ['crafts', 'buildings', 'regions', 'documents'])
      if (k in live && !Array.isArray(live[k])) throw Error(k + ' 格式错误')
    data = {
      ...(config.fallback
        ? seed
        : { crafts: [], buildings: [], regions: [], documents: [], provinces: {}, pages: {} }),
      ...live
    }
  } catch (e) {
    if (!config.fallback) throw e
    notify('数据服务不可用，当前展示设计稿样例。' + e.message, 7000)
  }
}
export async function entry(type, id, local, signal) {
  if (!isRemote()) return local
  try {
    return await request(type, id, undefined, signal)
  } catch (e) {
    if (signal?.aborted) return
    if (!config.fallback) throw e
    if (e.message !== 'HTTP 404') notify('详情请求失败，已切回本地数据。' + e.message)
    return local
  }
}
