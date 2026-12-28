import {tracked} from './printing.js'
export const key = 'g80.private.audio.v1'
export const endpoint = 'https://m3care-anthropic-proxy.andy-lambert05.workers.dev/api/audio'
export const kinds = ['Plan','Stages','Audio gear','Parts','Tools','Issues']
export function validate(d) {
  const str = x => typeof x === 'string'
  const marks = c => c && typeof c === 'object' && !Array.isArray(c) && Object.values(c).every(v =>
    v && str(v.notes) && v.done && typeof v.done === 'object' && !Array.isArray(v.done) && Object.values(v.done).every(str))
  const drawings = f => f && typeof f === 'object' && !Array.isArray(f) && Object.values(f).every(str)
  const plan = a => Array.isArray(a) && a.every(x => x && str(x.title) && ['group','note'].every(k => x[k]===undefined || str(x[k])) && Array.isArray(x.parts) && x.parts.every(p => p &&
    ['doc','s','sub','phase','as','title','note'].every(k => p[k]===undefined || str(p[k])) &&
    (p.nums===undefined || (Array.isArray(p.nums) && p.nums.every(Number.isInteger)))))
  const paths = a => Array.isArray(a) && a.every(p=>Array.isArray(p)&&p.length===2&&p.every(str))
  if ((d?.paths!==undefined && !paths(d.paths)) || (d?.checks!==undefined && !marks(d.checks)) || d?.format !== 'garage-1' || !str(d.release) || !Array.isArray(d.rows) ||
      !Array.isArray(d.docs) || !Array.isArray(d.log) ||
      d.docs.some(x=>!str(x?.title)||!str(x.text)||!['html','text'].includes(x.type)||(x.sessions!==undefined&&!plan(x.sessions))||(x.figures!==undefined&&!drawings(x.figures))) ||
      d.log.some(x=>!str(x?.at)||!str(x.message) ||
        (x.current && (!paths(x.current)||!paths(x.prior)||x.current.length!==x.prior.length))) ||
      d.rows.some(x=>!x || !kinds.includes(x.k)||![x.id,x.t,x.n,x.s,x.q].every(str)||
        !x.id||!x.t.trim()|| (x.k==='Stages' && (!Array.isArray(x.tasks)||!x.tasks.every(str)||
        !Array.isArray(x.done)||!x.done.every(i=>Number.isInteger(i)&&i>=0&&i<x.tasks.length)))) ||
      new Set(d.rows.map(x=>x.id)).size!==d.rows.length ||
      !kinds.every(k=>d.rows.some(x=>x.k===k)))
    throw Error('Choose a complete G80 Garage audio backup.')
  const holes = d.rows.find(row=>row.k==='Tools' && /cable holes (?:C\d+\/)+C\d+/.test(row.n))
    ?.n.match(/cable holes ((?:C\d+\/)+C\d+)/)?.[1].split('/')
  return {...d,docs:d.docs.map(doc => doc.type === "text" ? {...doc,text:referenceText(doc.text,holes)} : doc)}
}
// The path review only matters when a change can alter the signal or power path: any gear change, or a
// part or plan record whose equipment, fuse or cable words change. Print jobs never do.
const pathWords = /klar-?net|v[ -]?eight|helix|nighthawk|vfdb2|vanl1|morel|ci5|inspire 3|gus-?12|booster|idrive|amplifiers?|capacitors?|crossovers?|line outputs?|rca|(?<!tpu )\b\d+(?:\.\d+)? ?a\b|\d+(?:\/0)? ?awg/gi
const pathText = row => !row ? '' : [...new Set((row.t+'\n'+row.n).toLowerCase().match(pathWords)||[])].sort().join()
export function changesPaths(old,row) {
  const kind=(row||old).k
  if(kind==='Audio gear') return !old||!row||old.t!==row.t||old.n!==row.n||old.q!==row.q
  if([old,row].some(x=>x&&tracked(x))) return false
  return ['Parts','Plan'].includes(kind) && pathText(old)!==pathText(row)
}
export function edit(d,row,action) {
  const old=d.rows.find(x=>x.id===row.id)
  const rows=old?d.rows.map(x=>x.id===row.id?row:x):[row,...d.rows]
  const log=[{at:new Date().toISOString(),message:action+' · '+row.t,before:old,after:row},...d.log]
  const reviewPaths = d.reviewPaths || changesPaths(old,row)
  return validate({...d,rows,log,reviewPaths})
}

