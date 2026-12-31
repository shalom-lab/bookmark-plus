import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Github, X, Plus, CheckCircle2, CircleAlert } from 'lucide-react'
import { cleanLabels } from '../../utils/bookmarks.js'
import { validRepo } from '../../utils/github.js'

export function IconButton({ label, children, ...props }) {
  return <button type="button" className="icon" title={label} aria-label={label} {...props}>{children}</button>
}

export function RepoLink({ repo }) {
  return validRepo(repo) && <a className="icon" title={repo} aria-label={repo} href={'https://github.com/' + repo}
    target="_blank" rel="noreferrer"><Github /></a>
}

export function Select({ label, ...props }) {
  return <div className="select"><select aria-label={label} {...props} /><ChevronDown /></div>
}

export function Labels({ label, values, onChange, placeholder, remove, suggestions, addLabel }) {
  const [input, setInput] = useState('')
  const add = value => {
    setInput('')
    const next = cleanLabels([...values, ...value.split(/[,，\n]/)])
    if (next.length !== values.length) onChange(next)
  }
  return <>
    <div className="labels" onClick={e => {
      if (e.target === e.currentTarget) e.currentTarget.querySelector('input').focus()
    }}>
      {values.map(value => <span className="tag" key={value}>
        <span title={value}>{value}</span>
        <IconButton label={remove + ' ' + value} onClick={() => onChange(values.filter(v => v !== value))}><X /></IconButton>
      </span>)}
      <input value={input} placeholder={placeholder} aria-label={label}
        onChange={e => setInput(e.target.value)} onBlur={() => add(input)}
        onKeyDown={e => {
          if (e.nativeEvent.isComposing) return
          if (['Enter', ',', '，'].includes(e.key)) {
            e.preventDefault()
            add(input)
          }
          if (e.key === 'Backspace' && !input && values.length) onChange(values.slice(0, -1))
        }} />
      <IconButton label={addLabel + ' ' + label} disabled={!input.trim()}
        onMouseDown={e => e.preventDefault()} onClick={() => add(input)}><Plus /></IconButton>
    </div>
    {suggestions.length > 0 && <div className="suggestions">
      {suggestions.filter(v => !values.includes(v) && v.toLowerCase().includes(input.toLowerCase()))
        .slice(0, 5).map(v => <button key={v} type="button" title={v} onMouseDown={e => e.preventDefault()}
          onClick={() => add(v)}>{v}</button>)}
    </div>}
  </>
}

function Confirmation({ prompt, cancel, confirm, finish }) {
  const ref = useRef(null)
  useEffect(() => {
    ref.current.showModal()
    ref.current.querySelector('button').focus()
  }, [])
  return <dialog ref={ref} aria-labelledby="question" onClose={e => finish(e.currentTarget.returnValue === 'confirm')}>
    <h2 id="question">{prompt.title}</h2>
    <p>{prompt.detail}</p>
    <div className="buttons">
      <button autoFocus onClick={() => ref.current.close()}>{cancel}</button>
      <button className={prompt.danger ? 'danger' : 'primary'} onClick={() => ref.current.close('confirm')}>
        {prompt.action || confirm}
      </button>
    </div>
  </dialog>
}

export function useFeedback(t) {
  const [prompt, setPrompt] = useState(null)
  const [queue, setQueue] = useState([])
  const toast = queue[0]
  function notify(text, warning = false) {
    setQueue(q => q.at(-1)?.text === text ? q : [...q, { text, warning }])
  }
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setQueue(q => q.slice(1)), toast.warning ? 3800 : 2100)
    return () => clearTimeout(timer)
  }, [toast])
  const ask = options => new Promise(resolve => setPrompt({ ...options, resolve }))
  const feedback = <>
    {prompt && <Confirmation prompt={prompt} cancel={t.cancel} confirm={t.confirm}
      finish={ok => { setPrompt(null); prompt.resolve(ok) }} />}
    {toast && <div className={'toast' + (toast.warning ? ' warning' : '')} role="status">
      {toast.warning ? <CircleAlert /> : <CheckCircle2 />}{toast.text}
    </div>}
  </>
  return { ask, notify, feedback }
}
