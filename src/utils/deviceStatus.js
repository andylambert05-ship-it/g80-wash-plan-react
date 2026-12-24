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

let checking, checkingWorker
export function checkShell() {
  const worker = navigator.serviceWorker?.controller
  if (checking && worker === checkingWorker) return checking
  checkingWorker = worker
  const task = (async () => {
    const src = document.querySelector('script[type="module"][src]')?.src
    if (!navigator.serviceWorker || typeof MessageChannel === 'undefined') return {ready:false,reason:'unsupported'}
    if (!worker) return {ready:false,reason:'uncontrolled'}
    if (!src) return {ready:false,reason:'unavailable'}
    const script = new URL(src).pathname
    const status = await askWorker(worker,'garage-cache-check',script,3000)
    if (!status.ready && navigator.onLine && ['missing','stale'].includes(status.reason))
      return askWorker(worker,'garage-cache-repair',script,20000)
    return status
  })().finally(()=>{if(checking===task) checking=undefined})
  checking = task
  return task
}

export function shellExplanation(reason) {
  switch (reason) {
    case 'unsupported': return 'This browser does not support offline app caching.'
    case 'uncontrolled': return 'The offline worker is not controlling this page. Reload Garage from the published site while connected.'
    case 'version': return 'A different app version is cached. Reload Garage while connected.'
    case 'missing':
    case 'stale':
    case 'repair-failed': return 'Some app files could not be saved. Check again while connected.'
    case 'storage': return 'Offline app storage is unavailable. Check your browser storage settings.'
    case 'timeout': return 'The offline cache did not respond. Check again while connected.'
    default: return 'The browser has not confirmed the offline app cache. Check again or reload Garage while connected.'
  }
}
