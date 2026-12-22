export const key = 'g80.private.audio.v1'
export const endpoint = 'https://m3care-anthropic-proxy.andy-lambert05.workers.dev/api/audio'
export const kinds = ['Plan','Stages','Audio gear','Parts','Tools','Issues']
export function validate(d) {
  const str = x => typeof x === 'string'
  if ((d?.paths!==undefined && (!Array.isArray(d.paths)||!d.paths.every(p=>Array.isArray(p)&&p.length===2&&p.every(str)))) || d?.format !== 'garage-1' || !str(d.release) || !Array.isArray(d.rows) ||
      !Array.isArray(d.docs) || !Array.isArray(d.log) ||
      d.docs.some(x=>!str(x?.title)||!str(x.text)||!['html','text'].includes(x.type)) ||
      d.log.some(x=>!str(x?.at)||!str(x.message)) ||
      d.rows.some(x=>!x || !kinds.includes(x.k)||![x.id,x.t,x.n,x.s,x.q].every(str)||
        !x.id||!x.t.trim()|| (x.k==='Stages' && (!Array.isArray(x.tasks)||!x.tasks.every(str)||
        !Array.isArray(x.done)||!x.done.every(i=>Number.isInteger(i)&&i>=0&&i<x.tasks.length)))) ||
      new Set(d.rows.map(x=>x.id)).size!==d.rows.length ||
      !kinds.every(k=>d.rows.some(x=>x.k===k)))
    throw Error('Choose a complete G80 Garage audio backup.')
  return d
}
export function edit(d,row,action) {
  const old=d.rows.find(x=>x.id===row.id)
  const rows=old?d.rows.map(x=>x.id===row.id?row:x):[row,...d.rows]
  const log=[{at:new Date().toISOString(),message:action+' · '+row.t,before:old,after:row},...d.log]
  return validate({...d,rows,log})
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
