const prefix = 'gh-bookmark-plus-'
const keys = ['repo', 'token', 'path']
const api = 'https://api.github.com'

export function validRepo(value) {
  return /^[a-z0-9][a-z0-9-]*\/[\w.-]+$/i.test(value) && !/\/\.{1,2}$/.test(value)
}

export function validateConfig({ repo, token, path }) {
  if (!validRepo(repo)) throw new Error('repositoryRequired')
  if (!token || /\s/.test(token)) throw new Error('githubTokenRequired')
  if (path && !path.split('/').every(validSegment)) throw new Error('invalidPath')
}

const validSegment = value => value && !/[/\\\x00-\x1f]/.test(value) && !/^\.{1,2}$/.test(value)

export async function loadConfig() {
  const local = Object.fromEntries(keys.map(key => [key, localStorage.getItem(prefix + key)]))
  if (local.repo !== null || local.token !== null) return { ...local, path: local.path ?? 'bookmarks' }
  const db = globalThis.chrome?.storage
  const { githubSettings: old, lastUploadTime } = db
    ? await db.sync.get(['githubSettings', 'lastUploadTime'])
    : { githubSettings: JSON.parse(localStorage.getItem('githubSettings')),
        lastUploadTime: JSON.parse(localStorage.getItem('lastUploadTime')) }
  const time = Date.parse(lastUploadTime)
  return {
    repo: old?.fullRepo || '', token: old?.token || '', path: old?.path ?? local.path ?? 'bookmarks',
    legacy: !!old,
    legacyStatus: old?.fullRepo && Number.isFinite(time)
      ? { repo: old.fullRepo, path: old.path ?? 'bookmarks', time } : null
  }
}

export function storeConfig(config) {
  const previous = keys.map(key => localStorage.getItem(prefix + key))
  const put = (key, value) => value == null ? localStorage.removeItem(prefix + key) : localStorage.setItem(prefix + key, value)
  try {
    keys.forEach(key => put(key, config?.[key]))
  } catch (error) {
    keys.forEach((key, i) => put(key, previous[i]))
    throw error
  }
}

export async function removeLegacy() {
  const db = globalThis.chrome?.storage
  if (db) await db.sync.remove(['githubSettings', 'lastUploadTime'])
  else {
    localStorage.removeItem('githubSettings')
    localStorage.removeItem('lastUploadTime')
  }
}

async function request(endpoint, token, body) {
  const response = await fetch(api + endpoint, {
    method: body ? 'PUT' : 'GET',
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
    redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(20000),
    body: body && JSON.stringify(body)
  })
  if ([401, 403].includes(response.status)) throw new Error('accessDenied')
  if (!response.ok && !(response.status === 404 && !body)) throw new Error('uploadFailed')
  return response
}

export async function checkRepo(config) {
  validateConfig(config)
  const response = await request('/repos/' + config.repo, config.token)
  if (!response.ok || !(await response.json()).permissions?.push) throw new Error('accessDenied')
}

export async function repositories(token) {
  if (!token) throw new Error('enterTokenFirst')
  const response = await request('/user/repos?sort=updated&per_page=100', token)
  return (await response.json()).filter(r => r.permissions?.push).map(r => r.full_name)
}

export function target(config, filename) {
  validateConfig(config)
  if (!validSegment(filename) || !/\.json$/i.test(filename)) throw new Error('invalidPath')
  const path = [config.path, filename].filter(Boolean).join('/')
  return {
    path,
    endpoint: '/repos/' + config.repo + '/contents/' + path.split('/').map(encodeURIComponent).join('/')
  }
}

export async function existingFile(config, filename) {
  const { endpoint } = target(config, filename)
  const response = await request(endpoint, config.token)
  if (response.status === 404) return null
  const file = await response.json()
  if (file.type !== 'file' || !file.sha) throw new Error('invalidPath')
  return file.sha
}

export async function upload({ config, filename, sha, list }) {
  if (!list.length) throw new Error('noBookmarksToUpload')
  const { path, endpoint } = target(config, filename)
  const bytes = new TextEncoder().encode(JSON.stringify(list, null, 2))
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  }
  await request(endpoint, config.token, {
    message: 'Upload bookmarks: ' + path,
    content: btoa(binary),
    ...(sha ? { sha } : {})
  })
}

export const dateStamp = (date = new Date()) =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0')).join('-')
