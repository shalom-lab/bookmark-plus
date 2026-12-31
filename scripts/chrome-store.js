import { readFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'

// The workflow passes repository secrets only to the final store step.
const fields = ['CHROME_CLIENT_ID', 'CHROME_CLIENT_SECRET', 'CHROME_REFRESH_TOKEN',
  'CHROME_PUBLISHER_ID', 'CHROME_EXTENSION_ID']

export async function submitWithOAuth(env, version, zip, request = fetch) {
  const missing = fields.filter(key => !env[key]?.trim())
  if (missing.length) throw Error('Missing repository secrets: ' + missing.join(', '))
  const publisher = env.CHROME_PUBLISHER_ID.trim()
  const item = env.CHROME_EXTENSION_ID.trim()
  const mode = env.CWS_MODE || 'review'
  if (!/^[\w-]+$/.test(publisher) || !/^[a-p]{32}$/.test(item) || !['review', 'auto'].includes(mode)) {
    throw Error('Invalid publisher ID, extension ID or release mode')
  }
  const res = await request('https://oauth2.googleapis.com/token', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30_000),
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: env.CHROME_CLIENT_ID.trim(),
      client_secret: env.CHROME_CLIENT_SECRET.trim(),
      refresh_token: env.CHROME_REFRESH_TOKEN.trim()
    })
  })
  if (!res.ok) throw Error('Google OAuth failed (HTTP ' + res.status + '). Check the Chrome OAuth credentials.')
  const { access_token: token } = await res.json()
  if (!token || typeof token !== 'string') throw Error('Google did not issue an access token')
  return submit({ publisher, item, token, mode, version, zip }, request)
}

export async function submit({ publisher, item, token, mode, version, zip }, request = fetch, wait = sleep) {
  if (!['review', 'auto'].includes(mode) || !token || !/^[a-p]{32}$/.test(item) ||
      !publisher || !/^[\w-]+$/.test(publisher) || !version || !zip?.length) {
    throw Error('Missing or invalid Chrome Web Store settings')
  }
  const origin = 'https://chromewebstore.googleapis.com'
  const resource = '/v2/publishers/' + publisher + '/items/' + item
  async function api(method, body) {
    const upload = method === 'upload'
    const url = origin + (upload ? '/upload' : '') + resource + ':' + method
    const headers = { Authorization: 'Bearer ' + token }
    if (body) headers['Content-Type'] = upload ? 'application/zip' : 'application/json'
    const res = await request(url, {
      method: body ? 'POST' : 'GET', headers, body, redirect: 'error', signal: AbortSignal.timeout(60_000)
    })
    if (!res.ok) throw Error(method + ' failed (HTTP ' + res.status + '). Check the Chrome Web Store dashboard.')
    const data = await res.json()
    if (data.itemId !== item) throw Error('Unexpected store item')
    return data
  }

  const before = await api('fetchStatus')
  const pending = before.submittedItemRevisionStatus?.state
  if (before.warned || before.takenDown || (pending && !['CANCELLED', 'REJECTED'].includes(pending)) ||
      before.lastAsyncUploadState === 'IN_PROGRESS') throw Error('Store item needs attention or already has a pending submission')
  if (before.publishedItemRevisionStatus?.distributionChannels?.some(ch => ch.crxVersion === version)) {
    throw Error('This version is already published')
  }

  const upload = await api('upload', zip)
  let state = upload.uploadState
  for (let n = 0; n < 30 && state === 'IN_PROGRESS'; n++) {
    await wait(5000)
    state = (await api('fetchStatus')).lastAsyncUploadState
  }
  if (state !== 'SUCCEEDED' || (upload.crxVersion && upload.crxVersion !== version)) {
    throw Error('Upload failed, timed out or version differed. No submission made.')
  }
  const result = await api('publish', JSON.stringify({
    publishType: mode === 'review' ? 'STAGED_PUBLISH' : 'DEFAULT_PUBLISH',
    blockOnWarnings: true
  }))
  if (!['PENDING_REVIEW', 'STAGED', 'PUBLISHED', 'PUBLISHED_TO_TESTERS'].includes(result.state)) {
    throw Error('Unexpected submission state. Check the Chrome Web Store dashboard.')
  }
  return result.state
}

if (process.argv[1] && import.meta.filename === process.argv[1]) {
  const { RELEASE_TAG: tag, CWS_MODE: mode = 'review' } = process.env
  if (!/^v\d+\.\d+\.\d+$/.test(tag)) throw Error('Expected a release tag')
  const version = tag.slice(1)
  const zip = readFileSync('bookmark-plus-' + version + '.zip')
  const state = await submitWithOAuth(process.env, version, zip)
  console.log('Chrome Web Store', version, mode, state)
}
