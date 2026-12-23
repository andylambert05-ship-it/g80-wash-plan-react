import { useRef } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import LibraryDocument, { markdownProps } from './LibraryDocument'
import { sessionPlan } from '../utils/sessions'
import { isDone, countDone } from '../utils/audio'

const Text = ({children}) => <Markdown remarkPlugins={[remarkGfm]} {...markdownProps} skipHtml>{children}</Markdown>

export default function SessionGuide({doc, record, session, section, onSession, onCheck}) {
  const bar = useRef(null)
  const plan = sessionPlan(doc), at = plan.findIndex(x => x.title === session), current = plan[at]
  function go(i) {
    onSession(plan[i]?.title || '')
    requestAnimationFrame(() => bar.current?.scrollIntoView({block:'start'}))
  }
  return <>
    <div className="ag-steps" ref={bar}>
      <div className="ag-row">
        <button aria-label="Previous session" disabled={at<0} onClick={()=>go(at-1)}>‹</button>
        <select aria-label="Choose session" value={current?.title || ''} onChange={e=>go(plan.findIndex(x=>x.title===e.target.value))}>
          <option value="">Whole guide · read only</option>
          {plan.map(x=>{const n=countDone(record,x.items);return <option key={x.title} value={x.title}>{n===x.items.length?'✓ ':''}{x.title} · {n}/{x.items.length}</option>})}
        </select>
        <button aria-label="Next session" disabled={at===plan.length-1} onClick={()=>go(at+1)}>›</button>
      </div>
      {current && <progress aria-label={current.title+' progress'} value={countDone(record,current.items)} max={current.items.length}/>}
    </div>
    {!current ? <LibraryDocument key={doc.title} doc={doc} section={section}/> : <div className="ag-session">
      {current.note && <p className="ag-note">{current.note}</p>}
      {current.parts.map((part,i) => <article key={i}>
        <div className="ag-row"><h3>{part.title}</h3>{part.items.length>0 && <strong>{countDone(record,part.items)} / {part.items.length}</strong>}</div>
        {part.note && <p className="ag-note">{part.note}</p>}
        {part.intro && <details><summary>Tools, materials and new parts</summary><div className="garage-doc"><Text>{part.intro}</Text></div></details>}
        {part.lead && <div className="garage-doc"><Text>{part.lead}</Text></div>}
        {part.items.map(x => <label key={x.key}><input type="checkbox" checked={isDone(record,x)} onChange={e=>onCheck(x,e.target.checked)}/><span className="ag-num">{x.n}</span><div><Text>{x.text}</Text></div></label>)}
        {part.extra && <div className="garage-doc"><Text>{part.extra}</Text></div>}
      </article>)}
      <div className="ag-row"><button onClick={()=>go(at)}>Back to top</button>{at<plan.length-1 && <button onClick={()=>go(at+1)}>Next session →</button>}</div>
    </div>}
  </>
}
