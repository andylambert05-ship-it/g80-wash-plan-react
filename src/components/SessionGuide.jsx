import SessionWorkspace from './SessionWorkspace'
import InstallMode from './InstallMode'
import { useVisitState } from './Visit'
import { useEffect, useRef } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import LibraryDocument, { Figures, markdownProps } from './LibraryDocument'
import NotesBox from './NotesBox'
import { SessionPhotos } from './Photos'
import { sessionPlan, shortTitle, sessionOptionLabel } from '../utils/sessions'
import { isDone, countDone, recordFor } from '../utils/audio'

const Text = ({children}) => <Markdown remarkPlugins={[remarkGfm]} {...markdownProps} skipHtml>{children}</Markdown>

export default function SessionGuide({data, airbags, rows, working, setWorking, doc, docs, record, session, section, onSession, onCheck, onNotes, checks, onOpen}) {
  const bar = useRef(null)
  const groups = useRef([])
  const [folds, setFolds] = useVisitState('sessionFolds', {})
  function disclosure(key, fallback) {
    const id = JSON.stringify([doc.title, session, key])
    return {open: folds[id] ?? fallback, onToggle: e => {
      const expanded = e.currentTarget.open
      if (expanded !== (folds[id] ?? fallback)) setFolds(old => ({...old,[id]:expanded}))
    }}
  }
  const plan = sessionPlan(doc, docs), at = plan.findIndex(x => x.title === session), current = plan[at]
  // Opened from a session button: start at the session, not at the library buttons above it.
  useEffect(() => { if (session) bar.current?.scrollIntoView({block:'start'}) }, [])
  function go(i) {
    onSession(plan[i]?.title || '')
    requestAnimationFrame(() => bar.current?.scrollIntoView({block:'start'}))
  }
  const notes = useRef(null)
  function jumpToGroup(index) {
    const group = index === -1 ? notes.current : groups.current[index]
    if (!group) return
    const steps = group.querySelector('details.work-steps')
    if (steps) steps.open = true
    group.focus({preventScroll:true})
    const panel = bar.current
    const sticky = getComputedStyle(panel).position === 'sticky'
    const offset = sticky ? panel.offsetHeight + parseFloat(getComputedStyle(panel).top) : 72
    group.style.scrollMarginTop = (offset + 12)+'px'
    group.scrollIntoView({block:'start'})
  }
  const noteKey = current && doc.title+' · '+shortTitle(current.title)
  const notebook = onNotes && <article><h3>Project notebook</h3><p>Shared by every session. Use it for the channel map, cable lengths and anything needed later.</p>
    <NotesBox aria-label="Project notebook" rows={5} value={record.notes} onSave={text=>onNotes(text,doc.title)}/></article>
  return <>
    {current && working && onNotes && <InstallMode key={current.title} {...{data,current,record,airbags,onCheck}} next={plan[at+1]} onNext={()=>go(at+1)}
      notes={recordFor({checks},noteKey).notes} onNotes={text=>onNotes(text,noteKey)} onExit={()=>setWorking(false)}
      onSource={(title,section)=>{setWorking(false);onOpen(title,section)}}/>}
    <div className="ag-steps" ref={bar}>
      <div className="ag-row">
        <button aria-label="Previous session" disabled={at<0} onClick={()=>go(at-1)}>‹</button>
        <select aria-label="Choose session" value={current?.title || ''} onChange={e=>go(plan.findIndex(x=>x.title===e.target.value))}>
          <option value="">{onNotes ? 'Plan overview' : 'Whole guide · read only'}</option>
          {plan.map(x=>{const n=countDone(record,x.items);return <option key={x.title} value={x.title}>{sessionOptionLabel(x.title,n,x.items.length)}</option>})}
        </select>
        <button aria-label="Next session" disabled={at===plan.length-1} onClick={()=>go(at+1)}>›</button>
      </div>
      {current && <div className="ag-current"><strong>{current.title}</strong><span>{countDone(record,current.items)} / {current.items.length}</span></div>}
      {current && onNotes && <div className="work-actions">
        <SessionWorkspace key={current.title} current={current} rows={rows} record={record} onJump={jumpToGroup}/>
        <button className="ag-primary" onClick={()=>setWorking(true)}>Install mode</button>
      </div>}
      {current && <progress aria-label={current.title+' progress'} value={countDone(record,current.items)} max={current.items.length}/>}
    </div>
    {!current ? <><LibraryDocument key={doc.title} doc={doc} section={section}/>{notebook}</> : <div className="ag-session">
      {current.note && <p className="ag-note">{current.note}</p>}
      {current.parts.map((part,i) => {
        const done = part.item && isDone(record,part.item)
        return <Figures.Provider key={i} value={part.source?.figures}><article tabIndex={-1} ref={el=>{groups.current[i]=el}}>
          {part.item ? <label className="ag-group"><input type="checkbox" checked={done} onChange={e=>onCheck(part.item,e.target.checked)}/><h3>{part.title}</h3></label> : <h3>{part.title}</h3>}
          {part.note && <p className="ag-note">{part.note}</p>}
          {part.intro && <details {...disclosure("supplies"+i,false)}><summary>Tools and parts</summary><div className="garage-doc"><Text>{part.intro}</Text></div></details>}
          {part.tables && !done && <div className="garage-doc"><Text>{part.tables}</Text></div>}
          {part.item && <details className="work-steps" key={String(done)} {...disclosure([part.item.key,part.item.mark,done],!done)}><summary>{part.steps.length} step{part.steps.length===1?'':'s'}</summary>
            {part.tables && done && <div className="garage-doc"><Text>{part.tables}</Text></div>}
            {part.lead && <div className="garage-doc"><Text>{part.lead}</Text></div>}
            <ol>{part.steps.map(x => <li key={x.n} value={x.n}><Text>{x.text}</Text></li>)}</ol>
            {part.extra && <div className="garage-doc"><Text>{part.extra}</Text></div>}
          </details>}
          {part.source && part.source.title!==doc.title && <button className="ag-source" onClick={()=>onOpen(part.source.title,part.source.section)}>{part.source.title} · section {part.source.section}</button>}
        </article></Figures.Provider>
      })}
      {onNotes && <article><h3>{shortTitle(current.title)} photos</h3><SessionPhotos session={current.title} job=""/></article>}
      {onNotes && <article tabIndex={-1} ref={notes}><h3>{shortTitle(current.title)} notes</h3><p>Measurements and results for this session only.</p>
        <NotesBox key={current.title} aria-label="Session notes" rows={5} value={recordFor({checks},noteKey).notes} onSave={text=>onNotes(text,noteKey)}/></article>}
      {notebook}
      <div className="ag-row"><button onClick={()=>go(at)}>Back to top</button>{at<plan.length-1 && <button onClick={()=>go(at+1)}>Next session →</button>}</div>
    </div>}
  </>
}
