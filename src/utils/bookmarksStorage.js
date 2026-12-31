import { normalizeList, normalizeSettings } from './bookmarks.js'

const PREFIX = 'bm_chunks_v1_'
const META = PREFIX + 'meta'
const encoder = new TextEncoder()
const bytes = value => encoder.encode(JSON.stringify(value)).length
const storage = () => globalThis.chrome?.storage

export function splitIntoChunks(list) {
  const chunks = []
  let part = []
  let size = 2
  for (const row of list) {
    const length = bytes(row)
    if (length + 2 > 8000) throw new Error('Bookmark exceeds sync item limit')
    if (size + length + 1 > 8000) {
      chunks.push(part)
      part = []
      size = 2
    }
    size += length + 1
    part.push(row)
  }
  if (part.length) chunks.push(part)
  return chunks
}

// Sync may deliver metadata and parts separately. Chrome may reorder object keys.
async function digest(list) {
  const text = JSON.stringify(list, (_, value) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0))
      : value)
  const hash = await crypto.subtle.digest('SHA-256', encoder.encode(text))
  return btoa(String.fromCharCode(...new Uint8Array(hash)))
}

async function readRemote(data) {
  const meta = data[META]
  if (!meta) {
    if (Object.keys(data).some(key => key.startsWith(PREFIX))) throw new Error('Missing metadata')
    return { list: normalizeList(data.bookmarks ?? []), time: 0 }
  }
  if (!Number.isInteger(meta.n) || meta.n < 0 || meta.n > 512 ||
      !Number.isSafeInteger(meta.updatedAt) || meta.updatedAt < 0) throw new Error('Invalid sync metadata')
  const rows = []
  for (let i = 0; i < meta.n; i++) {
    const part = data[PREFIX + i]
    if (!Array.isArray(part)) throw new Error('Incomplete sync')
    rows.push(...part)
  }
  if (meta.digest && await digest(rows) !== meta.digest) throw new Error('Incomplete sync')
  return { list: normalizeList(rows), time: meta.updatedAt }
}

async function snapshot() {
  const db = storage()
  if (!db) return { list: normalizeList(JSON.parse(localStorage.getItem('bookmarks') ?? '[]')) }
  const [local, sync] = await Promise.all([
    db.local.get(['bookmarks', 'bookmarks_meta']),
    db.sync.get(null).catch(() => null)
  ])
  const saved = local.bookmarks_meta
  const time = Number.isSafeInteger(saved?.updatedAt) ? saved.updatedAt : 0
  let remote
  try {
    remote = await readRemote(sync)
  } catch (error) {
    if (!Array.isArray(local.bookmarks)) throw error
    return { list: normalizeList(local.bookmarks), time, localOnly: true }
  }
  // A quota failure must not let a smaller remote library replace unsynced edits.
  const conflict = saved?.pending && remote.time > time
  const legacy = !time && !remote.time && !sync[META]
  if (Array.isArray(local.bookmarks)) {
    if (conflict || time > remote.time) {
      return { list: normalizeList(local.bookmarks), time, sync: conflict ? null : sync, localOnly: true }
    }
    if (legacy && local.bookmarks.length) {
      const list = normalizeList(local.bookmarks)
      const different = !remote.list.length || await digest(list) !== await digest(remote.list)
      if (different && (!saved?.legacyCache || !remote.list.length)) return { list, time, sync, localOnly: true }
      if (!different) return { ...remote, sync }
    }
  }
  // Keep a complete fallback for interrupted sync. A legacy cache is not a user edit.
  if (remote.time > time || (legacy && remote.list.length) ||
      (!Array.isArray(local.bookmarks) && sync[META])) {
    const meta = legacy ? { updatedAt: 0, legacyCache: true } : { updatedAt: remote.time }
    await db.local.set({ bookmarks: remote.list, bookmarks_meta: meta }).catch(() => {})
  } else if (saved?.pending && remote.time === time) {
    await db.local.set({ bookmarks_meta: { updatedAt: time } }).catch(() => {})
  }
  return { ...remote, sync }
}

async function publish(list, updatedAt, previous) {
  const chunks = splitIntoChunks(list)
  if (chunks.length > 15) throw new Error('Library exceeds sync quota')
  const keys = Object.keys(previous).filter(key => key === 'bookmarks' || /^bm_chunks_v1_\d+$/.test(key))
  const payload = { [META]: { n: chunks.length, updatedAt, digest: await digest(list) } }
  chunks.forEach((part, i) => { payload[PREFIX + i] = part })
  const db = storage()
  await db.sync.set(payload)
  const old = keys.filter(key => !(key in payload))
  if (old.length) await db.sync.remove(old)
}

const locked = fn => navigator.locks.request('bookmark-plus-library', fn)

export function readLibrary() {
  return locked(async () => {
    const { list, localOnly } = await snapshot()
    return { list, localOnly: !!localOnly }
  })
}

export function updateLibrary(change) {
  return locked(async () => {
    const current = await snapshot()
    const list = change(current.list)
    if (!Array.isArray(list)) throw new TypeError('Expected a list')
    const db = storage()
    if (!db) {
      localStorage.setItem('bookmarks', JSON.stringify(list))
      return { list, localOnly: false }
    }
    const updatedAt = Math.max(Date.now(), current.time + 1)
    await db.local.set({ bookmarks: list, bookmarks_meta: { updatedAt, pending: true } })
    if (current.sync) {
      try {
        await publish(list, updatedAt, current.sync)
        await db.local.set({ bookmarks_meta: { updatedAt } })
        return { list, localOnly: false }
      } catch {
        // Local commit succeeded. Tell the user that Chrome sync did not.
      }
    }
    return { list, localOnly: true }
  })
}

export async function getSettings() {
  const db = storage()
  return db ? (await db.sync.get('settings')).settings : JSON.parse(localStorage.getItem('settings'))
}

export function setSettings(previous, patch) {
  return navigator.locks.request('bookmark-plus-settings', async () => {
    const raw = await getSettings()
    const current = normalizeSettings(raw)
    if (JSON.stringify(previous) !== JSON.stringify(current)) throw new Error('stale')
    const next = normalizeSettings({ ...current, ...patch })
    const settings = { ...raw, ...next }
    const db = storage()
    if (db) await db.sync.set({ settings })
    else localStorage.setItem('settings', JSON.stringify(settings))
    return next
  })
}

export function listen(refresh, settingsChanged) {
  const event = storage()?.onChanged
  if (!event) {
    const onStorage = e => {
      if (e.key === 'bookmarks' || !e.key) refresh()
      if (e.key === 'settings' || !e.key) settingsChanged()
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }
  const onChange = (changes, area) => {
    if (area === 'sync' && changes.settings) settingsChanged()
    if (changes.bookmarks || Object.keys(changes).some(key => key.startsWith(PREFIX))) refresh()
  }
  event.addListener(onChange)
  return () => event.removeListener(onChange)
}
