import Printing,{PrintFields} from './Printing'
import {printable,printStates,tracked,savePrint,profile} from '../utils/printing'
import {audioStatus} from '../utils/deviceStatus'
import { useVisitState, Feedback, Empty } from './Visit'
import { useInventory, StatusPicker } from './InventoryControls'
import ProgressCount from './ProgressCount'
import ReferenceFrame from './ReferenceFrame'
import {historyDate, localDay} from '../utils/records'
import LibraryDocument,{Theme,GuideInventory} from './LibraryDocument'
import {Fragment,useMemo,useState,useEffect,useRef,useImperativeHandle} from 'react'
import {key,merge,baseOf,validate,kinds,sync,edit,stageProgress,recordFor,isDone,countDone,setCheck,setNotes,applyDocs,removeRow,packFormats,packWaiting,fetchPack,planTitle} from '../utils/audio'
import {outline} from '../utils/outline'
import {sessionPlan,findSession,tickReport,shortTitle} from '../utils/sessions'
import SystemMap from './SystemMap'
import Photos,{usePhotoSync} from './Photos'
import {readSystem} from '../utils/systemMap'
import SessionGuide from './SessionGuide'
import {BatteryCheck} from './BatteryCheck'
import {unplugged,setBatteryOff,logUnplugged,confirmConnected,seatRemoved,seatRefitted} from '../utils/airbags'
import {getConfig} from '../utils/PlanStore'
import '../audio.css'
import './installMode.css'


const views=['Overview','Install','Diagram','Inventory','3D Printing','Plan','Issues','Library','Photos','History']
const inventory=kinds.slice(2,5)
const choices = row => printable(row) ? [...new Set([...labels,...printStates])] : labels
const labels=['On hand','Purchased','Retained','Needed','Print','Check','Review','Planned','Confirmed','Open','In progress','Installed','Resolved']
export function readAudioSnapshot(){
  try {
    const saved=JSON.parse(localStorage.getItem(key))
    if(saved){return {...saved,data:validate(saved.data)}}
  }catch{return {blocked:true}}
  return {data:window.__garageAudio && validate(window.__garageAudio),dirty:!!window.__garageAudio,rev:0}
}
export function openIssues(data) {
  return data.rows.filter(row => row.k === 'Issues' && row.s !== 'Resolved')
}

export function sessionSummary(data, doc) {
  const record = recordFor(data, doc.title)
  const plan = sessionPlan(doc, data.docs)
  const all = plan.flatMap(session => session.items)
  const next = plan.find(session => countDone(record, session.items) < session.items.length)
  return { record, plan, all, count: countDone(record, all), next }
}

function backup(data){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}))
  a.download='G80-Audio-'+localDay()+'.json'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}
