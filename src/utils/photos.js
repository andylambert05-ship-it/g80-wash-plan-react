// Build photos: saved on this device first, then sent to private storage.
// They never go in this repo or in the audio records.
import { endpoint } from './audio.js'

// What to do about the server's list. Local photos carry waiting: 'add' | 'note' | 'remove' | undefined.
export function compare(local, cloud) {
  const mine = new Map(local.map(p => [p.id,p])), theirs = new Map(cloud.photos.map(p => [p.id,p])), gone = new Set(cloud.removed)
  return {
    send:local.filter(p => p.waiting==='add' && !gone.has(p.id)),
    notes:local.filter(p => p.waiting==='note' && theirs.has(p.id)),
    remove:local.filter(p => p.waiting==='remove'),
    save:cloud.photos.filter(p => !mine.has(p.id) || (!mine.get(p.id).waiting && mine.get(p.id).note!==p.note)),
    // Deleted on another device. A photo that merely is not on the server is never dropped.
    drop:local.filter(p => gone.has(p.id)).map(p => p.id),
  }
}
// Plan order, with photos from unknown sessions and general ones last.
export function bySession(photos, titles) {
  const short = t => t.split(' · ')[0], groups = new Map(titles.map(t => [short(t),{title:t,photos:[]}])), other = {title:'Other photos',photos:[]}
  for (const p of [...photos].sort(byTime)) (groups.get(short(p.session)) || other).photos.push(p)
  return [...groups.values(),other].filter(g => g.photos.length)
}

export const byTime = (a,b) => (a.taken+a.id < b.taken+b.id ? -1 : 1)

const listeners = new Set()
let list = [], loaded = null, problem = '', running = null
const tell = () => { const now = {photos:list.filter(p => p.waiting!=='remove'), waiting:list.filter(p => p.waiting).length, problem, ready:!!loaded}; listeners.forEach(f => f(now)) }
export function watchPhotos(f) {
  listeners.add(f)
  open().then(tell,() => { problem = 'This browser is not letting the app save photos.'; tell() })
  return () => listeners.delete(f)
}

let opening = null
function db() {
  return opening ??= new Promise((ok,no) => {
    const r = indexedDB.open('g80-photos',1)
    r.onupgradeneeded = () => { r.result.createObjectStore('photos',{keyPath:'id'}); r.result.createObjectStore('pictures') }
    r.onsuccess = () => ok(r.result)
    r.onerror = () => { opening = null; no(r.error) }
  })
}
async function store(name, mode, act) {
  const d = await db()
  return new Promise((ok,no) => { const t = d.transaction(name,mode), q = act(...[name].flat().map(n => t.objectStore(n))); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error) })
}
const open = () => loaded ??= store('photos','readonly',s => s.getAll()).then(x => { list = x }).catch(e => { loaded = null; throw e })
const put = async p => { await store('photos','readwrite',s => s.put(p)); list = [...list.filter(x => x.id!==p.id),p]; tell() }
const forget = async id => { await store(['photos','pictures'],'readwrite',(a,b) => { a.delete(id); b.delete(id+'/full'); b.delete(id+'/small') }); list = list.filter(x => x.id!==id); tell() }

function canvas(img, max) {
  const scale = Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight)), c = document.createElement('canvas')
  c.width = Math.round(img.naturalWidth*scale); c.height = Math.round(img.naturalHeight*scale)
  c.getContext('2d').drawImage(img,0,0,c.width,c.height)
  return c
}
const jpeg = (c,q) => c.toDataURL('image/jpeg',q).split(',')[1]
// Large enough to read a wire label. Drawing it again also leaves out the location a phone stores in a photo.
async function shrink(file) {
  // Read as data, not as a blob link: a blob link can fail to load without a connection.
  const src = await new Promise((ok,no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(file) })
  const img = new Image()
  img.src = src
  await img.decode()
  let full = ''
  for (const [size,q] of [[2000,.82],[2000,.7],[1600,.7],[1200,.65]]) { full = jpeg(canvas(img,size),q); if (full.length<=1000000) break }
  return {full, small:jpeg(canvas(img,360),.72)}
}