// The full record stays in History, so a mistaken delete can be re-entered.
export function removeRow(d,row) {
  const old=d.rows.find(x=>x.id===row.id)
  if(!old) return d
  if(d.rows.filter(x=>x.k===old.k).length===1) throw Error('Keep at least one record in '+old.k+'. Edit this one instead.')
  return validate({...d,rows:d.rows.filter(x=>x!==old),
    log:[{at:new Date().toISOString(),message:'Deleted · '+old.t,before:old},...d.log],
    reviewPaths:d.reviewPaths||changesPaths(old,null)})
}

// ── Progress inside reference documents ──────────────────────────────────────
// data.checks = { [document title]: { done: { [key]: label }, notes } }
// The label is stored beside the key so that when a document is updated, a step
// whose wording changed shows as not done instead of silently staying ticked.
const blank = {done:{},notes:''}
export const recordFor = (d,title) => (d.checks && Object.hasOwn(d.checks,title) && d.checks[title]) || blank
export const isDone = (record,item) => Object.hasOwn(record.done,item.key) && record.done[item.key]===(item.mark||item.label)
export const countDone = (record,items) => items.filter(x=>isDone(record,x)).length

export function setCheck(d,title,item,on) {
  const record=recordFor(d,title), done={...record.done}
  if(on) done[item.key]=item.mark||item.label
  else delete done[item.key]
  return validate({...d,checks:{...d.checks,[title]:{...record,done}},
    log:[{at:new Date().toISOString(),message:(on?'Completed ':'Reopened ')+item.label+' · '+title},...d.log]})
}
export function setNotes(d,title,notes) {
  const old=recordFor(d,title).notes
  if(old===notes) return d
  // Typing saves often. Edits within half an hour share one History entry that keeps the first text.
  const message='Edited notes · '+title, now=new Date(), last=d.log[0]
  const same=last?.message===message&&last.prior&&now-new Date(last.at)<18e5
  const entry={at:now.toISOString(),message,prior:same?last.prior:[['Notes',old]],current:[['Notes',notes]]}
  return validate({...d,checks:{...d.checks,[title]:{...recordFor(d,title),notes}},log:[entry,...(same?d.log.slice(1):d.log)]})
}

