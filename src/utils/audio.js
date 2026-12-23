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
export function edit(d,row,action) {
  const old=d.rows.find(x=>x.id===row.id)
  const rows=old?d.rows.map(x=>x.id===row.id?row:x):[row,...d.rows]
  const log=[{at:new Date().toISOString(),message:action+' · '+row.t,before:old,after:row},...d.log]
  const reviewPaths = d.reviewPaths || (['Audio gear','Parts','Plan'].includes(row.k) &&
    (!old || old.t !== row.t || old.n !== row.n || old.q !== row.q))
  return validate({...d,rows,log,reviewPaths})
}

// The full record stays in History, so a mistaken delete can be re-entered.
export function removeRow(d,row) {
  const old=d.rows.find(x=>x.id===row.id)
  if(!old) return d
  if(d.rows.filter(x=>x.k===old.k).length===1) throw Error('Keep at least one record in '+old.k+'. Edit this one instead.')
  return validate({...d,rows:d.rows.filter(x=>x!==old),
    log:[{at:new Date().toISOString(),message:'Deleted · '+old.t,before:old},...d.log],
    reviewPaths:d.reviewPaths||['Audio gear','Parts','Plan'].includes(old.k)})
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
  return validate({...d,checks:{...d.checks,[title]:{...recordFor(d,title),notes}}})
}

// A document pack updates reference documents only. Tasks, stock, issues,
// ticked steps and notes on this device are left alone.
// garage-docs-2 can also retire documents by title, and puts its own documents
// first, in its own order. Ticks and notes of a retired document stay in the backup.
export const packFormats = ['garage-docs-1','garage-docs-2']
export const planTitle = 'Install plan'
export function applyDocs(d,pack) {
  if(!packFormats.includes(pack?.format)||!Array.isArray(pack.docs)||!pack.docs.length)
    throw Error('Choose a G80 Garage document pack.')
  const full=pack.format==='garage-docs-2', gone=full?pack.remove||[]:[]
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
  return validate({...d,docs,release:pack.release||d.release,
    log:[{at:new Date().toISOString(),message:'Updated documents · '+pack.docs.map(x=>x.title).join(', ')+(retired.length?' · Retired '+retired.join(', '):'')},...d.log]})
}

export async function sync(state,token,download=false) {
  const put=state.dirty&&!download
  const headers={Authorization:'Bearer '+token}
  if(put) Object.assign(headers,{'Content-Type':'application/json','If-Match':String(state.rev)})
  const res=await fetch(endpoint,{method:put?'PUT':'GET',cache:'no-store',headers,
    body:put?JSON.stringify(state.data):undefined,signal:AbortSignal.timeout(15000)})
  if(res.status===409) throw Error('Another device saved changes. Export your local copy before loading the cloud version.')
  if(res.status===401) throw Error('Check the plan token in More → Settings.')
  if(!res.ok) throw Error('Audio sync unavailable ('+res.status+').')
  const {rev,data}=await res.json()
  if(!Number.isSafeInteger(rev)||rev<0) throw Error('Invalid sync response.')
  if(!put&&!rev) throw Error('Cloud storage is empty. Import your private backup first.')
  return {dirty:false,rev,data:put?state.data:validate(data)}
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
