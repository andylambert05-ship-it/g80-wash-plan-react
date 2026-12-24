import { useEffect, useRef, useState } from 'react'
import { flushPending, pendingBackup, useServerCopy, washDeviceState } from '../utils/PlanStore'
import { key, validate } from '../utils/audio'
import { checkShell, deviceSummary, guideCoverage, shellExplanation } from '../utils/deviceStatus'
import './deviceStatus.css'

function audioDeviceState() {
  try {
    const saved = JSON.parse(localStorage.getItem(key))
    if (!saved) return {guides:0}
    const data = validate(saved.data)
    return {...guideCoverage(data.docs), pending:!!saved.dirty, last:saved.syncedAt}
  } catch { return {guides:0, blocked:true} }
}

function lastSync(ts) {
  return Number.isFinite(ts) ? new Date(ts).toLocaleString(undefined,{dateStyle:'medium', timeStyle:'short'}) : 'Not recorded yet'
}

export default function DeviceStatus({openAudio}) {
  const [online,setOnline] = useState(navigator.onLine)
  const [shell,setShell] = useState(null)
  const [shellReason,setShellReason] = useState('')
  const [shellDetail,setShellDetail] = useState('')
  const refreshShell = useRef(null)
  const [checkingShell,setCheckingShell] = useState(false)
  const [wash,setWash] = useState(washDeviceState)
  const [audio,setAudio] = useState(audioDeviceState)
  const [failed,setFailed] = useState(false)
  const [retry,setRetry] = useState('')
  const [backup,setBackup] = useState(null)
  function exportLocal() {
    const copy = pendingBackup()
    if (!copy || !wash.conflict) return
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([JSON.stringify(copy.data,null,2)],{type:'application/json'}))
    link.download = 'garage-local-wash-plan.json'
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),30000)
    setBackup(copy)
  }
  async function resolveWash() {
    if (!confirm('Check that your backup downloaded first. Replace local wash edits with the server copy? You will need to reapply your changes manually.')) return
    const ok = await useServerCopy(backup).catch(()=>false)
    setBackup(null)
    setRetry(ok ? '' : 'Could not switch copies. Check storage and connection, then download again.')
  }
  const panel = useRef(null)
  useEffect(()=>{
    let generation = 0
    const readWash = () => setWash(washDeviceState())
    const readAudio = () => setAudio(audioDeviceState())
    const inspect = () => {
      const id = ++generation
      setOnline(navigator.onLine)
      readWash()
      readAudio()
      setCheckingShell(true)
      checkShell().then(result=>{
        if(generation===id) {
          setShell(result.ready)
          setShellReason(result.reason)
          setShellDetail(result.detail||'')
          setCheckingShell(false)
        }
      })
    }
    refreshShell.current = inspect
    const visible = () => { if (!document.hidden) inspect() }
    const toggle = () => {if(panel.current?.open) inspect()}
    const listeners = [
      [window,'online',inspect],[window,'offline',inspect],[window,'focus',inspect],
      [window,'storage',inspect],[document,'visibilitychange',visible],
      [window,'plan-pending',readWash],[window,'garage-wash-status',readWash],
      [window,'garage-audio-saved',readAudio],[window,'garage-audio-ok',()=>setFailed(false)],
      [window,'garage-audio-error',()=>setFailed(true)],
      [navigator.serviceWorker,'controllerchange',inspect],[panel.current,'toggle',toggle]
    ]
    listeners.forEach(([el,name,fn])=>el?.addEventListener(name,fn))
    inspect()
    return ()=>{
      generation++
      refreshShell.current = null
      listeners.forEach(([el,name,fn])=>el?.removeEventListener(name,fn))
    }
  },[])
  async function retryWash() {
    setRetry('Sending…')
    const sent = await flushPending()
    setWash(washDeviceState())
    setRetry(sent ? '' : 'Still waiting. Check your connection and plan settings.')
  }
  const state = deviceSummary({online,shell,plan:wash.available,guides:audio.guides,complete:audio.complete,
    washPending:wash.pending,audioPending:audio.pending,washError:wash.failed,audioError:failed||audio.blocked})
  return <details className="device-status" ref={panel}>
    <summary>
      <span className={'device-connection'+(online?'':' warning')}>{state.connection}</span>
      <span role="status">{wash.conflict?'Wash sync conflict':wash.cacheFailed?'Check storage':state.attention || state.cacheLabel}</span>
    </summary>
    <div className="device-body">
      <h2>Offline access</h2>
      <p>{state.ready ? 'Garage, the wash plan and saved audio guides are available on this device.' :
        'Some offline access is limited on this device.'} Ask needs a connection.</p>
      <dl>
        <div><dt>App files</dt><dd>{checkingShell||shell===null?'Checking…':shell?'Cached':'Not verified'}</dd></div>
        <div><dt>Wash plan</dt><dd>{wash.available?'Saved':'Unavailable'}</dd></div>
        <div><dt>Audio guides</dt><dd>{audio.blocked?'Storage unavailable':audio.guides?audio.guides+' of '+audio.total+' saved':'None saved'}</dd></div>
      </dl>
      {shell===false && <div>
        <p>{shellExplanation(shellReason)} {shellDetail && <span> ({shellDetail})</span>}</p>
        <button disabled={!online||checkingShell} onClick={()=>refreshShell.current?.()}>{checkingShell?'Checking app files…':'Retry offline setup'}</button>
      </div>}
      <h2>Last successful sync</h2>
      <dl>
        <div><dt>Wash plan</dt><dd>{lastSync(wash.last)}</dd></div>
        <div><dt>Audio build</dt><dd>{lastSync(audio.last)}</dd></div>
      </dl>
      {wash.cacheFailed && <p role="alert">Could not update the offline copy. Free device storage and refresh while connected.</p>}
      {wash.failed && !wash.conflict && <p>Wash refresh failed. Showing the saved copy.</p>}
      {wash.pending>0 && <div><p>{wash.pending} wash {wash.pending===1?'change':'changes'} waiting to sync.</p>
        {wash.conflict ? <><p role="alert">The server plan changed or the local revision is unknown. Automatic sync is paused. Back up this device’s edits before loading the server copy.</p>
          <button onClick={exportLocal}>Download local wash plan</button>
          {backup && <button disabled={!online} onClick={resolveWash}>Load server copy</button>}</> :
        <button disabled={!online||retry==='Sending…'} onClick={retryWash}>Retry wash sync</button>}
        {retry && <p role="status">{retry}</p>}</div>}
      {failed && <p>Audio save or sync failed. Check Audio for details.</p>}
      {audio.pending && <p>Audio changes are waiting to sync. Open Audio when connected.</p>}
      {!audio.pending&&!wash.pending&&!audio.blocked && <p>No queued changes on this device.</p>}
      {(!audio.complete||!audio.last||audio.pending||failed) && <button onClick={()=>{panel.current.open=false;openAudio()}}>Open Audio</button>}
    </div>
  </details>
}
