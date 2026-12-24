import {planTitle} from './audio.js'

export function guideCoverage(docs) {
  const master = docs.find(d=>d.title===planTitle)
  const expected = new Set([planTitle,...docs.map(d=>d.title)])
  for (const session of master?.sessions || [])
    for (const part of session.parts) if (part.doc) expected.add(part.doc)
  const saved = new Set(docs.filter(d=>d.text.trim()).map(d=>d.title))
  return {guides:saved.size, total:expected.size,
    complete:!!master?.sessions?.length && saved.size===expected.size && docs.every(d=>d.text.trim())}
}

export function audioStatus({busy,local,failed,dirty,rev}) {
  if (busy) return 'Syncing…'
  if (failed) return dirty ? 'Sync failed · pending changes' : 'Sync failed · check Audio'
  if (local) return 'Local only'
  if (dirty) return 'Saved locally · pending sync'
  return rev ? 'Synced · v'+rev : 'Connect to load'
}

// A network signal describes connectivity only. It cannot confirm a server write.
export function deviceSummary({online, shell, plan, guides, complete, washPending, audioPending, washError, audioError}) {
  const ready = shell === true && plan && guides > 0 && complete === true
  const pending = []
  if (washPending) pending.push('wash')
  if (audioPending) pending.push('audio')
  const cacheLabel = ready ? 'Offline ready' : shell === null ? 'Checking offline access' : 'Offline access limited'
  const attention = pending.length ? 'Pending · '+pending.join(' + ') : washError || audioError ? 'Sync needs attention' : ''
  return {ready, cacheLabel, attention, connection:online ? 'Online' : 'Offline'}
}

function askWorker(worker, type, script, timeout) {
  return new Promise(resolve => {
    const {port1,port2} = new MessageChannel()
    const finish = status => { clearTimeout(timer); port1.close(); resolve(status) }
    const timer = setTimeout(()=>finish({ready:false,reason:'timeout'}),timeout)
    port1.onmessage = e => finish({ready:e.data?.ready===true,reason:e.data?.reason})
    try { worker.postMessage({type,script},[port2]) }
    catch { finish({ready:false,reason:'unavailable'}) }
  })
}

// Registration is shared by startup and the status retry. Use an explicit
// scope derived from the deployed entry bundle, not from the current URL.
let registrationTask
function bounded(promise, ms) {
  let timer
  return Promise.race([promise,new Promise((_,reject)=>{
    timer=setTimeout(()=>reject(Object.assign(new Error('Timed out'),{name:'TimeoutError'})),ms)
  })]).finally(()=>clearTimeout(timer))
}
async function registerWorker(sw, src) {
  if (registrationTask) return registrationTask
  registrationTask = (async()=>{
    const url = new URL('../sw.js',src)
    const scope = new URL('../',src).pathname
    try {
      const reg = await bounded(sw.register(url.href,{scope,updateViaCache:'none'}),10000)
      return {reg}
    } catch (error) {
      return {reason:error.name==='TimeoutError'?'registration-timeout':'registration-failed',
        detail:error.name||'Error'}
    }
  })().finally(()=>{registrationTask=undefined})
  return registrationTask
}

function waitForControl(sw, reg, script, timeout=15000) {
  return new Promise(resolve=>{
    let observed, claimed, timer, finished=false
    function finish(result) {
      if(finished)return
      finished=true
      clearTimeout(timer)
      sw.removeEventListener('controllerchange',inspect)
      sw.removeEventListener('message',onMessage)
      reg.removeEventListener('updatefound',inspect)
      observed?.removeEventListener('statechange',inspect)
      resolve(result)
    }
    function onMessage(event) {
      if(event.data?.type==='garage-install-error' && event.source===observed)
        finish({reason:'installation-failed',detail:event.data.reason})
    }
    function inspect() {
      if(sw.controller)return finish({worker:sw.controller})
      const next=reg.installing||reg.waiting||reg.active
      if(observed?.state==='redundant'&&!reg.active&&!next)
        return finish({reason:'installation-failed'})
      if(next!==observed) {
        observed?.removeEventListener('statechange',inspect)
        observed=next
        observed?.addEventListener('statechange',inspect)
      }
      if(observed?.state==='redundant'&&!reg.active)
        return finish({reason:'installation-failed'})
      if(reg.active?.state==='activated' && reg.active!==claimed) {
        claimed=reg.active
        try { claimed.postMessage({type:'garage-claim',script}) } catch {}
      }
    }
    timer=setTimeout(()=>finish(sw.controller?{worker:sw.controller}:
      {reason:reg.active?'uncontrolled':reg.installing||reg.waiting?'installation-pending':'installation-failed'}),timeout)
    sw.addEventListener('controllerchange',inspect)
    sw.addEventListener('message',onMessage)
    reg.addEventListener('updatefound',inspect)
    inspect()
  })
}

