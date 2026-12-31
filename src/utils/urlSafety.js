// Only web links can be opened from the popup. Treat host:port as a hostname.
export function normalizeUserUrlInput(raw) {
  const value = typeof raw === 'string' && raw.trim()
  if (!value || /[\u0000-\u001f\\]/.test(value)) return null
  if (/^(javascript|vbscript|data|file|blob|mailto|chrome|https?):(?!\/\/)/i.test(value)) return null
  const absolute = /^https?:\/\//i.test(value)
  if (!absolute && (/^[/?#]/.test(value) ||
    (/^[a-z][\w+.-]*:/i.test(value) && !/^[\w.-]+:\d+(?:[/?#]|$)/.test(value)))) return null
  try {
    const url = new URL(absolute ? value : 'https://' + value)
    if (url.username || url.password || !url.hostname) return null
    return url.href
  } catch {
    return null
  }
}
