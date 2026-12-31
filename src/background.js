import { upload } from './utils/github.js'

// Finish the confirmed upload even if Chrome closes the popup. Never persist the token here.
let busy = false
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || message.type !== 'backup') return
  if (busy) {
    respond({ error: 'uploading' })
    return
  }
  busy = true
  const { config, filename } = message
  const status = { repo: config.repo, path: config.path, filename, time: Date.now() }
  async function run() {
    await chrome.storage.local.set({ backupStatus: { ...status, busy: true } })
    try {
      await upload(message)
    } catch (error) {
      status.error = error.message === 'accessDenied' ? 'accessDenied' : 'uploadFailed'
    }
    await chrome.storage.local.set({ backupStatus: status }).catch(() => {})
    return status
  }
  run().then(respond, () => respond({ error: 'saveFailed' })).finally(() => { busy = false })
  return true
})
