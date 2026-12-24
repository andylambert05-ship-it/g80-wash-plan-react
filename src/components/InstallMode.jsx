import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Figures, markdownProps } from './LibraryDocument'
import NotesBox from './NotesBox'
import { ConnectorChecks } from './BatteryCheck'
import { shortTitle } from '../utils/sessions'
import { isDone } from '../utils/audio'
import { unplugged, batteryIsOff, connectorAt, batteryGoesOff, batteryGoesOn, startsWithBatteryOff } from '../utils/airbags'

const Text = ({children}) => <Markdown remarkPlugins={[remarkGfm]} {...markdownProps} skipHtml>{children}</Markdown>
const doneTitle = title => {
  const m = /^(.*) · (Remove|Install|Treat)$/.exec(title)
  return m ? m[1]+({Remove:' is out',Install:' is back in',Treat:' is treated'})[m[2]] : 'Job done'
}
const store = 'g80.install.place'
const places = () => { try { return JSON.parse(localStorage.getItem(store)) || {} } catch { return {} } }

// One job at a time, one step at a time. Remembers the step if the phone closes the app.
export default function InstallMode({data,current,record,onCheck,onExit,onSource,onNext,next,notes,onNotes,airbags}) {
  const parts = current.parts
  const [place,setPlace] = useState(()=>{
    const saved = places()[current.title], at = parts.findIndex(x=>x.item && x.item.key===saved?.job)
    if (at>=0 && !isDone(record,parts[at].item) && parts[at].steps[saved.step]) return {job:at,step:saved.step}
    const first = parts.findIndex(x=>x.item && !isDone(record,x.item))
    return {job:Math.max(0,first),step:0}
  })
  const [opened,open] = useState(()=>!startsWithBatteryOff(current.note) || batteryIsOff(data))
  const [passed,pass] = useState(null), [finished,finish] = useState(false)
  const body = useRef(null), root = useRef(null), exit = useRef(onExit)
  exit.current = onExit
  const {job,step} = place, part = parts[job], steps = part.steps, now = steps[step]
  const spot = job+'/'+step, off = batteryIsOff(data), connector = connectorAt(part,now), list = unplugged(data)
  const goesOn = batteryGoesOn(now), goesOff = batteryGoesOff(now) && !goesOn
  const needsOff = connector && !off
  const needsCheck = !needsOff && goesOn && passed!==spot
  const last = step >= steps.length-1

  useEffect(()=>{
    if (!part.item) return
    try { localStorage.setItem(store,JSON.stringify({...places(),[current.title]:{job:part.item.key,step}})) } catch {}
  },[job,step])
  useEffect(()=>{body.current?.scrollTo(0,0)},[job,step,finished,opened,passed])
  useEffect(()=>{
    // The page behind stays out of reach, but Ask stays available.
    const behind = [...document.querySelector('.app').children].filter(x=>x!==root.current && !x.matches('.global-ask') && !x.querySelector('.chat-bubble,.ag-win') && !x.inert)
    behind.forEach(x=>{x.inert=true})
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const key = e => { if (e.key==='Escape' && !document.querySelector('dialog[open]') && !document.querySelector('.ag-win:not([hidden])')) exit.current() }
    window.addEventListener('keydown',key)
    root.current.focus({preventScroll:true})
    return ()=>{behind.forEach(x=>{x.inert=false});document.body.style.overflow=overflow;window.removeEventListener('keydown',key)}
  },[])

  function go(to,at=0) { finish(false); pass(null); setPlace({job:to,step:at}) }
  function back() {
    if (step>0) return go(job,step-1)
    if (job>0) go(job-1,Math.max(0,parts[job-1].steps.length-1))
  }
  function forward() {
    if (goesOff && !airbags.batteryOff()) return
    if (connector && !airbags.unplug(connector,shortTitle(current.title))) return
    if (!last) return go(job,step+1)
    if (part.item && !isDone(record,part.item) && !onCheck(part.item,true)) return
    finish(true)
  }
  // Work out what is left as it will be once this job is ticked.
  const open_ = parts.map((x,i)=>i).filter(i=>parts[i].item && i!==job && !isDone(record,parts[i].item))
  const following = open_.find(i=>i>job) ?? open_[0]
  // The list shows supplies once per guide section. Here every job needs its own.
  const supplies = part.intro || parts.find(x=>x.intro && part.source && x.source?.title===part.source.title && x.source.section===part.source.section)?.intro
  const label = connector ? 'Unplugged, track it' : goesOff ? 'The battery is off' : last ? 'Finish this job' : 'Done, next step'
  const size = !now ? '' : now.text.length<130 ? 'short' : now.text.length<300 ? 'medium' : 'long'

  let screen
  if (!opened) screen = <div className="im-screen im-caution">
    <Battery/><h2>Battery negative off</h2><p>{current.note}</p>
    <div className="im-foot"><button className="im-quiet" onClick={()=>open(true)}>It has to stay on for the first steps</button>
      <button className="im-big" onClick={()=>{if(airbags.batteryOff()) open(true)}}>The battery is off</button></div></div>
  else if (finished) screen = <div className="im-screen im-clear">
    <Stripes/><h2>{following===undefined ? shortTitle(current.title)+' is finished' : doneTitle(part.title)}</h2>
    <p>{following===undefined ? 'Every job in this session is ticked.' : open_.length+(open_.length===1?' job left in this session.':' jobs left in this session.')}</p>
    <div className="im-foot">{following===undefined
      ? <><button className="im-quiet" onClick={onExit}>Back to the plan</button>{next && <button className="im-big" onClick={onNext}>Next: {shortTitle(next.title)}</button>}</>
      : <><button className="im-quiet" onClick={onExit}>Stop here for now</button><button className="im-big" onClick={()=>go(following)}>Next: {parts[following].title}</button></>}</div></div>
  else if (needsOff) screen = <div className="im-screen im-caution">
    <Battery/><h2>Is the battery off?</h2><p>The next step unplugs an airbag connector. Disconnect the battery negative first, then wait at least a minute.</p>
    <div className="im-foot"><button className="im-quiet" onClick={back}>Go back a step</button>
      <button className="im-big" onClick={()=>airbags.batteryOff()}>It is off, and I waited</button></div></div>
  else if (needsCheck) screen = <ConnectorChecks key={spot} data={data} onCancel={onExit} onConfirm={names=>{if(airbags.confirm(names)) pass(spot)}}/>
  else screen = <>
    <div className="im-body" ref={body}>
      {list.length>0 ? <p className="im-strip im-red"><strong>{list.map(x=>x.name).join(' and ')} airbag connector unplugged.</strong> Battery and ignition stay off.</p>
        : off && <p className="im-strip im-amber"><strong>Battery off.</strong> Ignition stays off too.</p>}
      <h2>{part.title}{part.item && isDone(record,part.item) && <small>Already ticked</small>}</h2>
      {steps.length>1 && <div className="im-count"><span>Step {step+1} of {steps.length}</span>
        {steps.length<=14 && <div aria-hidden="true">{steps.map((x,i)=><i key={x.n} className={i<step?'past':i===step?'now':''}/>)}</div>}</div>}
      <Figures.Provider value={part.source?.figures}>
        {step===0 && part.note && <p className="ag-note">{part.note}</p>}
        {step===0 && part.lead && <div className="garage-doc im-aside"><Text>{part.lead}</Text></div>}
        {now ? <div className={'im-step garage-doc '+size}><Text>{now.text}</Text></div> : <p>Reference only. There are no steps to tick here.</p>}
        {connector && <div className="im-airbag"><strong>This is an airbag connector</strong><p>Battery off for at least a minute first. Don't touch the pins.</p></div>}
        {last && part.extra && <div className="garage-doc im-aside"><Text>{part.extra}</Text></div>}
        {part.tables && <div className="garage-doc"><Text>{part.tables}</Text></div>}
        {supplies && <details><summary>Tools and parts</summary><div className="garage-doc"><Text>{supplies}</Text></div></details>}
      </Figures.Provider>
      <details><summary>{shortTitle(current.title)} notes</summary>
        <NotesBox aria-label="Session notes" rows={4} value={notes} onSave={onNotes}/></details>
      {part.source && <button className="ag-source" onClick={()=>onSource(part.source.title,part.source.section)}>{part.source.title} · section {part.source.section}</button>}
    </div>
    <div className="im-foot im-nav">
      <button aria-label="Previous step" className="im-back" disabled={!step && !job} onClick={back}><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>
      <button className="im-big" onClick={forward}>{label}</button>
    </div>
  </>
  return createPortal(<div className="ag install-mode" ref={root} tabIndex={-1} role="region" aria-label="Install mode" data-job={part.title}>
    <div className="im-head">
      <select aria-label="Choose job" value={job} onChange={e=>go(Number(e.target.value))}>
        {parts.map((x,i)=><option key={i} value={i}>{(x.item && isDone(record,x.item)?'✓ ':'')+(i+1)+' of '+parts.length+' · '+(x.title||x.note||'Reference')}</option>)}
      </select>
      <button aria-label="Leave install mode" onClick={onExit}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
    </div>
    {screen}
  </div>,document.querySelector('.app'))
}

const Battery = () => <svg className="im-icon" width="76" height="60" viewBox="0 0 76 60" fill="none" stroke="currentColor" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d="M4 16h68v40H4zM14 16V6h12v10M50 16V6h12v10M14 36h14M48 36h14"/></svg>
const Stripes = () => <svg className="im-stripes" viewBox="0 0 258 190" aria-hidden="true"><path d="M66 0h52L52 190H0z" fill="#6fc4ee"/><path d="M136 0h52l-66 190H70z" fill="#1b2f86"/><path d="M206 0h52l-66 190h-52z" fill="#e8323c"/></svg>
