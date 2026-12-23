import { useEffect, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { markdownProps } from './LibraryDocument'
import { askBuild, readAnswer } from '../utils/ask'
import { getConfig } from '../utils/PlanStore'

const examples = ['What torque for the front seat bolts?','What do I need for the next session?','Which parts still need checking?','When do the tweeters get connected?']

export default function AskBuild({data, dirty, chat, onChat, sync, onOpen}) {
  const [text, setText] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const last = useRef(null), alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  useEffect(() => { if (chat.length) last.current?.scrollIntoView({block:'start'}) }, [chat.length])
  async function submit(question) {
    question = question.trim()
    if (!question || busy) return
    const { token } = getConfig()
    if (!token) return setError('Add your plan token in More → Settings to use this.')
    if (!navigator.onLine) return setError('Asking needs a connection. The guides still work offline.')
    setBusy(true); setError('')
    try {
      const synced = dirty ? await sync() : true // answers come from the synced copy
      const history = chat.flatMap(x => [{role:'user',content:x.question},{role:'assistant',content:x.answer}])
      const {answer, cut} = await askBuild([...history,{role:'user',content:question}], token)
      onChat(c => [...c,{question, answer, cut, stale:!synced}])
      if (alive.current) setText('')
    } catch (e) {
      if (alive.current) setError(e.name === 'TimeoutError' ? 'That took too long. Try again.' : e instanceof TypeError ? 'No connection. Try again when you are back online.' : e.message)
    } finally { if (alive.current) setBusy(false) }
  }
  return <div className="ag-ask">
    {!chat.length && <article><h2>Ask about your build</h2>
      <p>Claude answers from your guides, parts, plan and notes, and links to the section it used. It cannot change anything.</p>
      <div className="ag-row">{examples.map(x => <button key={x} disabled={busy} onClick={() => submit(x)}>{x}</button>)}</div></article>}
    {chat.map((x,i) => {
      const {text, sources, missing} = readAnswer(x.answer, data)
      return <article key={i} ref={i===chat.length-1 ? last : null}><h3>{x.question}</h3>
        <div className="garage-doc"><Markdown remarkPlugins={[remarkGfm]} {...markdownProps} skipHtml>{text}</Markdown></div>
        {x.cut && <p className="ag-note">This answer was cut short. Ask for one part of it.</p>}
        {x.stale && <p className="ag-note">Your latest changes had not synced, so they are not in this answer.</p>}
        {(!sources.length || missing > 0) && <p className="ag-note">{sources.length ? 'One of its sources could not be found. Check the ones below.' : 'No source given. Check your guides before you rely on this.'}</p>}
        {sources.length > 0 && <div className="ag-row ag-sources">{sources.map(s => <button key={s.label} onClick={() => onOpen(s)}>{s.label}</button>)}</div>}
      </article>})}
    <form onSubmit={e => { e.preventDefault(); submit(text) }}>
      <textarea aria-label="Your question" rows={2} maxLength={2000} value={text} placeholder={chat.length ? 'Ask a follow-up…' : 'Type a question…'} onChange={e => setText(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(text) } }}/>
      <div className="ag-row"><button className="ag-primary" disabled={busy || !text.trim()}>{busy ? 'Reading your build…' : 'Ask'}</button>
        {chat.length > 0 && <button type="button" disabled={busy} onClick={() => { onChat(() => []); setError('') }}>New conversation</button>}</div>
    </form>
    {error && <p role="alert">{error}</p>}
    <p className="ag-fine">Claude can make mistakes. Open the source before you torque, wire or cut. Questions and your build data go to Anthropic's API.</p>
  </div>
}