export async function ensureWorker(sw,src,online,timeout) {
  if(sw.controller)return {worker:sw.controller}
  // Vite's development server is not the built offline app.
  if(!new URL(src).pathname.includes('/assets/'))return {reason:'preview'}
  if(!online)return {reason:'uncontrolled'}
  const result=await registerWorker(sw,src)
  if(!result.reg)return result
  return waitForControl(sw,result.reg,new URL(src).pathname,timeout)
}

// Retain the existing update policy without making registration depend on a
// load event that may already have fired. Status checks handle first install.
export function startWorkerUpdates() {
  const sw=navigator.serviceWorker
  if(!sw)return
  const initial=sw.controller
  const src=document.querySelector('script[type="module"][src]')?.src
  if(!initial&&navigator.onLine&&src&&new URL(src).pathname.includes('/assets/'))
    registerWorker(sw,src)
  let updateReady=false, reloading=false
  const reloadIfSafe=()=>{
    if(!updateReady||reloading)return
    reloading=true
    location.reload()
  }
  sw.addEventListener('controllerchange',()=>{
    if(!initial)return
    updateReady=true
    if(document.hidden)reloadIfSafe()
  })
  const checkForUpdate=async()=>{
    if(!navigator.onLine)return
    try {
      const reg=await sw.getRegistration()
      await reg?.update()
    }catch{}
  }
  checkForUpdate()
  setInterval(checkForUpdate,60000)
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden)checkForUpdate()
    reloadIfSafe()
  })
}

let checking, checkingWorker
export function checkShell() {
  const worker = navigator.serviceWorker?.controller
  if (checking && worker === checkingWorker) return checking
  checkingWorker = worker
  const task = (async () => {
    const src = document.querySelector('script[type="module"][src]')?.src
    if (!navigator.serviceWorker || typeof MessageChannel === 'undefined') return {ready:false,reason:'unsupported'}
    if (!src) return {ready:false,reason:'unavailable'}
    const connection = worker ? {worker} : await ensureWorker(navigator.serviceWorker,src,navigator.onLine)
    if (!connection.worker) return {ready:false,...connection}
    const script = new URL(src).pathname
    const status = await askWorker(connection.worker,'garage-cache-check',script,3000)
    if (!status.ready && navigator.onLine && ['missing','stale'].includes(status.reason))
      return askWorker(connection.worker,'garage-cache-repair',script,20000)
    return status
  })().finally(()=>{if(checking===task) checking=undefined})
  checking = task
  return task
}

export function shellExplanation(reason) {
  switch (reason) {
    case 'unsupported': return 'This browser does not support offline app caching.'
    case 'preview': return 'Offline app caching requires a published or built Garage preview.'
    case 'registration-failed': return 'The browser rejected offline worker registration. Check browser permissions or try again.'
    case 'registration-timeout': return 'Offline worker registration timed out. Check again while connected.'
    case 'installation-failed': return 'The offline worker could not install its app files. Check again while connected.'
    case 'installation-pending': return 'The offline worker is still installing. Keep Garage open and try again.'
    case 'uncontrolled': return 'The offline worker is not controlling this page. Open Garage in a normal browser tab and reload while connected.'
    case 'version': return 'A different app version is cached. Reload Garage while connected.'
    case 'missing':
    case 'stale':
    case 'repair-failed': return 'Some app files could not be saved. Check again while connected.'
    case 'storage': return 'Offline app storage is unavailable. Check your browser storage settings.'
    case 'timeout': return 'The offline cache did not respond. Check again while connected.'
    default: return 'The browser has not confirmed the offline app cache. Check again or reload Garage while connected.'
  }
}
