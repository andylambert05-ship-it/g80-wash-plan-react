import { useState } from 'react'

const shapes = {
  frontWells:<><rect x="17" y="62" width="22" height="54" rx="7"/><rect x="181" y="62" width="22" height="54" rx="7"/></>,
  rearWells:<><rect x="15" y="318" width="24" height="56" rx="7"/><rect x="181" y="318" width="24" height="56" rx="7"/></>,
  leftDoor:<path d="M36 150h13v104H36z"/>,
  rightDoor:<path d="M171 150h13v104h-13z"/>,
  leftFront:<rect x="56" y="180" width="51" height="66" rx="8"/>,
  rightFront:<rect x="113" y="180" width="51" height="66" rx="8"/>,
  rear:<rect x="56" y="252" width="108" height="64" rx="8"/>,
  trunk:<rect x="48" y="358" width="124" height="60" rx="10"/>,
}
// Tap areas are larger than the drawing: x, y, width, height on the 220 x 440 car.
const taps = [
  ['frontWells',0,56,50,68],['frontWells',170,56,50,68],
  ['leftDoor',4,142,50,118],['rightDoor',166,142,50,118],
  ['leftFront',56,176,52,72],['rightFront',112,176,52,72],
  ['rear',56,250,108,68],
  ['rearWells',0,310,46,70],['rearWells',174,310,46,70],
  ['trunk',46,354,128,68],
]
const stateText = {todo:'not started',started:'in progress',done:'finished'}

export default function CarMap({map,openSession}) {
  const [picked,pick] = useState(null)
  const area = map.areas[picked || map.next?.area || 'trunk']
  const named = new Set()
  const shape = id => <g key={id} className={'cm-area '+map.areas[id].state+(area.id===id?' picked':'')}>{shapes[id]}</g>
  return <section className="cm" aria-label="Install progress by area">
    <div className="cm-car">
      <svg viewBox="0 0 220 440" aria-hidden="true">
        {shape('frontWells')}{shape('rearWells')}
        <path className="cm-body" d="M110 6C148 6 172 13 182 33C189 48 192 66 191 88C190 112 187 126 187 146V282C187 300 193 318 194 344C195 374 192 402 183 416C172 430 142 435 110 435C78 435 48 430 37 416C28 402 25 374 26 344C27 318 33 300 33 282V146C33 126 30 112 29 88C28 66 31 48 38 33C48 13 72 6 110 6Z"/>
        <path className="cm-body" d="M20 152l13-6v14l-10 2zM200 152l-13-6v14l10 2z"/>
        <path className="cm-crease" d="M94 10c-3 12-3 20 0 26M126 10c3 12 3 20 0 26M60 28C54 60 54 96 60 128M160 28c6 32 6 68 0 100"/>
        <path className="cm-lamp" d="M44 24l22-9M176 24l-22-9"/>
        <path className="cm-glass" d="M52 146C80 132 140 132 168 146L156 174C130 166 90 166 64 174ZM66 322C92 328 128 328 154 322L164 346C132 354 88 354 56 346Z"/>
        {['leftDoor','rightDoor','leftFront','rightFront','rear','trunk'].map(shape)}
        <g className="cm-detail">{/* steering wheel, then an underseat woofer in each front seat */}<path d="M73 191a8 8 0 1 1 16 0a8 8 0 1 1 -16 0M73 191h16M81 191v8"/><circle cx="81.5" cy="222" r="10"/><circle cx="81.5" cy="222" r="4"/><circle cx="138.5" cy="222" r="10"/><circle cx="138.5" cy="222" r="4"/><rect x="66" y="207" width="31" height="30" rx="7"/><rect x="123" y="207" width="31" height="30" rx="7"/><rect x="65" y="280" width="90" height="28" rx="7"/><path d="M95 280v28M125 280v28"/><rect x="58" y="366" width="60" height="26" rx="2"/><circle cx="146" cy="390" r="18"/><circle cx="146" cy="390" r="7"/></g>
      </svg>
      {taps.map(([id,x,y,w,h]) => {
        // Both wheels open the same sessions, so only the first is announced.
        const repeat = named.has(id)
        named.add(id)
        return <button key={id+x} style={{left:x/2.2+'%',top:y/4.4+'%',width:w/2.2+'%',height:h/4.4+'%'}}
          aria-label={map.areas[id].name+', '+stateText[map.areas[id].state]} aria-pressed={area.id===id}
          aria-hidden={repeat||undefined} tabIndex={repeat?-1:undefined} onClick={()=>pick(id)}/>
      })}
    </div>
    <div className="cm-side">
      <p className="cm-count"><strong>{map.finished}</strong>of {map.list.length} sessions finished</p>
      <div className="cm-picked" aria-live="polite">
        <h2>{area.name}</h2>
        {area.sessions.map(x => <button key={x.title} onClick={()=>openSession(x.title)}>
          <span>{x.short}<small>{x.finished ? 'Finished' : x.done ? x.done+' of '+x.total+' jobs done' : x.total+(x.total===1?' job':' jobs')}</small></span>
          <i className={'ti ti-'+(x.finished?'check':'chevron-right')} aria-hidden="true"/>
        </button>)}
      </div>
      {area.id!=='bench' && <button className="cm-off" onClick={()=>pick('bench')}>Prep, bench and tuning</button>}
    </div>
  </section>
}
