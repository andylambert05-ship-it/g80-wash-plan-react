import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import './drawing.css'

// The same drawing turned a quarter, so a long board fills an upright phone.
export function turned(svg, width, height) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${height}" height="${width}" viewBox="0 0 ${height} ${width}"><g transform="translate(${height} 0) rotate(90)">${svg}</g></svg>`
}
export const drawingUrl = svg => 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)

// Full screen. The picture is resized rather than scaled, so lines and labels stay sharp.
// Shows an SVG drawing, or a photo given as image: { src, width, height }.
export default function DrawingViewer({svg, image, width = image?.width, height = image?.height, title, onClose, children}) {
  const dialog = useRef(null), stage = useRef(null), points = useRef(new Map())
  const [turn,setTurn] = useState(false), [zoom,setZoom] = useState(1), [fit,setFit] = useState(1)
  const w = turn ? height : width, h = turn ? width : height
  const live = useRef({}), focus = useRef(null)
  live.current = {zoom, fit}

  useEffect(() => {
    dialog.current.showModal()
    // A long drawing starts turned when that makes it clearly larger.
    const s = stage.current, plain = Math.min(s.clientWidth/width,s.clientHeight/height), side = Math.min(s.clientWidth/height,s.clientHeight/width)
    if (!image) setTurn(side > plain*1.25)
  }, [])
  useLayoutEffect(() => {
    const read = () => setFit(Math.min((stage.current.clientWidth-16)/w,(stage.current.clientHeight-16)/h))
    read()
    const watch = new ResizeObserver(read)
    watch.observe(stage.current)
    return () => watch.disconnect()
  }, [w,h])
  // Keep the spot under the fingers in place while the size changes.
  useLayoutEffect(() => {
    const f = focus.current, s = stage.current
    if (!f) return
    focus.current = null
    const img = s.querySelector('img')
    s.scrollLeft = img.offsetLeft+f.u*img.offsetWidth-f.x
    s.scrollTop = img.offsetTop+f.v*img.offsetHeight-f.y
  }, [zoom])
  function zoomTo(next,cx,cy) {
    const s = stage.current, r = s.getBoundingClientRect(), img = s.querySelector('img'), i = img.getBoundingClientRect()
    const x = cx===undefined ? r.width/2 : cx-r.left, y = cy===undefined ? r.height/2 : cy-r.top
    const value = Math.min(12,Math.max(1,next))
    if (value===live.current.zoom) return
    focus.current = {x, y, u:(x+r.left-i.left)/i.width, v:(y+r.top-i.top)/i.height}
    live.current.zoom = value
    setZoom(value)
  }
  const gap = () => { const [a,b] = [...points.current.values()]; return {d:Math.hypot(a.x-b.x,a.y-b.y),x:(a.x+b.x)/2,y:(a.y+b.y)/2} }
  function move(e) {
    const old = points.current.get(e.pointerId)
    if (!old) return
    const s = stage.current
    if (points.current.size===2) {
      const before = gap()
      points.current.set(e.pointerId,{x:e.clientX,y:e.clientY})
      const after = gap()
      s.scrollLeft -= after.x-before.x; s.scrollTop -= after.y-before.y
      if (before.d>0) zoomTo(live.current.zoom*after.d/before.d,after.x,after.y)
      return
    }
    s.scrollLeft -= e.clientX-old.x; s.scrollTop -= e.clientY-old.y
    points.current.set(e.pointerId,{x:e.clientX,y:e.clientY})
  }
  useEffect(() => {
    const s = stage.current, wheel = e => { e.preventDefault(); zoomTo(live.current.zoom*Math.exp(-e.deltaY*.0018),e.clientX,e.clientY) }
    s.addEventListener('wheel',wheel,{passive:false})
    return () => s.removeEventListener('wheel',wheel)
  }, [])
  function keys(e) {
    if (e.target.closest('textarea,input')) return
    const act = {'+':()=>zoomTo(zoom*1.4),'=':()=>zoomTo(zoom*1.4),'-':()=>zoomTo(zoom/1.4),'0':()=>setZoom(1),
      ArrowLeft:()=>{stage.current.scrollLeft-=60},ArrowRight:()=>{stage.current.scrollLeft+=60},ArrowUp:()=>{stage.current.scrollTop-=60},ArrowDown:()=>{stage.current.scrollTop+=60}}[e.key]
    if (act) { e.preventDefault(); act() }
  }
  const up = e => points.current.delete(e.pointerId)
  const size = fit*zoom
  return createPortal(<dialog className="drawing-viewer" ref={dialog} aria-label={title} onClose={onClose} onKeyDown={keys} onClick={e=>e.stopPropagation()}>
    <div className="dv-head"><p>{title}</p><button onClick={()=>dialog.current.close()}>Close</button></div>
    <div className="dv-stage" ref={stage} tabIndex={0} aria-label="Drawing. Drag to move, pinch to zoom."
      onPointerDown={e=>{e.currentTarget.setPointerCapture?.(e.pointerId);if(points.current.size<2)points.current.set(e.pointerId,{x:e.clientX,y:e.clientY})}}
      onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up}
      onDoubleClick={e=>zoom>1 ? setZoom(1) : zoomTo(3,e.clientX,e.clientY)}>
      <img alt={title} draggable={false} src={image ? image.src || undefined : drawingUrl(turn ? turned(svg,width,height) : svg)} style={{width:Math.round(w*size),height:Math.round(h*size)}}/>
    </div>
    {children}
    <div className="dv-foot">
      <button aria-label="Zoom out" disabled={zoom<=1} onClick={()=>zoomTo(zoom/1.6)}>−</button>
      <button disabled={zoom<=1} onClick={()=>setZoom(1)}>Fit</button>
      {!image && <button onClick={()=>{setZoom(1);setTurn(!turn)}}>Turn</button>}
      <button aria-label="Zoom in" disabled={zoom>=12} onClick={()=>zoomTo(zoom*1.6)}>+</button>
    </div>
  </dialog>, document.body)
}
