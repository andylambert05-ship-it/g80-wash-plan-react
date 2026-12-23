// A network signal describes connectivity only. It cannot confirm a server write.
export function deviceSummary({online, shell, plan, guides, washPending, audioPending, washError, audioError}) {
  const ready = shell === true && plan && guides > 0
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
