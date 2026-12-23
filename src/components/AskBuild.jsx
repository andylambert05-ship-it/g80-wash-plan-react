import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Figures, markdownProps } from './LibraryDocument'
import { askBuild, readAnswer, sectionText, withPlace } from '../utils/ask'
import { getConfig } from '../utils/PlanStore'

const examples = ['What do I need for the next session?','Which parts still need checking?','When do the tweeters get connected?']
const here = ['What tools and parts do I need for this?','What torque applies here?','What should I watch out for here?']
const Text = ({children}) => <div className="garage-doc"><Markdown remarkPlugins={[remarkGfm]} {...markdownProps} skipHtml>{children}</Markdown></div>

// A window over the page. The page behind it stays usable, and sources open inside it.
export default function AskBuild({data, dirty, chat, onChat, sync, onOpen, locate, open, onToggle, timerActive, loadAudio}) {
  const [text, setText] = useState(''), [asking, setAsking] = useState(''), [error, setError] = useState('')
  const [source, setSource] = useState(null), [tall, setTall] = useState(false), [place, setPlace] = useState(null), [skip, setSkip] = useState(''), [fresh, setFresh] = useState(false)
  const win = useRef(null), body = useRef(null), last = useRef(null), box = useRef(null), button = useRef(null)
  const alive = useRef(true), shown = useRef(open), kept = useRef(0), find = useRef(locate)
  shown.current = open; find.current = locate
  const busy = !!asking, about = place && place.label !== skip ? place : null
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  // Scroll inside the window only, never the page behind it.
  const toLatest = () => { if (body.current && last.current) body.current.scrollTop = last.current.offsetTop - body.current.offsetTop - 8 }
  useEffect(toLatest, [chat.length, asking])
  // The page behind can change while the window is open, so look again after every
  // draw as well as on scroll, and always through the newest `locate`.
  function see() {
    const next = find.current(win.current)
    setPlace(p => p?.text === next?.text ? p : next || null)
    return next
  }
  useEffect(() => { if (open) see() })
  useEffect(() => { if (body.current) body.current.scrollTop = source ? 0 : kept.current }, [source])
  useEffect(() => {
    if (!open) return
    if (fresh && !source) toLatest()
    setFresh(false)
    if (matchMedia('(pointer:fine)').matches) box.current?.focus({preventScroll:true})
    let frame = 0
    const look = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(see) }
    // Keep the window above the phone's keyboard.
    const view = window.visualViewport
    const fit = () => {
      const keys = view ? Math.max(0, innerHeight - view.height - view.offsetTop) : 0
      win.current?.style.setProperty('--keys', (keys > 80 ? keys : 0)+'px')
      win.current?.style.setProperty('--room', (view ? view.height : innerHeight)+'px')
      look()
    }
    const escape = e => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) close() }
    fit()
    window.addEventListener('scroll', look, true); window.addEventListener('click', look); window.addEventListener('keydown', escape); window.addEventListener('resize', fit)
    view?.addEventListener('resize', fit); view?.addEventListener('scroll', fit)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', look, true); window.removeEventListener('click', look); window.removeEventListener('keydown', escape); window.removeEventListener('resize', fit)
      view?.removeEventListener('resize', fit); view?.removeEventListener('scroll', fit)
    }
  }, [open])
  // Keep the minimized launcher above the phone navigation and any running wash timer.
  useEffect(() => {
    if (open) return
    const launcher = button.current
    const nav = document.querySelector('.bottom-nav')
    const timer = document.querySelector('.float-timer')
    function position() {
      const clearance = Math.max(0, ...[nav,timer].filter(el => el?.isConnected &&
        getComputedStyle(el).position === 'fixed').map(el => innerHeight - el.getBoundingClientRect().top))
      launcher.style.setProperty('--ask-clearance', clearance+'px')
    }
    const sizes = new ResizeObserver(position)
    for (const el of [nav,timer]) if (el) sizes.observe(el)
    position()
    window.addEventListener('resize', position)
    return () => { sizes.disconnect(); window.removeEventListener('resize', position) }
  }, [open, timerActive])
  // The desktop rail changes line wrapping. Anchor the visible session article
  // before changing width so that both the reader and Ask keep the same place.
  const anchor = useRef(null)
  function rememberArticle() {
    if (innerWidth <= 920) return
    const bar = document.querySelector('.tab-panel .ag-steps')
    if (!bar) return
    const line = Math.max(170,innerHeight*.35,bar.getBoundingClientRect().bottom+24)
    const el = [...document.querySelectorAll('.tab-panel .ag-session > article, .tab-panel .ag-steps ~ article')]
      .find(node => {const r=node.getBoundingClientRect();return r.top<=line && r.bottom>=line})
    if (el) anchor.current = {el,top:el.getBoundingClientRect().top}
  }
  useLayoutEffect(() => {
    const previous = anchor.current
    anchor.current = null
    if (!previous?.el.isConnected) return
    const delta = previous.el.getBoundingClientRect().top - previous.top
    if (document.body.scrollTop) document.body.scrollTop += delta
    else window.scrollBy(0,delta)
  }, [open,tall])
  function close() { rememberArticle(); onToggle(false); requestAnimationFrame(() => button.current?.focus({preventScroll:true})) }
  async function submit(question) {
    question = question.trim()
    if (!question || busy || !data) return
    const { token } = getConfig()
    if (!token) return setError('Add your plan token in More → Settings to use this.')
    if (!navigator.onLine) return setError('Asking needs a connection. The guides still work offline.')
    const now = see(), about = now && now.label !== skip ? now : null, asked = withPlace(question, about)
    setAsking(question); setError(''); setSource(null); setText('')
    try {
      const synced = dirty ? await sync() : true // answers come from the synced copy
      const history = chat.flatMap(x => [{role:'user',content:x.asked},{role:'assistant',content:x.answer}])
      const {answer, cut} = await askBuild([...history,{role:'user',content:asked}], token)
      onChat(c => [...c,{question, asked, about:about?.label, answer, cut, stale:!synced}])
      if (alive.current && !shown.current) setFresh(true)
    } catch (e) {
      if (alive.current) {
        setText(t => t || question)
        setError(e.name === 'TimeoutError' ? 'That took too long. Try again.' : e instanceof TypeError ? 'No connection. Try again when you are back online.' : e.message)
      }
    } finally { if (alive.current) setAsking('') }
  }
  function pick(s) {
    const doc = s.section && data.docs.find(x => x.title === s.doc), text = doc && sectionText(doc.text, s.section)
    if (!text) return onOpen(s)
    kept.current = body.current?.scrollTop || 0
    setSource({...s, text, figures:doc.figures})
  }
  const suggestions = about?.prompts || (about ? here : examples)
  return <>
    {!open && <div className="ag-float">

      <button ref={button} className={'ag-primary chat-bubble minimized'+(fresh ? ' has-answer' : '')}
        aria-haspopup="dialog" aria-busy={!!busy} onClick={() => { rememberArticle(); onToggle(true) }}
        aria-label={busy ? 'Ask · Reading' : fresh ? 'Ask · Answer ready' : 'Ask about your audio build'}
        title={busy ? 'Reading…' : fresh ? 'Answer ready' : 'Ask about your audio build'}>
        <svg aria-hidden="true" width="27" height="27" viewBox="0 0 24 24" fill="currentColor">
          <path d="M21 11.3c0 4.65-4 8.15-9 8.15a10 10 0 0 1-3.5-.62L3 21l1.45-5.2A7.5 7.5 0 0 1 3 11.3C3 6.7 7 3 12 3s9 3.7 9 8.3Z"
            fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/>
          {[8,12,16].map(x=><circle key={x} cx={x} cy="11.3" r="1.12"/>)}
        </svg>
      </button>
    </div>}
    <div className={'ag-win'+(tall ? ' tall' : '')} ref={win} hidden={!open} role="dialog" aria-label="Ask about your audio build">
      <header>
        {source ? <button onClick={() => setSource(null)}>← Answer</button> : <strong>Ask · Audio build</strong>}
        <span/>
        {!source && chat.length > 0 && <button disabled={busy} onClick={() => { onChat(() => []); setError('') }}>New</button>}
        <button className="ag-size" onClick={() => {rememberArticle();setTall(!tall)}}>{tall ? 'Smaller' : 'Bigger'}</button>
        <button aria-label="Minimize chat" title="Minimize chat" onClick={close}><svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M3 10h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg></button>
      </header>
      <div className="ag-win-body" ref={body} tabIndex={-1}>
        {!data ? <><p>Load your audio build to ask about your guides, parts and notes.</p>
          <button onClick={loadAudio}>Open Audio</button></> : source ? <Figures.Provider value={source.figures}><Text>{source.text}</Text>
          <div className="ag-row"><button onClick={() => onOpen(source)}>Open the full guide here</button></div></Figures.Provider>
        : <>
          {!chat.length && !busy && <>
            <p>Ask about your guides, parts, plan and notes. Claude cannot change anything.</p>
            <div className="ag-row">{suggestions.map(x => <button key={x} onClick={() => {setText(x);box.current?.focus({preventScroll:true})}}>{x}</button>)}</div></>}
          {chat.map((x,i) => {
            const {text, sources, missing} = readAnswer(x.answer, data)
            return <section key={i} ref={i===chat.length-1 && !busy ? last : null}><h3>{x.question}</h3>
              {x.about && <p className="ag-fine">Asked from {x.about}</p>}
              <Text>{text}</Text>
              {x.cut && <p className="ag-note">This answer was cut short. Ask for one part of it.</p>}
              {x.stale && <p className="ag-note">Your latest changes had not synced, so they are not in this answer.</p>}
              {(!sources.length || missing > 0) && <p className="ag-note">{sources.length ? 'One of its sources could not be found. Check the ones below.' : 'No source given. Check your guides before you rely on this.'}</p>}
              {sources.length > 0 && <div className="ag-row ag-sources" role="group" aria-label="Answer sources"><strong>Sources</strong>{sources.map(s => <button key={s.label} title={s.section ? "Preview this section" : "Open in Audio"} onClick={() => pick(s)}>{s.label}{s.section ? '' : ' ↗'}</button>)}</div>}
            </section>})}
          {!!chat.length && about && !busy && <details className="ask-prompts"><summary>Questions about {about.label}</summary>
            <div className="ag-row">{suggestions.map(x=><button key={x} onClick={()=>{setText(x);box.current?.focus({preventScroll:true})}}>{x}</button>)}</div>
          </details>}
          {busy && <section ref={last}><h3>{asking}</h3><p role="status">Reading your build…</p></section>}
        </>}
      </div>
      {data && !source && <form onSubmit={e => { e.preventDefault(); submit(text) }}>
        {dirty && <p className="ag-fine">Answers use synced records. Pending edits must sync before they can be included.</p>}
        {error && <p role="alert">{error}</p>}
        {about && <div className="ag-about"><span>Looking at: {about.label}</span><button type="button" aria-label="Don't include what I'm looking at" onClick={() => setSkip(about.label)}>✕</button></div>}
        <div className="ag-ask-row"><textarea ref={box} aria-label="Your question" rows={1} maxLength={1600} value={text} placeholder={chat.length ? 'Ask a follow-up…' : 'Type a question…'} onChange={e => setText(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(text) } }}/>
          <button className="ag-primary" disabled={busy || !text.trim()}>Ask</button></div>
        <p className="ag-fine">Check the source before you torque, wire or cut. Your question and build data go to Anthropic.</p>
      </form>}
    </div>
  </>
}
