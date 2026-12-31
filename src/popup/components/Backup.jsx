import { useEffect, useState } from 'react'
import { ChevronDown, CloudUpload, Github, List } from 'lucide-react'
import { checkRepo, dateStamp, existingFile, removeLegacy, repositories, storeConfig,
  target, upload, validateConfig } from '../../utils/github.js'
import { IconButton, RepoLink, Select } from './Controls.jsx'

const db = globalThis.chrome?.storage

export default function Backup({ t, ask, notify, list, config, onConfig }) {
  const [repo, setRepo] = useState(config.repo)
  const [token, setToken] = useState('')
  const [path, setPath] = useState(config.path)
  const [repos, setRepos] = useState([])
  const [filename, setFilename] = useState('bookmarks-' + dateStamp() + '.json')
  const [busy, setBusy] = useState(false)
  const [localStatus, setStatus] = useState(null)
  const status = localStatus ?? config.legacyStatus
  const configured = !!(config.token && config.repo)
  const [expanded, setExpanded] = useState(false)
  const dirty = token || repo !== config.repo || path !== config.path

  useEffect(() => {
    if (!db) return
    db.local.get('backupStatus').then(data => setStatus(data.backupStatus)).catch(() => {})
    const onChange = (changes, area) => {
      if (area === 'local' && changes.backupStatus) setStatus(changes.backupStatus.newValue)
    }
    db.onChanged.addListener(onChange)
    return () => db.onChanged.removeListener(onChange)
  }, [])

  async function run(task, fallback) {
    if (busy) return
    setBusy(true)
    try {
      await task()
    } catch (error) {
      notify(Object.hasOwn(t, error.message) ? t[error.message] : fallback, true)
    } finally {
      setBusy(false)
    }
  }

  async function save() {
    const next = { repo: repo.trim(), token: token.trim() || config.token, path: path.trim() }
    validateConfig(next)
    if (config.legacy && !await ask({ title: t.saveGithubSettings, detail: t.migrate })) return
    if (next.repo !== config.repo || next.token !== config.token || config.legacy) await checkRepo(next)
    if (db && config.legacyStatus && !localStatus) {
      await db.local.set({ backupStatus: config.legacyStatus })
    }
    storeConfig(next)
    if (config.legacy) {
      try { await removeLegacy() } catch { storeConfig(null); throw new Error('saveFailed') }
    }
    setToken('')
    setRepo(next.repo)
    setPath(next.path)
    onConfig(next)
    setExpanded(false)
    notify(t.settingsSaved)
  }

  async function clear() {
    if (!await ask({ title: t.clear, detail: t.clearGithub + (config.legacy ? '\n' + t.migrate : ''),
      danger: true, action: t.clear })) return
    if (config.legacy) await removeLegacy()
    storeConfig(null)
    await db?.local.remove('backupStatus').catch(() => {})
    setStatus(null)
    setRepo('')
    setToken('')
    setPath('bookmarks')
    setRepos([])
    onConfig({ repo: '', token: '', path: 'bookmarks' })
    notify(t.success)
  }

  async function backup() {
    const name = filename.trim() || 'bookmarks-' + dateStamp() + '.json'
    const file = target(config, name)
    const sha = await existingFile(config, name)
    const detail = [config.repo + '/' + file.path, t.publicWarning, sha && t.replaceFile].filter(Boolean).join('\n')
    if (!await ask({ title: t.uploadToGithub + ' · ' + list.length, detail, action: t.upload, danger: !!sha })) return
    const payload = { type: 'backup', config, filename: name, sha, list }
    if (db) {
      const result = await chrome.runtime.sendMessage(payload)
      if (result.error) throw new Error(result.error)
    } else {
      await upload(payload)
      setStatus({ repo: config.repo, path: config.path, time: Date.now() })
    }
    notify(t.uploadSuccess)
  }

  return <div className="backup">
    <button className="disclosure" aria-expanded={expanded}
      onClick={e => {
        setExpanded(!expanded)
        if (!expanded) {
          const button = e.currentTarget
          requestAnimationFrame(() => button.scrollIntoView({ block: 'start', behavior: 'instant' }))
        }
      }}><Github />GitHub <span>{config.repo}</span><ChevronDown /></button>
    {(expanded || configured) && <fieldset disabled={busy}>
      {expanded && <>
        <label>{t.githubToken}
          <input type="password" autoComplete="new-password" value={token}
            placeholder={config.token ? t.tokenConfigured + ' ••••' + (config.token.length > 4 ? config.token.slice(-4) : '') : t.enterGithubToken}
            onChange={e => { setToken(e.target.value); setRepos([]) }} />
        </label>
        <div>
          <div className="label">{t.selectRepository}<RepoLink repo={repo} /></div>
          <div className="buttons">
            <input aria-label={t.selectRepository} value={repo} placeholder="owner/repo" spellCheck="false"
              onChange={e => setRepo(e.target.value)} />
            <IconButton label={t.selectRepository} onClick={() => run(async () =>
              setRepos(await repositories(token.trim() || config.token)), t.failedToLoadRepos)}><List /></IconButton>
          </div>
          {!!repos.length && <Select label={t.selectRepository} value="" onChange={e => { setRepo(e.target.value); setRepos([]) }}>
            <option disabled value="">{t.selectRepository}</option>
            {repos.map(name => <option key={name}>{name}</option>)}
          </Select>}
        </div>
        <label>{t.storagePath}
          <input value={path} placeholder="/" onChange={e => setPath(e.target.value)} />
        </label>
        <div className="buttons">
          {configured && <button className="link" onClick={() => run(clear, t.saveFailed)}>{t.clear}</button>}
          <button className="primary" onClick={() => run(save, t.saveFailed)}>{busy ? t.processing : t.saveGithubSettings}</button>
        </div>
      </>}
      {configured && !expanded && <>
        <label>{t.filename}
          <input value={filename} onChange={e => setFilename(e.target.value)} placeholder={t.enterFilename} />
        </label>
        {dirty && <button className="link" onClick={() => setExpanded(true)}>{t.saveGithubSettings}</button>}
        <button className="primary" disabled={!list.length || !!dirty} onClick={() => run(backup, t.uploadFailed)}>
          <CloudUpload />{busy ? t.uploading : t.uploadToGithub}
        </button>
        {status?.repo === config.repo && status.path === config.path &&
          <small>{status.busy ? (Date.now() - status.time < 30000 ? t.uploading : t.uploadFailed)
            : status.error ? t[status.error] : t.lastUpload + ' · ' + new Date(status.time).toLocaleString()}</small>}
      </>}
    </fieldset>}
  </div>
}