export default function TabAudio({theme,initialView,hit,tools,onSnapshot,batteryCheck,onBatteryCheck}){
  const [state,set]=useState(readAudioSnapshot), live=useRef(state)
  const direct = !!initialView || !!hit
  const [view,change] = useVisitState('view',initialView || 'Overview',direct)
  const [kind,category] = useVisitState('kind',hit?.kind || 'Audio gear',direct)
  const [installMode,setInstallMode] = useVisitState('installMode',!!hit?.install,!!hit?.install)
  const [locations] = useVisitState('locations',new Map(),direct)
  const [docTitle,read] = useVisitState('doc',hit?.doc || null,direct)
  const [step,atStep] = useVisitState('step',hit?.step || '',direct)
  const [back,atBack] = useVisitState('back','',direct)
  const [search,query]=useState(''), [filter,status]=useState(hit?.unresolved ? '@open' : hit?.printFilter || ''), [form,open]=useState(null)
  const [section,atSection]=useState(hit?.section || null),[notice,tell]=useState(''),[info,inform]=useState(''),[offer,setOffer]=useState(null),[spot,setSpot]=useState(null),[busy,working]=useState(false)
  const [failed,setFailed]=useState(false)
  const lock=useRef(false),input=useRef(),root=useRef()
  const {data,dirty,rev}=state
  const stock = useInventory(view==='Inventory' ? (data?.rows || []).filter(row=>row.k===kind) : [], kind.toLowerCase(), {initialStatus:hit?.stockStatus, direct:initialView==='Inventory'})
  const system=useMemo(()=>readSystem(data?.docs),[data?.docs])
  const doc=data?.docs.find(d=>d.title===docTitle)
  usePhotoSync()
  useEffect(() => { onSnapshot(state) }, [state,onSnapshot])
  useImperativeHandle(tools, () => ({
    locate, follow, sync:async () => { await send(); return !live.current.dirty }
  }))
  function save(next){
    try{localStorage.setItem(key,JSON.stringify(next))}
    catch{setFailed(true);window.dispatchEvent(new Event('garage-audio-error'));tell('Storage full or unavailable. Your change was not saved. Export a backup.');return false}
    live.current=next;set(next);tell('');window.dispatchEvent(new Event('garage-audio-saved'));return true
  }
  async function send(download=false){
    if(lock.current||live.current.blocked||location.protocol==='file:')return
    const token=getConfig().token
    if(!token)return tell('Local only. Add your plan token in More → Settings to sync.')
    lock.current=true;working(true)
    const start=live.current
    try{
      const {merged,...next}=await sync(start,token,download)
      next.syncedAt=Date.now()
      if(start===live.current){if(save(next)){setFailed(false);window.dispatchEvent(new Event('garage-audio-ok'))}}
      // Edited again while this was sending: put the newer edits on top of what the cloud now has.
      else if(live.current.dirty&&!download){
        const data=merge(baseOf(start.data),live.current.data,next.data)
        if(data)save({...next,data,dirty:true})
      }
      if(merged)inform('Changes from two devices were combined.')
      // An older server has no packs. That is not worth a message.
      fetchPack(token).then(setOffer,()=>{})
    }catch(e){setFailed(true);window.dispatchEvent(new Event('garage-audio-error'));tell(e instanceof TypeError?'No connection. Your changes are saved on this device and sync when you are back online.':e.message)}
    finally{lock.current=false;working(false)}
  }
  useEffect(()=>{
    function refresh(){if(getConfig().token&&navigator.onLine)send()}
    function other(e){if(e.key===key){const next=readAudioSnapshot();live.current=next;set(next)}}
    window.addEventListener('storage',other)
    window.addEventListener('focus',refresh)
    window.addEventListener('online',refresh)
    refresh()
    return ()=>{window.removeEventListener('storage',other);window.removeEventListener('focus',refresh);window.removeEventListener('online',refresh)}
  },[])
  useEffect(()=>{
    if(!dirty||busy||notice||!getConfig().token)return
    const t=setTimeout(()=>send(),1000)
    return ()=>clearTimeout(t)
  },[state,busy,notice])
  function switchView(v) {
    locations.set(view,{docTitle,step,back,kind,search,filter,y:document.body.scrollTop || window.scrollY})
    const prior = locations.get(v)
    setSpot(null)
    go(v,prior?.kind || kind)
    if (!prior) return
    read(prior.docTitle); atStep(prior.step); atBack(prior.back)
    query(prior.search); status(prior.filter)
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if (root.current?.dataset.page !== v) return
      document.body.scrollTop = prior.y
      if (!document.body.scrollTop) window.scrollTo(0,prior.y)
    }))
  }
  function go(v,k=kind){change(v);category(k);query('');status('');read(null);atStep('');atSection(null);inform('')}
  function openDoc(title,{step:next='',section=null}={}){if(doc?.title===planTitle&&title!==planTitle)atBack(step);go('Library');read(title);atStep(next);atSection(section);document.body.scrollTop=0;window.scrollTo(0,0)}
  // What is on screen behind the Ask window: the session and the group of steps, or the guide section.
  function locate(win){
    if(!root.current)return null
    const line=Math.max(170,win&&innerWidth<=920?win.getBoundingClientRect().top*.55:innerHeight*.35)
    const above=sel=>[...root.current.querySelectorAll(sel)].filter(x=>!x.closest('.ag-win')&&x.getBoundingClientRect().top<=line).at(-1)
    if (view === '3D Printing') return {label:view,text:view+' · '+(above('.audio-record')?.querySelector('h3')?.textContent||''),prompts:['What should I check before printing?', 'How do I verify the fit?']}
    if (view === 'Inventory' || view === 'Issues' || view === 'Plan') {
      const label = view === 'Inventory' ? kind : view
      const row = above('.audio-record')?.querySelector('h3')?.textContent
      const prompts = view === 'Inventory' ? ['Which items still need checking?', 'What uses this item?']
        : view === 'Issues' ? ['Which open issues block my next session?', 'What should I verify here?']
        : ['What decisions are still open?', 'What depends on this decision?']
      return {label:row || label, text:label+(row ? ' · '+row : ''), prompts}
    }
    if (view !== 'Library' || !doc) return null
    const job=document.querySelector('.install-mode[data-job]')?.dataset.job
    if(job)return {label:shortTitle(step)+' · '+job,text:doc.title+', '+step+', the group "'+job+'"'}
    if(doc.sessions?.length){
      const bar = root.current.querySelector('.ag-steps')?.getBoundingClientRect()
      const anchor = Math.max(line, (bar?.bottom || 0) + 24)
      const active = [...root.current.querySelectorAll('.ag-session > article, .ag-steps ~ article')]
        .find(el => {const rect=el.getBoundingClientRect();return rect.top<=anchor && rect.bottom>=anchor})
      const heading = active?.querySelector(':scope > h3, .ag-group h3')?.textContent
      if (active?.querySelector('textarea') && heading) {
        const notebook = heading === 'Project notebook'
        return {label:heading, text:doc.title+', '+(notebook ? heading : step+', session notes'),
          prompts:['What measurements have I recorded?', 'What still needs verification?']}
      }
      if(!step){
        const section=above('.garage-doc h3')?.textContent
        return {label:section || doc.title,text:doc.title+(section?', '+section:'')}
      }
      const group=heading
      return {label:shortTitle(step)+(group?' · '+group:''),text:doc.title+', '+step+(group?', the group "'+group+'"':'')}
    }
    const head=above('.garage-doc h3')?.textContent
    return {label:head||doc.title,text:doc.title+(head?', section "'+head+'"':'')}
  }
  // A source outside the window moves the page, so remember the way back.
  function follow(s){
    const label=view!=='Library'?view:step?shortTitle(step):doc?.title||view
    if(!spot)setSpot({label,view,kind,docTitle,step,section,back,y:window.scrollY||document.body.scrollTop})

    if(s.doc)openDoc(s.doc,{step:s.step||'',section:s.section})
    else{
      if(inventory.includes(s.view)){stock.reset(s.view.toLowerCase());go('Inventory',s.view)}
      else go(s.view)
      document.body.scrollTop=0;window.scrollTo(0,0)
    }
  }
  function returnTo(){
    const s=spot
    setSpot(null);change(s.view);category(s.kind);query('');status('');read(s.docTitle);atStep(s.step);atSection(null);atBack(s.back)
    // After the page has drawn and done its own scrolling.
    setTimeout(()=>{window.scrollTo(0,s.y);if(!window.scrollY)document.body.scrollTop=s.y},80)
  }
  const update=next=>save({...live.current,dirty:true,data:next})
  const airbags={
    batteryOff:()=>update(setBatteryOff(live.current.data)),
    unplug:(name,where)=>update(logUnplugged(live.current.data,name,where)),
    confirm:names=>update(confirmConnected(live.current.data,names)),
  }
  function checkPlan(item,on){
    let next=setCheck(live.current.data,doc.title,item,on)
    // Ticking the whole job in the list has to track the connector too.
    const removed=on&&seatRemoved(item.label), name=on&&seatRefitted(item.label)
    if(removed&&!installMode) next=logUnplugged(next,removed,shortTitle(step))
    const saved=update(next)
    if(saved&&name&&!installMode&&unplugged(next).some(x=>x.name===name)) onBatteryCheck(true)
    return saved
  }
  function savePaths(){
    if (form.source!==JSON.stringify(data.paths)) {
      tell('System paths changed. Reopen the review.');open(null);return
    }
    const entry={at:new Date().toISOString(),message:'Reviewed system paths',prior:data.paths,current:form.paths}
    if(save({...live.current,dirty:true,data:{...data,paths:form.paths,reviewPaths:false,log:[entry,...data.log]}}))open(null)
  }
  function modify(row,action){
    const previous=data.rows.find(x=>x.id===row.id)
    if(form?.source && JSON.stringify(previous)!==form.source){
      tell('Record changed on another device. Reopen the record before saving.');open(null);return
    }
    const {source,...draft}=row
    const record=savePrint(previous && tracked(previous) ? {...draft,printJob:{...draft.printJob,tracked:true}} : draft)
    try {
      if (update(edit(live.current.data,record,action))) {
        open(null)
        if (action === 'Saved') inform('Saved on this device · '+record.t)
      }
    } catch (error) { tell(error.message) }
  }
  function quickStatus(row, next) {
    const current = live.current.data.rows.find(x=>x.id===row.id)
    if (!current || JSON.stringify(current)!==JSON.stringify(row)) {
      tell('Status changed on another device. Check the record and try again.')
      return
    }
    const action = (current.s || 'Unset')+' → '+(next || 'Unset')
    if (update(edit(live.current.data, savePrint({...savePrint(current),s:next}), action))) inform(current.t+' · '+action)
  }
  function remove(){
    const current=live.current.data.rows.find(x=>x.id===form.id)
    if(!current||JSON.stringify(current)!==form.source){
      tell('Record changed on another device. Reopen the record before deleting.');open(null);return
    }
    if(!confirm('Delete "'+current.t+'"? A copy stays in History.'))return
    try{if(update(removeRow(live.current.data,current))){open(null);inform('Deleted '+current.t+' · Copy kept in History')}}
    catch(e){open(null);tell(e.message)}
  }
  function importPack(pack){
    if(!live.current.data)throw Error('Import your full backup first, then the document pack.')
    const before=live.current.data, after=applyDocs(before,pack)
    if(!update(after))return
    go('Library')
    const plan=after.docs.find(x=>x.title===planTitle), ticks=plan&&tickReport(plan,before,after)
    const skipped=after.log.find(x=>x.message.startsWith('Left alone'))
    inform('Imported '+after.release+'.'+(ticks?` Checks kept: ${ticks.kept}. Reopened because the steps changed: ${ticks.changed.length}${ticks.changed.length?' ('+ticks.changed.join(', ')+')':''}. Retired: ${ticks.retired}.`:'')
      +(skipped&&!before.log.includes(skipped)?' '+skipped.message+'.':''))
  }
  async function applyOffer(){
    working(true)
    try{importPack(await fetchPack(getConfig().token,offer.id))}
    catch(e){tell(e instanceof TypeError||e.name==='TimeoutError'?'No connection. Try the update again when you are back online.':e.message)}
    finally{working(false)}
  }
  async function load(e){
    const file=e.target.files[0];e.target.value=''
    if(!file)return
    try{
      const parsed=JSON.parse(await file.text())
      if(packFormats.includes(parsed?.format)){importPack(parsed);return}
      const next=validate(parsed)
      // A backup made elsewhere may predate step tracking. Keep the ticks already here.
      if(!next.checks&&data?.checks)next.checks=data.checks
      if(data&&!confirm('Replace this device’s audio records? This syncs when connected. Export a backup first.'))return
      if(save({data:next,dirty:true,rev:live.current.rev,base:live.current.base}))go('Overview')
    }catch(err){tell(err.message)}
  }
  if(state.blocked)return <p role="alert">Saved data could not be read. Storage has been left untouched.</p>
  const rows=data?.rows||[], of=k=>rows.filter(x=>x.k===k)
  const stages=of('Stages'), total=stages.reduce((n,r)=>n+r.tasks.length,0),done=stages.reduce((n,r)=>n+r.done.length,0)
  const issues=data ? openIssues(data) : []
  const pathText=data?.paths?.map(([title,path])=><p key={title}><strong>{title}</strong><br/>{path}</p>)
  const guides=(data?.docs||[]).map(doc=>({doc,steps:outline(doc).steps})).filter(x=>x.steps.length)
  const guideCards=guides.map(({doc,steps})=>{
    const record=recordFor(data,doc.title),count=countDone(record,steps),next=steps.find(x=>!isDone(record,x))
    return <article key={doc.title}><div className="ag-row"><h2>{doc.title}</h2><strong>{count} / {steps.length} steps</strong></div>
      <progress aria-label={doc.title+' progress'} value={count} max={steps.length}/>
      <p>{next?'Next: '+next.label:'All steps done.'}</p>
      <button className="ag-primary" onClick={()=>openDoc(doc.title,{step:next?.key})}>{!next?'Review guide':count?'Continue guide →':'Start guide →'}</button>
    </article>})
  const planned=(data?.docs||[]).filter(doc=>doc.sessions?.length)
  // One install plan replaces the separate task list. The old task records stay in the data.
  const master=planned.find(doc=>doc.title===planTitle)
  const sessionCards=full=>planned.map(doc=>{
    const {record, plan, all, count, next} = sessionSummary(data, doc)
    return <article key={doc.title}><div className="ag-row"><h2>{doc.title}</h2><ProgressCount done={count} total={all.length} /></div>
      <progress aria-label={doc.title+' progress'} value={count} max={all.length}/>
      {full && doc===master && plan.length>0 && <button className="ag-primary start-work" onClick={()=>{
        setInstallMode(true)
        openDoc(doc.title,{step:(next || plan[0]).title})
      }}>Install mode</button>}
      {full?<div className="ag-sessions">{plan.map((x,i)=>{const n=countDone(record,x.items)
        return <Fragment key={x.title}>{x.group&&x.group!==plan[i-1]?.group&&<h3>{x.group}</h3>}
          <button onClick={()=>openDoc(doc.title,{step:x.title})}><span>{n===x.items.length?'✓ ':''}{x.title}</span><small>{n} / {x.items.length}</small></button></Fragment>})}</div>
      :<><p>{next?'Next: '+next.title:'All sessions done.'}</p>{next?.note&&<p className="ag-note">{next.note}</p>}
      <button className="ag-primary" onClick={()=>openDoc(doc.title,{step:next?.title})}>{!next?'Review guide':countDone(record,next.items)?'Continue session →':'Start session →'}</button></>}
    </article>})
  const teardown=data?.docs.find(d=>d.title==='Teardown guide'), sessionDoc=master||teardown
  const sessionFor=row=>findSession(sessionDoc,row.t)
  const group=view==='Install'?'Stages':view==='Inventory'?kind:view
  const list=view==='Inventory' ? stock.rows : of(group).filter(x=>(filter==='@open'?x.s!=='Resolved':!filter||x.s===filter)&&[x.t,x.n,x.s,x.q,...(x.tasks||[])].join(' ').toLowerCase().includes(search.trim().toLowerCase()))
  const controls=<div className="ag-row">
    <input hidden ref={input} type="file" accept=".json" onChange={load}/>
    <button disabled={busy} onClick={()=>input.current.click()}>Import backup</button>
    {data&&<button onClick={()=>backup(data)}>Export backup</button>}
    {location.protocol!=='file:'&&<button disabled={busy} onClick={()=>send()}>{busy?'Syncing…':'Sync now'}</button>}
    {dirty&&location.protocol!=='file:'&&<button disabled={busy} onClick={()=>{if(confirm('Discard local edits and load the saved cloud copy?'))send(true)}}>Load cloud copy</button>}
  </div>
  return <Theme.Provider value={theme}><section className="ag" data-page={view} ref={root}>
    {data&&batteryCheck&&<BatteryCheck data={data} onConfirm={airbags.confirm} onClose={()=>onBatteryCheck(false)}/>}
    {data&&<nav aria-label="Audio sections">{views.map(v=><button key={v} aria-pressed={v===view} onClick={()=>switchView(v)}>{v==='3D Printing'?'Printing':v}</button>)}</nav>}
    <div className="audio-toolbar">
      <div className="ag-meta"><span>{data?.release||'Private workspace'}</span>
    <span role="status">{audioStatus({busy,local:location.protocol==='file:'||!getConfig().token,failed,dirty,rev})}</span></div>
    {spot && <div className="ag-float"><button onClick={returnTo}>← Back to {spot.label}</button></div>}
    </div>
    <Feedback error onDismiss={()=>tell('')}>{notice}</Feedback>
    <Feedback onDismiss={()=>inform('')}>{info}</Feedback>
    {data&&packWaiting(data,offer)&&<article className="ag-offer"><h2>Guide update ready</h2>
      <p><strong>{offer.release}</strong>{offer.summary&&<><br/>{offer.summary}</>}</p>
      <p className="ag-fine">Your ticks and notes stay. A step that changed is unticked so you can check it again.</p>
      <button className="ag-primary" disabled={busy} onClick={applyOffer}>{busy?'Please wait…':'Update now'}</button></article>}
    {!data&&<article><h2>Bring in your audio build</h2><p>Import your private Garage JSON backup or set your plan token in More → Settings and sync. Records stay on this device for offline use.</p>{controls}</article>}
    {data&&view==='Overview'&&<>
      {!master&&<article><div className="ag-row"><h2>Installation progress</h2><ProgressCount done={done} total={total} /></div>
        <progress value={done} max={total}/>
        <p>{stages.flatMap(x=>x.tasks.filter((_,i)=>!x.done.includes(i)))[0]||'All installation tasks checked.'}</p>
        <button className="ag-primary" onClick={()=>go('Install')}>Open task list →</button>
      </article>}
      {guideCards}{sessionCards(false)}
      <div className="ag-grid">{[...inventory,'Issues'].map(k=><button key={k} onClick={()=>{
          if(k==='Issues'){go(k);status('@open')}
          else {stock.reset(k.toLowerCase());go('Inventory',k)}
        }}>
        <b>{k==='Issues'?issues.length:of(k).length}</b>{k==='Issues'?'Open issues':k}</button>)}</div>
      <article><h2>System design</h2>
      {data.reviewPaths && <p role="status">Build records changed. Review these reference paths against the current plan.</p>}
      {data.paths?.length>0 && <button onClick={()=>open({paths:data.paths.map(pair=>[...pair]),source:JSON.stringify(data.paths)})}>Review system paths</button>}
      {pathText}
      <div className="ag-row"><button className="ag-primary" onClick={()=>switchView('Diagram')}>Open the diagram</button><button onClick={()=>go('Plan')}>Build decisions</button><button onClick={()=>go('Library')}>Reference library</button></div></article>
      <article><h2>Backup & sync</h2><p>Changes sync by themselves. Backups also go to your private GitHub repo once it is set up. Use these buttons only if you need a copy by hand.</p>{controls}</article>
    </>}
    {data&&view==='Photos'&&<Photos titles={master?.sessions.map(x=>x.title)||[]}/>}
    {data&&view==='Diagram'&&(system?<SystemMap map={system} rows={rows} onOpen={(title,section)=>openDoc(title,{section})}/>
      :<article><h2>System diagram</h2><p>The diagram comes with a guide update. If one is offered above, tap Update now. Until then, here are the same paths in words.</p>{pathText}</article>)}
    {view==='3D Printing'&&<Printing docs={data.docs} {...{rows,filter,status,search,query,open,quickStatus}}/>}
    {view==='Inventory'&&<div className="ag-row stock-tabs">{inventory.map(k=><button key={k} aria-pressed={kind===k} onClick={()=>go(view,k)}>{k==='Audio gear'?'Gear':k} · {of(k).length}</button>)}</div>}
    {view==='Install'&&<>{guideCards}{sessionCards(true)}</>}
    {view==='Plan'&&master&&!search&&!filter&&<article><h2>Sessions</h2><div className="ag-sessions">{sessionPlan(master,data.docs).map(x=>{const n=countDone(recordFor(data,master.title),x.items)
      return <button key={x.title} onClick={()=>openDoc(master.title,{step:x.title})}><span>{n===x.items.length?'✓ ':''}{x.title}</span><small>{n} / {x.items.length}</small></button>})}</div></article>}
    {kinds.includes(group)&&!(master&&group==='Stages')&&<>
      {view==='Inventory' && stock.controls}
      <div className="ag-row">{view!=='Inventory' && <input type="search" placeholder={'Search '+group.toLowerCase()} aria-label="Search records" value={search} onChange={e=>query(e.target.value)}/>}
      {group!=='Stages'&&<>{view!=='Inventory' && <select aria-label="Filter status" value={filter} onChange={e=>status(e.target.value)}><option value="">All statuses</option>{group==='Issues'&&<option value="@open">Unresolved</option>}{[...new Set(of(group).map(x=>x.s))].filter(Boolean).map(x=><option key={x}>{x}</option>)}</select>}
      <button className="add-action" onClick={()=>open({id:crypto.randomUUID(),k:group,t:'',n:'',q:'',s:group==='Issues'?'Open':'Planned'})}><i className="ti ti-plus" aria-hidden="true" /> Add {({'Audio gear':'gear', Parts:'part', Tools:'tool', Issues:'issue', Plan:'decision'})[group]}</button></>}</div>
      {view!=='Inventory'&&!list.length&&<Empty>{search || filter ? 'No matches. Clear the search or change the status.' : group==='Issues' ? 'No issues logged. Use Add issue to track a problem.' : 'No records yet.'}</Empty>}
      {list.map(x=><article className="audio-record" data-result={x.id} key={x.id}><div className="ag-row"><h3>{x.t}</h3>
        {view==='Inventory' ? <StatusPicker name={x.t} value={x.s} choices={choices(x)} change={next=>quickStatus(x,next)} />
          : x.s && <span className="stock-badge" data-status={x.s}>{x.s}</span>}
        <button aria-label={'Edit '+x.t} onClick={()=>open({...x,source:JSON.stringify(x)})}><i className="ti ti-pencil" aria-hidden="true" /></button></div>
        {x.s==='Check' && ['Audio gear','Parts'].includes(x.k) && <p>Verify physical stock before marking on hand.</p>}
        {x.tasks && <p>{stageProgress(x)} · {x.done.length} / {x.tasks.length}</p>}
        {x.q&&<span className="record-qty">Qty · {x.q}</span>}
        {x.n.length>390?<details><summary>Details & instructions</summary><p>{x.n}</p></details>:<p>{x.n}</p>}
        {sessionFor(x)?<button onClick={()=>openDoc(sessionDoc.title,{step:sessionFor(x)})}>Open session checklist</button>
          :teardown&&/Teardown guide/.test(x.n)&&<button onClick={()=>openDoc('Teardown guide',{section:x.n.match(/Teardown guide · Sections? (\d+)/)?.[1]})}>Open teardown guide</button>}
        {x.tasks?.map((task,i)=><label key={i}><input type="checkbox" checked={x.done.includes(i)} onChange={e=>modify({...x,done:e.target.checked?[...x.done,i]:x.done.filter(j=>j!==i)},(e.target.checked?'Completed ':'Reopened ')+task)}/>{task}</label>)}
      </article>)}
    </>}
    {view==='Library'&&<GuideInventory rows={rows}>
      {doc?<button className="guide-back" onClick={()=>{read(null);atStep('');document.body.scrollTop=0;window.scrollTo(0,0)}}>‹ All guides</button>
        :<><p>Every guide is saved on this device for offline use.</p><div className="guide-list">{data.docs.map(x=>{
          const parts=x.sessions?.length||x.text.match(/^## /gm)?.length||0
          return <button key={x.title} onClick={()=>openDoc(x.title)}>{x.title}{x.type!=='html'&&parts>1&&<small>{parts} {x.sessions?.length?'sessions':'sections'}</small>}</button>})}</div></>}
      {!doc?null:doc.type==='html'?<ReferenceFrame key={doc.title} doc={doc} theme={theme}
        record={recordFor(data,doc.title)} step={step} onStep={atStep}
        onCheck={(item,on)=>update(setCheck(live.current.data,doc.title,item,on))}
        onNotes={notes=>update(setNotes(live.current.data,doc.title,notes))}/>:doc.sessions?.length?<SessionGuide data={data} airbags={airbags} rows={rows} working={doc===master && installMode} setWorking={setInstallMode} key={doc.title} doc={doc} docs={data.docs} record={recordFor(data,doc.title)} session={step} section={section}
        onSession={atStep} onCheck={checkPlan}
        checks={data.checks||{}} onNotes={doc===master?(notes,title)=>update(setNotes(live.current.data,title,notes)):undefined} onOpen={(title,section)=>openDoc(title,{section})}/>:<>{master&&back&&<button onClick={()=>openDoc(master.title,{step:back})}>← Back to {shortTitle(back)}</button>}<p className="scope-note">Reference. Tick steps off in the install plan.</p><LibraryDocument key={doc.title} doc={doc} section={section}/></>}
    </GuideInventory>}
    {view==='History'&&!data.log.length&&<Empty>Changes to your audio build will appear here.</Empty>}
    {view==='History'&&data.log.map((x,i)=><article key={i} data-result={x.at}><small>{historyDate(x.at)}</small><h3>{x.message}</h3>
      {x.current && <details><summary>View changes</summary>{x.current.map(([name,value],j)=><p key={j}><strong>{name}</strong><br/>Before · {x.prior[j][1]}<br/>After · {value}</p>)}</details>}
      {(x.after||x.before)&&<details><summary>{x.after?'View changes':'View deleted record'}</summary>{[x.before,x.after].map((r,j)=>r&&<p key={j}><strong>{!x.after?'Deleted':j?'After':'Before'} · {r.t}</strong><br/>{r.tasks?stageProgress(r):r.s} {r.q}<br/>{r.n}{tracked(r)&&<><br/>{Object.values(profile(r)).filter(Boolean).join(' · ')}</>}
      {r.tasks?.map((t,k)=><span key={k}><br/>{r.done.includes(k)?'✓':'○'} {t}</span>)}</p>)}</details>}</article>)}
    {form&&<dialog ref={d=>{if(d&&!d.open)d.showModal()}} onCancel={()=>open(null)}>
      {form.paths?<form onSubmit={e=>{e.preventDefault();savePaths()}}>
        <h2>Review system paths</h2>
        {form.paths.map(([name,value],i)=><label key={i}>{name}<textarea required rows={3} value={value}
          onChange={e=>open({...form,paths:form.paths.map((pair,j)=>i===j?[name,e.target.value]:pair)})}/></label>)}
        <div className="ag-row"><button type="button" onClick={()=>open(null)}>Cancel</button><button className="ag-primary">Save reviewed paths</button></div>
      </form>:<form onSubmit={e=>{e.preventDefault();if(form.t.trim())modify(form,'Saved')}}>
        <h2>{form.k}</h2>
        {view==='3D Printing'&&!form.source&&<label>Inventory group<select value={form.k} onChange={e=>open({...form,k:e.target.value})}><option>Parts</option><option>Tools</option></select></label>}
        {['t','q','s','n'].map((k,i)=>{if(form.tasks && k==='s')return null;const props={value:form[k],onChange:e=>open({...form,[k]:e.target.value})}
          return <label key={k}>{['Name','Quantity / reference','Status','Notes'][i]}
            {k==='n'?<textarea rows={7} {...props}/>:k==='s'?<select {...props}><option value="">Unset</option>{choices(form).map(v=><option key={v}>{v}</option>)}</select>:<input required={!i} {...props}/>}</label>})}
        {(tracked(form)||form.source&&tracked(data.rows.find(x=>x.id===form.id)||form))&&<PrintFields form={form} open={open}/>}
        <div className="ag-row">{form.source&&!form.tasks&&<button type="button" className="ag-delete" onClick={remove}>Delete</button>}<button type="button" onClick={()=>open(null)}>Cancel</button><button className="ag-primary" disabled={!form.t.trim()}>Save changes</button></div>
      </form>}</dialog>}
  </section></Theme.Provider>
}
