import { useEffect, useRef, useState } from 'react'
import { unplugged } from '../utils/airbags'

export function AirbagBar({data,onOpen}) {
  const list = data ? unplugged(data) : []
  if (!list.length) return null
  return <button className="airbag-bar" onClick={onOpen}>
    <strong>{list.length===1 ? '1 airbag connector unplugged' : list.length+' airbag connectors unplugged'}</strong>
    <span>{list.map(x=>x.name).join(' and ')}. Battery and ignition stay off.</span>
  </button>
}

// Every connector is checked by hand before the battery goes back on.
export function ConnectorChecks({data,onConfirm,onCancel}) {
  const list = unplugged(data)
  const [checked,check] = useState({})
  const heading = useRef(null)
  useEffect(()=>{heading.current?.focus({preventScroll:true})},[])
  const rows = [...list.map(x=>({key:x.name,name:x.name,note:'Under the seat. Unplugged in '+x.where+'.'})),
    {key:'',name:list.length ? 'Nothing else is unplugged' : 'No airbag connector is unplugged',note:'Both front seats, and any yellow connector you touched.'}]
  const left = rows.filter(x=>!checked[x.key]).length
  return <div className="im-screen im-stop">
    <h2 tabIndex={-1} ref={heading}>Leave the battery off</h2>
    <p>{list.length ? 'Go to the car and check each one by hand. Push it home, close the lock, then tug it.' : 'Look at both front seats before you reconnect it.'}</p>
    <div className="im-checks">{rows.map(x=><label key={x.key} className={checked[x.key]?'on':''}>
      <input type="checkbox" checked={!!checked[x.key]} onChange={e=>check(old=>({...old,[x.key]:e.target.checked}))}/>
      <span><strong>{x.name}</strong>{x.note}</span></label>)}</div>
    <div className="im-foot">
      <button className="im-quiet" onClick={onCancel}>Not ready, keep it off</button>
      {left ? <p className="im-locked" role="status">{left} left to check</p>
        : <button className="im-big" onClick={()=>onConfirm(list.map(x=>x.name))}>All connected. Continue</button>}
    </div>
  </div>
}

export function BatteryCheck({data,onConfirm,onClose}) {
  const dialog = useRef(null), [clear,setClear] = useState(false)
  useEffect(()=>{dialog.current.showModal()},[])
  return <dialog className="battery-check install-mode" ref={dialog} aria-label="Battery check" onClose={onClose}>
    {clear ? <div className="im-screen im-clear"><h2>The battery can go back on</h2>
      <p>With the battery on, switch the ignition on once and watch for the airbag light. If it stays lit, stop and read the fault before you drive.</p>
      <div className="im-foot"><button className="im-big" onClick={()=>dialog.current.close()}>Done</button></div></div>
      : <ConnectorChecks data={data} onCancel={()=>dialog.current.close()} onConfirm={names=>{if(onConfirm(names)) setClear(true)}}/>}
  </dialog>
}
