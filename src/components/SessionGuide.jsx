import { useEffect, useRef } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import LibraryDocument, { Figures, markdownProps } from './LibraryDocument'
import NotesBox from './NotesBox'
import { sessionPlan, shortTitle } from '../utils/sessions'
import { isDone, countDone, recordFor } from '../utils/audio'

const Text = ({children}) => <Markdown remarkPlugins={[remarkGfm]} {...markdownProps} skipHtml>{children}</Markdown>

export default function SessionGuide({doc, docs, record, session, section, onSession, onCheck, onNotes, checks, onOpen}) {
  const bar = useRef(null)
  const plan = sessionPlan(doc, docs), at = plan.findIndex(x => x.title === session), current = plan[at]
  // Opened from a session button: start at the session, not at the library buttons above it.
  useEffect(() => { if (session) bar.current?.scrollIntoView({block:'start'}) }, [])
  function go(i) {
    onSession(plan[i]?.title || '')
    requestAnimationFrame(() => bar.current?.scrollIntoView({block:'start'}))
  }
  const noteKey = current && doc.title+' · '+shortTitle(current.title)
  const notebook = onNotes && <article><h3>Project notebook</h3><p>Shared by every session. Use it for the channel map, cable lengths and anything needed later.</p>
    <NotesBox aria-label="Project notebook" rows={5} value={record.notes} onSave={text=>onNotes(text,doc.title)}/></article>
  return <>
    <div className="ag-steps" ref={bar}>
      <div className="ag-row">
        <button aria-label="Previous session" disabled={at<0} onClick={()=>go(at-1)}>‹</button>
        <select aria-label="Choose session" value={current?.title || ''} onChange={e=>go(plan.findIndex(x=>x.title===e.target.value))}>
          <option value="">{onNotes ? 'Plan overview' : 'Whole guide · read only'}</option>
          {plan.map(x=>{const n=countDone(record,x.items);return <option key={x.title} value={x.title}>{n===x.items.length?'✓ ':''}{shortTitle(x.title)} · {n}/{x.items.length}</option>})}
        </select>
        <button aria-label="Next session" disabled={at===plan.length-1} onClick={()=>go(at+1)}>›</button>
      </div>
      {current && <div className="ag-current"><strong>{current.title}</strong><span>{countDone(record,current.items)} / {current.items.length}</span></div>}
      {current && <progress aria-label={current.title+' progress'} value={countDone(record,current.items)} max={current.items.length}/>}
    </div>
    {!current ? <><LibraryDocument key={doc.title} doc={doc} section={section}/>{notebook}</> : <div className="ag-session">
      {current.note && <p className="ag-note">{current.note}</p>}
      {current.parts.map((part,i) => {
        const done = part.item && isDone(record,part.item)
        return <Figures.Provider key={i} value={part.source?.figures}><article>
          {part.item ? <label className="ag-group"><input type="checkbox" checked={done} onChange={e=>onCheck(part.item,e.target.checked)}/><h3>{part.title}</h3></label> : <h3>{part.title}</h3>}
          {part.note && <p className="ag-note">{part.note}</p>}
          {part.intro && <details><summary>Tools and parts</summary><div className="garage-doc"><Text>{part.intro}</Text></div></details>}
          {part.tables && !done && <div className="garage-doc"><Text>{part.tables}</Text></div>}
          {part.item && <details key={String(done)} open={!done}><summary>{part.steps.length} step{part.steps.length===1?'':'s'}</summary>
            {part.tables && done && <div className="garage-doc"><Text>{part.tables}</Text></div>}
            {part.lead && <div className="garage-doc"><Text>{part.lead}</Text></div>}
            <ol>{part.steps.map(x => <li key={x.n} value={x.n}><Text>{x.text}</Text></li>)}</ol>
            {part.extra && <div className="garage-doc"><Text>{part.extra}</Text></div>}
          </details>}
          {part.source && part.source.title!==doc.title && <button className="ag-source" onClick={()=>onOpen(part.source.title,part.source.section)}>{part.source.title} · section {part.source.section}</button>}
        </article></Figures.Provider>
      })}
      {onNotes && <article><h3>{shortTitle(current.title)} notes</h3><p>Measurements and results for this session only.</p>
        <NotesBox key={current.title} aria-label="Session notes" rows={5} value={recordFor({checks},noteKey).notes} onSave={text=>onNotes(text,noteKey)}/></article>}
      {notebook}
      <div className="ag-row"><button onClick={()=>go(at)}>Back to top</button>{at<plan.length-1 && <button onClick={()=>go(at+1)}>Next session →</button>}</div>
    </div>}
  </>
}
