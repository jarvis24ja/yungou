// Both the Mac publisher and Worker enforce the same allowlist.
export const endpoint = '/_yungou/publish'
export const fileLimit = 32 * 1024 * 1024
export const digestPattern = /^[0-9a-f]{64}$/
export const required = ['app.js', 'index.html', 'config.js', 'style.css', 'Leaflet-LICENSE.txt']
export function allowed(name) {
  return (
    required.includes(name) ||
    /^images\/[\w-]+\.png$/.test(name) ||
    /^media\/[\w-][\w.-]{0,170}\.(mp4|png|webp|jpg|jpeg|avif)$/i.test(name)
  )
}
export function validFiles(files) {
  if (!Array.isArray(files) || files.length > 1500) return false
  const seen = new Set()
  for (const row of files) {
    if (!Array.isArray(row) || row.length !== 3) return false
    const [name, hash, size] = row
    if (
      typeof name !== 'string' ||
      !allowed(name) ||
      seen.has(name) ||
      typeof hash !== 'string' ||
      !digestPattern.test(hash) ||
      !Number.isSafeInteger(size) ||
      size <= 0 ||
      size > fileLimit
    )
      return false
    seen.add(name)
  }
  return required.every((s) => seen.has(s))
}
