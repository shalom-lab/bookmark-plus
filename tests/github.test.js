import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { checkRepo, existingFile, target, upload, loadConfig, storeConfig } from '../src/utils/github.js'

const config = { repo: 'team/library', token: 'test-only', path: '书签/A #?' }
const original = globalThis.fetch
afterEach(() => { globalThis.fetch = original })

test('reject unsafe paths and file names, encode each segment', () => {
  for (const repo of ['a', 'a/..', 'a/b/c', 'a/b#1', 'a/b?']) {
    assert.throws(() => target({ ...config, repo }, 'a.json'))
  }
  for (const path of ['/a', 'a//b', 'a/../b', 'a\\b', './x']) {
    assert.throws(() => target({ ...config, path }, 'a.json'))
  }
  for (const name of ['../a.json', 'a/b.json', 'a.txt', '']) assert.throws(() => target(config, name))
  assert.equal(target(config, 'a.json').endpoint, '/repos/team/library/contents/%E4%B9%A6%E7%AD%BE/A%20%23%3F/a.json')
})

test('access check needs push permission', async () => {
  globalThis.fetch = async () => Response.json({ permissions: { push: false } })
  await assert.rejects(checkRepo(config), /accessDenied/)
  globalThis.fetch = async () => Response.json({ permissions: { push: true } })
  await checkRepo(config)
})

test('only 404 is treated as a missing file', async () => {
  for (const status of [401,403,409,500]) {
    globalThis.fetch = async () => new Response(null, { status })
    await assert.rejects(existingFile(config, 'a.json'))
  }
  globalThis.fetch = async () => new Response(null, { status: 404 })
  assert.equal(await existingFile(config, 'a.json'), null)
  globalThis.fetch = async () => Response.json({ type: 'file', sha: 'v1' })
  assert.equal(await existingFile(config, 'a.json'), 'v1')
})

test('backup uses UTF-8, the expected file revision and the default branch', async () => {
  const list = [{ title: '测试🔖'.repeat(3000) }]
  let calls = 0
  globalThis.fetch = async (url, { body, method, headers }) => {
    assert.ok(url.startsWith('https://api.github.com/repos/team/library/contents/'))
    assert.ok(!url.includes(config.token))
    assert.equal(method, 'PUT')
    assert.equal(headers.Authorization, 'Bearer test-only')
    const data = JSON.parse(body)
    assert.equal(data.sha, 'v1')
    assert.equal(data.branch, undefined)
    assert.deepEqual(JSON.parse(Buffer.from(data.content, 'base64').toString()), list)
    calls++
    return new Response()
  }
  await upload({ config, filename: 'a.json', list, sha: 'v1' })
  assert.equal(calls, 1)
})

test('read legacy config without rewriting it, prefer explicit local credentials', async () => {
  const map = new Map()
  globalThis.localStorage = {
    getItem: k => map.get(k) ?? null, setItem: (k,v) => map.set(k,v), removeItem: k => map.delete(k)
  }
  const previous = { fullRepo: 'old/library', token: 'legacy', path: '' }
  const lastUploadTime = '2026-10-09T12:34:56.000Z'
  globalThis.chrome = { storage: { sync: { get: async () => ({ githubSettings: previous, lastUploadTime }) } } }
  const loaded = await loadConfig()
  assert.equal(loaded.legacy, true)
  assert.deepEqual(loaded.legacyStatus, { repo: previous.fullRepo, path: '', time: Date.parse(lastUploadTime) })
  assert.equal(map.size, 0)
  storeConfig(config)
  assert.deepEqual(await loadConfig(), config)
  assert.equal(map.get('gh-bookmark-plus-token'), config.token)
  storeConfig(null)
  assert.equal(map.size, 0)
})
