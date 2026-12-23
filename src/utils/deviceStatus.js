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

export function checkShell() {
  const worker = navigator.serviceWorker?.controller
  const script = document.querySelector('script[type="module"][src]')?.src
  if (!worker || !script || typeof MessageChannel === 'undefined') return Promise.resolve(false)
  return new Promise(resolve => {
    const {port1,port2} = new MessageChannel()
    const finish = ready => { clearTimeout(timer); port1.close(); resolve(ready) }
    const timer = setTimeout(()=>finish(false),3000)
    port1.onmessage = e => finish(e.data?.ready === true)
    try { worker.postMessage({type:'garage-cache-check',script:new URL(script).pathname},[port2]) }
    catch { finish(false) }
  })
}