// A document pack updates reference documents only. Tasks, stock, issues,
// ticked steps and notes on this device are left alone.
// garage-docs-2 can also retire documents by title, and puts its own documents
// first, in its own order. Ticks and notes of a retired document stay in the backup.
// garage-docs-3 can also correct records: rows = { set:[{id,was,...fields}], add:[row], remove:[{id,was}] }.
// was = the note the pack was written against. A record edited since then is left alone and reported.
export const packFormats = ['garage-docs-1','garage-docs-2','garage-docs-3']
export const planTitle = 'Install plan'
export function applyDocs(d,pack) {
  if(!packFormats.includes(pack?.format)||!Array.isArray(pack.docs)||!pack.docs.length)
    throw Error('Choose a G80 Garage document pack.')
  const full=pack.format!=='garage-docs-1', gone=full?pack.remove||[]:[]
  if(!Array.isArray(gone)) throw Error('Choose a G80 Garage document pack.')
  let docs=d.docs.filter(x=>!gone.includes(x.title))
  const retired=d.docs.filter(x=>gone.includes(x.title)).map(x=>x.title)
  for(const {title,type,text,sessions,figures} of pack.docs){
    const doc={title,type,text,...(sessions&&{sessions}),...(figures&&{figures})}
    const i=docs.findIndex(x=>x.title===title)
    if(i<0) docs.push(doc)
    else docs[i]=doc
  }
  if(full){
    const order=pack.docs.map(x=>x.title), at=x=>order.includes(x.title)?order.indexOf(x.title):order.length
    docs=docs.sort((a,b)=>at(a)-at(b))
  }
  let rows=d.rows
  const at=new Date().toISOString(), log=[], skipped=[], fix=pack.format==='garage-docs-3'&&pack.rows||{}
  const match=({id,was},now)=>{
    const row=rows.find(x=>x.id===id)
    if(row&&row.n!==was&&row.n!==now) skipped.push(row.t)
    return row?.n===was?row:null
  }
  for(const {was,...change} of fix.set||[]){
    const before=match({id:change.id,was},change.n)
    if(!before) continue
    const after={...before,...change}
    rows=rows.map(x=>x===before?after:x);log.unshift({at,message:'Corrected by import · '+after.t,before,after})
  }
  for(const row of fix.add||[]) if(!rows.some(x=>x.id===row.id)&&!d.log.some(x=>x.before?.id===row.id)){
    rows=[...rows,row];log.unshift({at,message:'Added by import · '+row.t,after:row})
  }
  for(const x of fix.remove||[]){
    const before=match(x)
    if(before){rows=rows.filter(r=>r!==before);log.unshift({at,message:'Replaced by the install plan · '+before.t,before})}
  }
  if(skipped.length) log.unshift({at,message:'Left alone, edited here since · '+skipped.join(', ')})
  return validate({...d,docs,rows,release:pack.release||d.release,
    log:[{at:new Date().toISOString(),message:'Updated documents · '+pack.docs.map(x=>x.title).join(', ')+(retired.length?' · Retired '+retired.join(', '):'')},...log,...d.log]})
}

// ── Two devices ──────────────────────────────────────────────────────────────
// base = what this device last had in common with the cloud. It shows which side
// changed what, so edits to different things on two devices can both be kept.
function hash(t) {
  let h=5381
  for(let i=0;i<t.length;i++) h=((h*33)^t.charCodeAt(i))>>>0
  return t.length+'.'+h.toString(36)
}
export const baseOf = d => ({checks:d.checks||{},rows:Object.fromEntries(d.rows.map(r=>[r.id,hash(JSON.stringify(r))])),
  docs:hash(JSON.stringify([d.docs,d.release])),paths:hash(JSON.stringify([d.paths,d.reviewPaths]))})

// The cloud copy plus this device's changes. null = both changed the same record, documents or paths.
export function merge(base,mine,cloud) {
  if(!base) return null
  const a=baseOf(mine), b=baseOf(cloud)
  const pick=k=>a[k]===b[k]||a[k]===base[k]?cloud:b[k]===base[k]?mine:null
  const docs=pick('docs'), paths=pick('paths')
  if(!docs||!paths) return null
  const mineRows=new Map(mine.rows.map(r=>[r.id,r])), rows=[]
  const rowOf=(id,theirs)=>{
    if(a.rows[id]===b.rows[id]||a.rows[id]===base.rows[id]) return theirs
    return b.rows[id]===base.rows[id]?mineRows.get(id):null
  }
  for(const r of cloud.rows){
    const x=rowOf(r.id,r)
    if(x===null) return null
    if(x) rows.push(x)
  }
  for(const r of [...mine.rows].reverse()) if(!b.rows[r.id]){
    if(!base.rows[r.id]) rows.unshift(r)              // added here
    else if(a.rows[r.id]!==base.rows[r.id]) return null // edited here, deleted there
  }
  const checks={}
  for(const t of new Set([...Object.keys(cloud.checks||{}),...Object.keys(mine.checks||{})])){
    const o=recordFor(base,t), m=recordFor(mine,t), c=recordFor(cloud,t), done={...c.done}
    for(const k of new Set([...Object.keys(o.done),...Object.keys(m.done)])) if(m.done[k]!==o.done[k]){
      if(m.done[k]===undefined) delete done[k]
      else done[k]=m.done[k]
    }
    const notes=m.notes===o.notes||m.notes===c.notes?c.notes:c.notes===o.notes?m.notes
      :c.notes.includes(m.notes)?c.notes:m.notes.includes(c.notes)?m.notes
      :c.notes+'\n\n[Written on another device at the same time]\n'+m.notes
    checks[t]={...c,done,notes}
  }
  const seen=new Set(cloud.log.map(x=>JSON.stringify(x)))
  const log=[...mine.log.filter(x=>!seen.has(JSON.stringify(x))),...cloud.log].sort((x,y)=>x.at<y.at?1:x.at>y.at?-1:0)
  return validate({...cloud,rows,checks,log,docs:docs.docs,release:docs.release,
    ...(paths.paths&&{paths:paths.paths}),reviewPaths:paths.reviewPaths})
}

