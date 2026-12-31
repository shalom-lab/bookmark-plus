import { checkCategories } from './category-flows.js'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { readFile, mkdir } from 'node:fs/promises'

const dist = resolve(process.env.EXTENSION_PATH || 'dist')
const context = await chromium.launchPersistentContext('', {
  headless: true, channel: 'chromium',
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ['--disable-extensions-except=' + dist, '--load-extension=' + dist],
  viewport: { width: 404, height: 564 }
})
const errors = []
context.setDefaultTimeout(6000)
await mkdir('.temp/screens', { recursive: true })
try {
  const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker')
  const page = await context.newPage()
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
  const popup = new URL('index.html', worker.url()).href
  const click = name => page.getByRole('button', { name, exact: true }).click()
  const shot = name => page.screenshot({ path: '.temp/screens/' + name + '.png' })
  const first = { title: '设计系统 · 组件与模式', url: 'https://design.example.org/', id: 1,
    category: '设计', tags: ['设计系统', '灵感'], rating: 5, createdAt: '2026-01-02' }
  await worker.evaluate(row => chrome.storage.sync.set({
    bookmarks: [row], settings: { categories: ['Default','设计','开发','阅读'], language: 'zh', defaultCategory: '设计' }
  }), first)
  await page.goto(popup)
  await page.locator('nav small').getByText('1', { exact: true }).waitFor()
  await page.getByRole('textbox', { name: '标题', exact: true }).fill('React · 交互设计指南')
  await page.getByLabel('网址', { exact: true }).fill('https://react.example.org/learn')
  const tags = page.getByLabel('标签', { exact: true })
  await tags.fill('开发,React')
  await tags.press('Enter')
  assert.equal(await page.locator('.notice').count(), 0)
  await shot('save')
  await click('保存书签')
  await page.locator('nav small').getByText('2').waitFor()
  await page.locator('nav button').nth(1).click()
  const rows = page.locator('.row')
  assert.equal(await rows.count(), 2)
  const data = [
    ['Figma 社区 · 免费设计资源','figma','设计',['UI 设计','灵感','工具']],
    ['GitHub · 开源项目精选','github','开发',['开发','开源']],
    ['配色指南与色彩工具','colors','设计',['配色','UI 设计']],
    ['每日阅读清单','read','阅读',['阅读','稍后读']],
    ['交互动效设计','motion','设计',['动效','灵感']],
    ['Web 性能优化实践','web','开发',['性能','前端']]
  ].map(([title, domain, category, tags]) => ({ title, url: 'https://' + domain + '.example.org/', category, tags, rating: 4 }))
  const importRows = items => page.locator('input[type=file]').setInputFiles({
    name: 'sample.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(items))
  })
  await click('设置')
  await importRows(data)
  await page.locator('.row').nth(7).waitFor()
  await click('设置')
  await importRows(data)
  await page.getByRole('dialog').getByText('取消').click()
  await click('搜索')
  await page.mouse.move(0, 0)
  await page.locator('.toast').waitFor({ state: 'hidden' })
  await shot('search')
  await click('灵感')
  assert.equal(await rows.count(), 3)
  await shot('filtered')
  await page.getByLabel('全选', { exact: true }).check()
  const [selectedFile] = await Promise.all([page.waitForEvent('download'), click('导出选中书签')])
  assert.equal(JSON.parse(await readFile(await selectedFile.path(), 'utf8')).length, 3)
  await click('确认删除选中的书签？')
  await page.getByRole('dialog').getByText('取消').click()
  await click('设计')
  assert.equal(await page.locator('.row input:checked').count(), 0)
  await click('清除全部')
  await click('全部书签')
  const search = page.getByRole('searchbox')
  await search.fill('开源 github')
  assert.equal(await rows.count(), 1)
  await rows.first().hover()
  await click('编辑书签')
  await page.getByRole('textbox', { name: '标题', exact: true }).fill('GitHub · 开源工具')
  await page.locator('form:visible .primary').click()
  await rows.first().getByText('GitHub · 开源工具').waitFor()
  await rows.first().hover()
  await click('删除书签')
  await page.getByRole('dialog').getByText('取消').click()
  assert.equal(await rows.count(), 1)
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === '删除书签')
  await click('删除书签')
  await page.getByRole('dialog').getByText('删除', { exact: true }).click()
  await page.locator('nav small').getByText('7').waitFor()
  await click('设置')
  const [file] = await Promise.all([page.waitForEvent('download'), click('导出全部书签')])
  const exported = JSON.parse(await readFile(await file.path(), 'utf8'))
  assert.equal(exported.length, 7)
  assert.equal(exported.find(row => row.id === 1).createdAt, first.createdAt)
  await page.reload()
  await page.locator('nav small').getByText('7').waitFor()
  await click('设置')
  const categoryField = page.getByRole('textbox', { name: '分类管理' })
  assert.equal(await categoryField.inputValue(), '默认\n设计\n开发\n阅读')
  await page.getByRole('combobox', { name: '默认分类' }).selectOption('开发')
  await page.locator('.category-footer .primary').click()
  await page.waitForFunction(() => document.querySelector('.editor select').value === '开发')
  assert.deepEqual(await worker.evaluate(async () => (await chrome.storage.sync.get('settings')).settings.categories),
    ['Default','设计','开发','阅读'])
  await page.locator('nav button').first().click()
  await page.waitForFunction(() => document.querySelector('.editor select').value === '开发')
  await click('设置')
  await page.locator('.toast').waitFor({ state: 'hidden' })
  await page.mouse.move(0, 0)
  await shot('settings')
  await page.locator('.disclosure').click()
  await shot('backup')
  // Stub GitHub inside this disposable extension. No external requests or real credentials.
  await page.evaluate(() => {
    window.fetch = async (url) => url.includes('/contents/')
      ? Response.json({ type: 'file', sha: 'existing' })
      : Response.json({ permissions: { push: true } })
  })
  await worker.evaluate(() => {
    self.fetch = async (url, init) => {
      self.backupRequest = { url, method: init.method, body: JSON.parse(init.body) }
      return new Response()
    }
  })
  await page.locator('input[type=password]').fill('mock-only')
  await page.getByPlaceholder('owner/repo').fill('example/test')
  await click('保存 GitHub 设置')
  await click('备份到 GitHub')
  await page.getByRole('dialog').getByText(/将覆盖同名文件/).waitFor()
  await page.getByRole('dialog').getByText('上传', { exact: true }).click()
  await page.locator('.backup small').getByText(/上次上传/).waitFor()
  const request = await worker.evaluate(() => self.backupRequest)
  assert.equal(request.method, 'PUT')
  assert.equal(request.body.sha, 'existing')
  assert.equal(JSON.parse(Buffer.from(request.body.content,'base64').toString()).length, 7)
  assert.equal(await page.evaluate(async () => (await chrome.storage.sync.get('githubSettings')).githubSettings), undefined)
  await page.locator('.disclosure').click()
  await click('清除')
  await page.getByRole('dialog').getByRole('button', {name:'清除'}).click()
  await page.waitForFunction(() => !localStorage.getItem('gh-bookmark-plus-token'))
  await page.locator('.disclosure').click()
  for (const lang of 'zh en fr ja ko es pt ru de tr vi it nl id'.split(' ')) {
    await page.evaluate(async language => {
      const { settings } = await chrome.storage.sync.get('settings')
      await chrome.storage.sync.set({ settings: { ...settings, language } })
    }, lang)
    await page.waitForFunction(lang => document.documentElement.lang === lang, lang)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 404, lang)
  }
  await page.evaluate(() => chrome.storage.sync.set({settings: { language:'zh' }}))
  await page.waitForFunction(() => document.documentElement.lang === 'zh')
  const many = Array.from({length: 5000}, (_,i) => ({
    title:'示例 ' + i, url:'https://example.org/large/' + i, tags:['前端', 'tag-' + i, '长标签'.repeat(50)]
  }))
  const started = Date.now()
  await importRows(many)
  await page.locator('nav small').getByText('5007').waitFor({timeout: 15000})
  await page.locator('.notice').waitFor()
  assert.equal(await rows.count(), 40)
  const ready = Date.now()
  await search.fill('示例 4999')
  await page.locator('.details a').getByText('示例 4999').waitFor()
  assert.equal(await rows.count(), 1)
  console.log('5000-row import to visible list:', ready-started, 'ms, search:', Date.now()-ready, 'ms')
  await page.reload()
  await page.locator('nav small').getByText('5007').waitFor()
  await click('搜索')
  await search.fill('示例')
  await page.locator('.count').click()
  await click('确认删除选中的书签？')
  await page.getByRole('dialog').getByText(/5000/).waitFor()
  await page.getByRole('dialog').getByText('删除', {exact: true}).click()
  await page.locator('nav small').getByText('7', {exact:true}).waitFor({timeout:15000})
  await page.reload()
  await page.locator('nav small').getByText('7', {exact:true}).waitFor()
  assert.equal(await page.locator('.notice').count(), 0)
  await checkCategories(page, worker, shot)
  await worker.evaluate(() => chrome.action.openPopup())
  const contexts = await worker.evaluate(() => chrome.runtime.getContexts({ contextTypes: ['POPUP'] }))
  assert.equal(contexts[0].documentUrl, popup)
  assert.deepEqual(errors, [])
  console.log('PASS Chromium extension: legacy migration, create, import, filter, selection, edit, delete, export, reload, settings, 14 languages')
} finally {
  if (errors.length) console.error(errors)
  await context.close()
}