export async function addPhotos(files, {session='', job=''}, token) {
  await open()
  navigator.storage?.persist?.().catch(() => {})
  let failed = 0
  for (const file of files) {
    try {
      const {full, small} = await shrink(file), id = crypto.randomUUID()
      const at = file.lastModified>Date.UTC(2020,0) && file.lastModified<=Date.now()+60000 ? file.lastModified : Date.now()
      const photo = {id, session, job, note:'', taken:new Date(at).toISOString(), waiting:'add'}
      // The picture and its details go in together, so there is never one without the other.
      await store(['photos','pictures'],'readwrite',(a,b) => { b.put(full,id+'/full'); b.put(small,id+'/small'); a.put(photo) })
      list = [...list,photo]; tell()
    } catch { failed++ }
  }
  syncPhotos(token)
  return failed
}
export async function noteOn(photo, note, token) {
  const now = list.find(p => p.id===photo.id)
  if (!now || now.waiting==='remove' || now.note===note) return // the note box saves as it closes, even when the photo was just deleted
  await put({...now,note,waiting:now.waiting || 'note'})
  syncPhotos(token)
}
export async function removePhoto(photo, token) { await put({...photo,waiting:'remove'}); syncPhotos(token) }

async function call(token, query='', options={}) {
  const res = await fetch(endpoint.replace('/audio','/photos')+query,{cache:'no-store',...options,headers:{Authorization:'Bearer '+token,...(options.body && {'Content-Type':'application/json'})},signal:AbortSignal.timeout(60000)})
  if (res.status===405) throw Error('Photos are saved on this device. They back up after the server update.')
  if (res.status===401) throw Error('Check the plan token in More → Settings.')
  if (!res.ok && res.status!==410) throw Error('Photo backup is unavailable ('+res.status+'). It tries again by itself.')
  return {...await res.json(), gone:res.status===410}
}
export async function picture(id, size, token) {
  const key = id+'/'+size, saved = await store('pictures','readonly',s => s.get(key)).catch(() => null)
  if (saved) return 'data:image/jpeg;base64,'+saved
  if (!token || !navigator.onLine) throw Error('Not on this device yet')
  const got = (await call(token,'?id='+id+(size==='small' ? '&size=small' : ''))).picture
  if (!got) throw Error('Not found')
  store('pictures','readwrite',s => s.put(got,key)).catch(() => {})
  return 'data:image/jpeg;base64,'+got
}

export function syncPhotos(token) {
  if (!token || !navigator.onLine) return Promise.resolve()
  // One run at a time. A photo added meanwhile gets its own run afterwards.
  return running = (running || Promise.resolve()).then(() => run(token)).catch(() => {})
}
async function run(token) {
  try {
    await open()
    const todo = compare(list,await call(token))
    const still = p => list.find(x => x.id===p.id)
    for (const id of todo.drop) await forget(id)
    for (const p of todo.save) await put({id:p.id,session:p.session,job:p.job,note:p.note,taken:p.taken})
    for (const p of todo.send) {
      const [image,small] = await Promise.all(['full','small'].map(size => store('pictures','readonly',s => s.get(p.id+'/'+size))))
      const {waiting, id, ...details} = p, reply = await call(token,'?id='+id,{method:'PUT',body:JSON.stringify({...details,image,small})})
      const now = still(p)
      if (reply.gone) { await forget(id); continue }
      // Changed while it was uploading: keep what is still waiting.
      if (now) await put({...now,waiting:now.waiting==='remove' ? 'remove' : now.note!==p.note ? 'note' : undefined})
    }
    for (const p of [...todo.notes,...list.filter(x => x.waiting==='note' && todo.send.some(y => y.id===x.id))]) {
      const reply = await call(token,'?id='+p.id,{method:'PUT',body:JSON.stringify({note:p.note})}), now = still(p)
      if (reply.gone) await forget(p.id)
      else if (now?.waiting==='note' && now.note===p.note) await put({...now,waiting:undefined})
    }
    for (const p of list.filter(x => x.waiting==='remove')) { await call(token,'?id='+p.id,{method:'DELETE'}); await forget(p.id) }
    problem = ''
  } catch (e) {
    problem = e instanceof TypeError || e.name==='TimeoutError' ? '' : e.message
  }
  tell()
}