async function call(token,options={}) {
  const res=await fetch(endpoint,{cache:'no-store',...options,headers:{Authorization:'Bearer '+token,...options.headers},signal:AbortSignal.timeout(15000)})
  if(res.status===401) throw Error('Check the plan token in More → Settings.')
  if(!res.ok&&res.status!==409) throw Error('Audio sync unavailable ('+res.status+').')
  const body=res.ok?await res.json():{}
  if(res.ok&&(!Number.isSafeInteger(body.rev)||body.rev<0)) throw Error('Invalid sync response.')
  return {conflict:res.status===409,...body}
}
export async function sync(state,token,download=false) {
  const put=(data,rev)=>call(token,{method:'PUT',headers:{'Content-Type':'application/json','If-Match':String(rev)},body:JSON.stringify(data)})
  if(state.dirty&&!download){
    let data=state.data, rev=state.rev
    for(let tries=0;tries<3;tries++){
      const saved=await put(data,rev)
      if(!saved.conflict) return {dirty:false,rev:saved.rev,data,base:baseOf(data),...(tries&&{merged:true})}
      const cloud=await call(token)
      const joined=cloud.data&&merge(state.base,state.data,validate(cloud.data))
      if(!joined) break
      data=joined;rev=cloud.rev
    }
    throw Error('Another device changed the same record. Export a backup here, then load the cloud copy.')
  }
  const cloud=await call(token)
  if(!cloud.rev) throw Error('Cloud storage is empty. Import your private backup first.')
  const data=validate(cloud.data)
  return {dirty:false,rev:cloud.rev,data,base:baseOf(data)}
}

// ── Guide updates waiting on the server ──────────────────────────────────────
// Offered only when this device's data is not on that release and no document
// update has been imported since the pack was sent.
export const packWaiting = (d,p) => !!p&&p.release!==d.release&&!d.log.some(x=>x.message.startsWith('Updated documents')&&x.at>p.saved)
export async function fetchPack(token,id) {
  const res=await fetch(endpoint.replace('/audio','/pack')+(id?'?id='+id:''),{cache:'no-store',headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(20000)})
  if(!res.ok) throw Error('The update could not be loaded ('+res.status+'). Try again.')
  const body=await res.json()
  return id?body:body.pack
}

export function stageProgress(row) {
  if (row.done.length && row.done.length === row.tasks.length) return 'Complete'
  return row.done.length ? 'In progress' : 'Planned'
}

export function referenceText(text,holes) {
  // Use the inventory's explicit hole identifiers instead of a misleading range.
  if (holes?.length) {
    const range = 'cable holes '+holes[0]+'–'+holes.at(-1)
    text = text.replaceAll(range, holes.length+' cable holes '+new Intl.ListFormat('en').format(holes))
  }
  return text
    .replace(/(\d+\/\d+) due (?:Wed|Fri) 12-(?:09|11)(?=,| \|)/g, '$1 · check receipt')
    .replace('Rafter due 12-09', 'Check receipt of rafter square')
    .replace('30-pc titanium set, due 12-09', '30-pc titanium set, verify contents')
}
