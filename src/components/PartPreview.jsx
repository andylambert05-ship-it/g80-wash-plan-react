import { useEffect, useRef, useState } from 'react'
import { readModel, sizeText } from '../utils/mesh'
import { createViewer, picture, home, views } from '../utils/viewer'

function Thumbnail({part,open}) {
  const [image,show] = useState('')
  useEffect(()=>{
    let live = true
    show('')
    readModel(part.data).then(model=>picture(part.data,model)).then(src=>live&&show(src),()=>live&&show(null))
    return ()=>{live=false}
  },[part.data])
  const title = part.label || part.name.replaceAll('_',' ')
  if (image===null) return <span className="part-missing">{title}<br/>Preview unavailable on this device</span>
  return <button className="part-thumb" onClick={open} aria-label={'View '+title+' in 3D'}>
    <span>{image&&<img src={image} alt="" width="180" height="130"/>}</span>{title}</button>
}

function Viewer({parts,start,title,close}) {
  const dialog = useRef(null), canvas = useRef(null), viewer = useRef(null), pose = useRef({...home}), fingers = useRef(new Map())
  const [index,choose] = useState(start), [info,setInfo] = useState('Loading…')
  const part = parts[index]
  const draw = () => viewer.current?.draw(pose.current)
  const set = next => {pose.current={...pose.current,...next};draw()}
  const zoom = by => set({zoom:Math.min(12,Math.max(.4,pose.current.zoom*by))})

  useEffect(()=>{
    const box = canvas.current
    dialog.current.showModal()
    viewer.current = createViewer(box)
    const fit = () => {
      const ratio = Math.min(devicePixelRatio||1,2)
      box.width = Math.round(box.clientWidth*ratio); box.height = Math.round(box.clientHeight*ratio)
      draw()
    }
    const watch = new ResizeObserver(fit)
    watch.observe(box); fit()
    const wheel = e => {e.preventDefault();zoom(Math.exp(-e.deltaY*.0015))}
    box.addEventListener('wheel',wheel,{passive:false})
    return ()=>{watch.disconnect();box.removeEventListener('wheel',wheel);viewer.current?.release();viewer.current=null}
  },[])
  useEffect(()=>{
    let live = true
    setInfo('Loading…')
    readModel(part.data).then(model=>{
      if (!live) return
      if (!viewer.current) return setInfo('This device cannot show 3D previews.')
      viewer.current.load(model); set(home); setInfo((part.label?'All pieces: ':'')+sizeText(model.size))
    },()=>live&&setInfo('This preview could not be read.'))
    return ()=>{live=false}
  },[part.data])

  const spread = () => {
    const [a,b] = [...fingers.current.values()]
    return {gap:Math.hypot(a.x-b.x,a.y-b.y)||1,x:(a.x+b.x)/2,y:(a.y+b.y)/2}
  }
  const down = e => {e.currentTarget.setPointerCapture(e.pointerId);fingers.current.set(e.pointerId,{x:e.clientX,y:e.clientY})}
  const lift = e => fingers.current.delete(e.pointerId)
  const drag = e => {
    const held = fingers.current, last = held.get(e.pointerId)
    if (!last) return
    const now = {x:e.clientX,y:e.clientY}, ratio = canvas.current.width/canvas.current.clientWidth
    if (held.size>1) {
      const before = spread()
      held.set(e.pointerId,now)
      const after = spread()
      pose.current = {...pose.current,x:pose.current.x+(after.x-before.x)*ratio,y:pose.current.y+(after.y-before.y)*ratio}
      zoom(after.gap/before.gap)
    } else {
      held.set(e.pointerId,now)
      const x = now.x-last.x, y = now.y-last.y
      if (e.shiftKey || e.buttons===2) set({x:pose.current.x+x*ratio,y:pose.current.y+y*ratio})
      else set({spin:pose.current.spin+x*.5,tilt:Math.max(-180,Math.min(0,pose.current.tilt+y*.5))})
    }
  }
  const keys = e => {
    const {spin,tilt} = pose.current
    const act = {ArrowLeft:()=>set({spin:spin-10}),ArrowRight:()=>set({spin:spin+10}),ArrowUp:()=>set({tilt:Math.max(-180,tilt-10)}),
      ArrowDown:()=>set({tilt:Math.min(0,tilt+10)}),'+':()=>zoom(1.25),'=':()=>zoom(1.25),'-':()=>zoom(.8)}[e.key]
    if (act) {e.preventDefault();act()}
  }
  return <dialog className="part-viewer" ref={dialog} onClose={close} aria-label={'3D preview · '+title}>
    <div className="ag-row"><h2>{title}</h2><button onClick={()=>dialog.current.close()}>Close</button></div>
    {parts.length>1&&<select aria-label="Part to view" value={index} onChange={e=>choose(Number(e.target.value))}>
      {parts.map((x,i)=><option key={x.id} value={i}>{x.label||x.name.replaceAll('_',' ')}</option>)}</select>}
    <canvas ref={canvas} tabIndex={0} role="img" aria-label={(part.label||part.name.replaceAll('_',' '))+'. Drag or use the arrow keys to turn it.'}
      onPointerDown={down} onPointerMove={drag} onPointerUp={lift} onPointerCancel={lift} onLostPointerCapture={lift} onContextMenu={e=>e.preventDefault()} onKeyDown={keys}/>
    <p role="status"><strong>{info}</strong></p>
    <div className="ag-row part-views">
      <button onClick={()=>set(home)}>Reset</button>
      {Object.entries(views).map(([name,view])=><button key={name} onClick={()=>set(view)}>{name}</button>)}
      <button aria-label="Zoom out" onClick={()=>zoom(.8)}>−</button><button aria-label="Zoom in" onClick={()=>zoom(1.25)}>+</button>
    </div>
    <p className="ag-fine">Drag to turn, pinch or scroll to zoom. Simplified for viewing, so print from the original file.</p>
  </dialog>
}

export default function PartPreview({parts,title}) {
  const [open,show] = useState(null)
  if (!parts.length) return null
  return <>
    <div className="part-thumbs">{parts.map((part,i)=><Thumbnail key={part.id} part={part} open={()=>show(i)}/>)}</div>
    {open!==null&&<Viewer parts={parts} start={open} title={title} close={()=>show(null)}/>}
  </>
}
