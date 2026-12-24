import { useLayoutEffect, useRef, useState } from 'react'
import { layout } from '../utils/systemMap'
import './systemMap.css'

function View({view, pick}) {
  const box = useRef(null), [width,measure] = useState(340)
  useLayoutEffect(() => {
    const read = () => measure(Math.max(260,Math.floor(box.current.clientWidth)))
    read()
    const watch = new ResizeObserver(read)
    watch.observe(box.current)
    return () => watch.disconnect()
  }, [])
  const {boxes, links, height} = layout(view,width)
  return <section className={'sm-view '+(view.tone||'')}>
    <h3>{view.title}</h3>
    <div className="sm-board" ref={box} style={{height}}>
      <svg width={width} height={height} aria-hidden="true">
        {links.map((l,i) => <g key={i} className={'sm-link '+(l.tone||view.tone||'')}>
          <path d={l.d}/><path className="sm-tip" d="M-9 -7L3 0L-9 7Z" transform={tip(l.d)}/></g>)}
      </svg>
      {view.nodes.map(n => { const b = boxes[n.id]
        return <button key={n.id} className={'sm-node '+(n.kind||'')} aria-haspopup="dialog" style={{left:b.x,top:b.y,width:b.w,height:b.h}} onClick={()=>pick(n)}>
          <strong>{n.name}</strong><span>{n.sub}</span></button> })}
      {links.filter(l => l.label).map((l,i) => <b key={i} className={'sm-label '+(l.tone||view.tone||'')} style={{left:l.at[0],top:l.at[1]}}>{l.label}</b>)}
    </div>
    <p className="sr-only">{links.map(l => name(view,l.from)+' connects to '+name(view,l.to)+(l.label ? ', '+l.label : '')).join('. ')}.</p>
  </section>
}
const name = (view,id) => view.nodes.find(n => n.id===id).name
// Point the arrowhead along the last stretch of the path.
function tip(d) {
  let x = 0, y = 0, turn = 0
  for (const [,c,a,b] of d.matchAll(/([MHV])(-?[\d.]+)(?: (-?[\d.]+))?/g)) {
    if (c==='M') { x = +a; y = +b }
    if (c==='H') { turn = +a >= x ? 0 : 180; x = +a }
    if (c==='V') { turn = +a >= y ? 90 : 270; y = +a }
  }
  return `translate(${x} ${y}) rotate(${turn})`
}

export default function SystemMap({map, rows, onOpen}) {
  const [node,pick] = useState(null), dialog = useRef(null)
  const gear = node?.gear && rows.find(r => r.t===node.gear)
  useLayoutEffect(() => { if (node && !dialog.current.open) dialog.current.showModal() }, [node])
  const close = () => dialog.current.close()
  return <div className="sm">
    <p>Tap a box for its wiring.</p>
    <div className="sm-views">{map.views.map(v => <View key={v.title} view={v} pick={pick}/>)}</div>
    <dialog className="sm-sheet" ref={dialog} aria-label={node?.name} onClose={()=>pick(null)} onClick={e=>{if(e.target===dialog.current)close()}}>
      {node && <div>
        <div className="sm-top"><h2>{node.name}</h2><button onClick={close}>Close</button></div>
        {node.note && <p className="ag-note">{node.note}</p>}
        <dl>{node.facts.map(([label,text]) => <div key={label}><dt>{label}</dt><dd>{text}</dd></div>)}
          {gear && <div><dt>Inventory</dt><dd>{gear.t}: {gear.s || 'status unset'}</dd></div>}</dl>
        {node.guide && <button className="ag-primary" onClick={()=>{close();onOpen(node.guide[0],node.guide[1])}}>Open {node.guide[0]}, section {node.guide[1]}</button>}
      </div>}
    </dialog>
  </div>
}
