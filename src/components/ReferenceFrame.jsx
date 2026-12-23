import { useMemo, useRef, useEffect, useState } from 'react'
import styles from './reference.css?inline'
import NotesBox from './NotesBox'
import { outline } from '../utils/outline'
import { isDone, countDone } from '../utils/audio'

// Imported HTML is inert. Only the parent can operate the viewer and print.
function viewerSource(text) {
  const template = document.createElement('template')
  template.innerHTML = text
  const root = template.content
  root.querySelectorAll('meta,link,script,base,iframe,frame,object,embed,form,button').forEach(e => e.remove())
  root.querySelectorAll('*').forEach(el => {
    for (const attr of [...el.attributes]) {
      if (/^on/i.test(attr.name) || (/href$/i.test(attr.name) && !/^#step-\d+$/.test(attr.value)))
        el.removeAttribute(attr.name)
    }
  })
  return `<!doctype html><html lang="en"><head>
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    </head><body>${template.innerHTML}<style>${styles}</style></body></html>`
}

// Ticks, notes and step buttons live out here, not in the frame: Safari does not
// deliver events from a sandboxed frame that has scripts turned off.
export default function ReferenceFrame({doc, theme, record, step, onStep, onCheck, onNotes}) {
  const frame = useRef(null), bar = useRef(null)
  const [ready, setReady] = useState(0)
  const source = useMemo(() => viewerSource(doc.text), [doc.text])
  const {steps, checks, notes} = useMemo(() => outline(doc), [doc])
  const at = steps.findIndex(x => x.key === step), current = steps[at]

  useEffect(() => {
    const root = frame.current?.contentDocument?.documentElement
    if (root) root.dataset.theme = theme
  }, [theme, ready])

  // Show one step at a time, sized to fit, so there is a single scroll bar.
  useEffect(() => {
    const el = frame.current, page = el?.contentDocument
    if (!ready || !page?.body) return
    page.querySelectorAll('[data-off]').forEach(x => x.removeAttribute('data-off'))
    const only = current && page.getElementById(current.key)
    for (let x = only; x && x !== page.body; x = x.parentElement)
      for (const other of x.parentElement.children)
        if (other !== x && other.tagName !== 'STYLE') other.setAttribute('data-off','')
    // The live versions of these are above the frame.
    if (!only) page.querySelectorAll('input[type=checkbox],textarea').forEach(x =>
      (x.closest('section') || x.closest('label') || x).setAttribute('data-off',''))
    if (!only) { el.style.height = ''; return }
    const fit = () => { el.style.height = Math.ceil(page.body.getBoundingClientRect().height)+'px' }
    fit()
    const watch = new ResizeObserver(fit)
    watch.observe(page.body)
    return () => watch.disconnect()
  }, [current, ready])

  // Copy ticks and notes into the page so they print.
  useEffect(() => {
    const page = frame.current?.contentDocument
    if (!ready || !page) return
    page.querySelectorAll('input[type=checkbox]').forEach((x,i) => { if (checks[i]) x.checked = isDone(record, checks[i]) })
    const area = page.querySelector('textarea'), output = page.getElementById('printnotes')
    if (area) area.value = record.notes
    if (output) output.textContent = record.notes
  }, [record, checks, ready])

  function go(i) {
    onStep(steps[i]?.key || '')
    requestAnimationFrame(() => bar.current?.scrollIntoView({block:'start'}))
  }
  return <>
    {steps.length>0 && <div className="ag-steps" ref={bar}>
      <div className="ag-row">
        <button aria-label="Previous step" disabled={at<0} onClick={()=>go(at-1)}>‹</button>
        <select aria-label="Choose step" value={current?.key || ''} onChange={e=>go(steps.findIndex(x=>x.key===e.target.value))}>
          <option value="">Whole guide · {countDone(record,steps)} of {steps.length} done</option>
          {steps.map(x=><option key={x.key} value={x.key}>{isDone(record,x)?'✓ ':''}{x.label}</option>)}
        </select>
        <button aria-label="Next step" disabled={at===steps.length-1} onClick={()=>go(at+1)}>›</button>
      </div>
      {current && <label><input type="checkbox" checked={isDone(record,current)} onChange={e=>onCheck(current,e.target.checked)}/>Step {at+1} done</label>}
    </div>}
    {(checks.length>0 || notes!==null) && <article>
      <div className="ag-row"><h2>Checks & measurements</h2><strong>{countDone(record,checks)} / {checks.length}</strong></div>
      {checks.map((x,i)=><label key={i}><input type="checkbox" checked={isDone(record,x)} onChange={e=>onCheck(x,e.target.checked)}/>{x.label}</label>)}
      {notes!==null && <NotesBox aria-label="Measurements and notes" rows={6} placeholder={notes} value={record.notes} onSave={onNotes}/>}
      <p className="scope-note">Saved with your audio records.</p>
    </article>}
    <iframe ref={frame} title={doc.title} sandbox="allow-same-origin allow-modals"
      onLoad={()=>setReady(n=>n+1)} srcDoc={source} />
    <div className="ag-row"><button onClick={() => frame.current.contentWindow.print()}>Print or save PDF</button></div>
  </>
}
