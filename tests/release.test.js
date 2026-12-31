import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { unzipSync } from 'fflate'
import manifest from '../manifest.json' with { type: 'json' }
import { packageExtension } from '../scripts/package.js'
import { submit, submitWithOAuth } from '../scripts/chrome-store.js'

test('release ZIP has the expected layout and rejects mismatched tags and stray files', t => {
  const dir = mkdtempSync(join(tmpdir(), 'bookmark-plus-package-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  for (const name of ['assets', 'icons']) mkdirSync(join(dir, name))
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest))
  writeFileSync(join(dir, 'index.html'), '<script src="/assets/popup-example.js"></script>')
  for (const name of ['background.js', 'assets/popup-example.js', ...Object.values(manifest.icons)]) {
    writeFileSync(join(dir, name), 'test')
  }
  const tag = 'v' + manifest.version
  const zip = packageExtension(dir, tag)
  assert.deepEqual(zip, packageExtension(dir, tag))
  const files = unzipSync(zip)
  assert.deepEqual(JSON.parse(new TextDecoder().decode(files['manifest.json'])), manifest)
  assert.throws(() => packageExtension(dir, 'v0.0.0'), /version mismatch/)
  writeFileSync(join(dir, 'bookmarks.json'), '[]')
  assert.throws(() => packageExtension(dir, tag), /Unexpected extension file/)
})

const item = 'abcdefghijklmnopabcdefghijklmnop'
const opts = { item, publisher: 'test-id', token: 'fake', version: manifest.version, mode: 'review', zip: Buffer.from('test') }
function mock(replies) {
  const calls = []
  const request = async (url, init) => {
    assert.equal(init.headers.Authorization, 'Bearer fake')
    assert.equal(init.redirect, 'error')
    const method = url.split(':').at(-1)
    const upload = method === 'upload'
    assert.equal(url, 'https://chromewebstore.googleapis.com' + (upload ? '/upload' : '') +
      '/v2/publishers/test-id/items/' + item + ':' + method)
    assert.equal(init.method, method === 'fetchStatus' ? 'GET' : 'POST')
    if (upload) assert.equal(init.body, opts.zip)
    calls.push([method, method === 'publish' ? JSON.parse(init.body) : null])
    assert.ok(replies.length, 'unexpected request')
    const res = replies.shift()
    return res instanceof Response ? res : Response.json({ itemId: item, ...res })
  }
  return { calls, request, send: (overrides = {}) => submit({ ...opts, ...overrides }, request, async () => {}) }
}

const oauth = {
  CHROME_CLIENT_ID: 'mock-client', CHROME_CLIENT_SECRET: 'mock-secret', CHROME_REFRESH_TOKEN: 'mock-refresh',
  CHROME_PUBLISHER_ID: 'test-id', CHROME_EXTENSION_ID: item
}

test('five OAuth secrets exchange a refresh token and default to review only', async () => {
  const { calls, request } = mock([{}, {uploadState:'SUCCEEDED', crxVersion: manifest.version}, {state:'PENDING_REVIEW'}])
  let exchanges = 0
  const send = async (url, init) => {
    if (url !== 'https://oauth2.googleapis.com/token') return request(url, init)
    exchanges++
    assert.equal(init.method, 'POST')
    assert.equal(init.redirect, 'error')
    assert.deepEqual(Object.fromEntries(init.body), {
      grant_type: 'refresh_token', client_id: 'mock-client', client_secret: 'mock-secret', refresh_token: 'mock-refresh'
    })
    return Response.json({access_token: 'fake'})
  }
  assert.equal(await submitWithOAuth(oauth, opts.version, opts.zip, send), 'PENDING_REVIEW')
  assert.equal(exchanges, 1)
  assert.equal(calls.at(-1)[1].publishType, 'STAGED_PUBLISH')
})

test('every required secret is checked before contacting Google and OAuth errors do not leak values', async () => {
  let requests = 0
  const deny = async () => {
    requests++
    return new Response('mock-secret', {status:400})
  }
  for (const key of Object.keys(oauth)) {
    await assert.rejects(submitWithOAuth({...oauth, [key]:''}, opts.version, opts.zip, deny), new RegExp(key))
  }
  assert.equal(requests, 0)
  await assert.rejects(submitWithOAuth(oauth, opts.version, opts.zip, deny), err =>
    err.message.includes('HTTP 400') && !err.message.includes('mock-secret'))
  assert.equal(requests, 1)
  await assert.rejects(submitWithOAuth(oauth, opts.version, opts.zip, async () => Response.json({})), /access token/)
})

test('review mode stages on approval and requests no review bypass', async () => {
  const { calls, send } = mock([{}, {uploadState:'SUCCEEDED', crxVersion: manifest.version}, {state:'PENDING_REVIEW'}])
  assert.equal(await send(), 'PENDING_REVIEW')
  assert.deepEqual(calls, [['fetchStatus', null], ['upload', null], ['publish', {publishType:'STAGED_PUBLISH', blockOnWarnings:true}]])
})

test('auto mode waits for async uploads before submitting for publication on approval', async () => {
  const { calls, send } = mock([{}, {uploadState:'IN_PROGRESS'}, {lastAsyncUploadState:'IN_PROGRESS'},
    {lastAsyncUploadState:'SUCCEEDED'}, {state:'PENDING_REVIEW'}])
  assert.equal(await send({mode:'auto'}), 'PENDING_REVIEW')
  assert.deepEqual(calls.at(-1), ['publish', {publishType:'DEFAULT_PUBLISH', blockOnWarnings:true}])
  assert.equal(calls.length, 5)
})

test('missing config, warnings, active submissions and wrong items never trigger an upload', async () => {
  const noAuth = mock([])
  await assert.rejects(noAuth.send({token:''}), /settings/)
  await assert.rejects(noAuth.send({mode:'off'}), /settings/)
  assert.equal(noAuth.calls.length, 0)
  for (const first of [{warned:true}, {takenDown:true}, {itemId:'wrong'}, {lastAsyncUploadState:'IN_PROGRESS'},
    {submittedItemRevisionStatus:{state:'PENDING_REVIEW'}}, {submittedItemRevisionStatus:{state:'STAGED'}},
    {publishedItemRevisionStatus:{distributionChannels:[{crxVersion: manifest.version}]}}]) {
    const { calls, send } = mock([first])
    await assert.rejects(send())
    assert.equal(calls.length, 1)
  }
})

test('upload errors, wrong version and timeout never publish, refusals are not reported as successful', async () => {
  for (const replies of [
    [{uploadState:'FAILED'}], [new Response('private', {status:403})],
    [{uploadState:'SUCCEEDED', crxVersion:'0.0.0'}],
    [{uploadState:'IN_PROGRESS'}, ...Array(30).fill({lastAsyncUploadState:'IN_PROGRESS'})]
  ]) {
    const { calls, send } = mock([{}, ...replies])
    await assert.rejects(send(), /Upload failed|HTTP 403/)
    assert.ok(calls.every(([name]) => name !== 'publish'))
  }
  await assert.rejects(mock([{}, {uploadState:'SUCCEEDED'}, {state:'REJECTED'}]).send(), /submission state/)
})
