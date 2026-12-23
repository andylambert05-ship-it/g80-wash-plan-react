import { useEffect, useMemo, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Figures, markdownProps } from './LibraryDocument'
import { isDone } from '../utils/audio'

// Use the same selected steps as the checklist. A whole source guide may cover several days.
function references(parts) {
  const drawings = new Map(), supplies = []
  parts.forEach((part, index) => {
    const { source, intro, tables, lead, steps, extra } = part
    if (intro) supplies.push({index, intro, source})
    const text = [intro, tables, lead, ...steps.map(step => step.text), extra].join('\n')
    for (const [markup, caption, id] of text.matchAll(/!\[([^\]]*)\]\(#figure-([^)]+)\)/g)) {
      const key = JSON.stringify([source?.title, id])
      if (!drawings.has(key)) drawings.set(key, {markup, caption, id, source, groups:new Set()})
      drawings.get(key).groups.add(index)
    }
  })
  return { drawings:[...drawings.values()], supplies }
}

// Avoid treating measurements, connector pins and mounting locations as stock codes.
function matches(rows, intro) {
  const text = intro.replace(/!\[[^\]]*\]\([^)]+\)/g, '')
  const codes = new Set([...text.matchAll(/\(([^()]*)\)/g)].flatMap(m =>
    m[1].split(/[,;/]/).map(x => x.trim()).filter(x => /^T\d+[A-Z]?$/.test(x))))
  const names = new Set(text.split(/[|,;\n]/).map(x => x.trim().toLowerCase()))
  return rows.filter(r => {
    const code = /^(T\d+[A-Z]?) · /.exec(r.t)?.[1]
    return (r.k === 'Tools' && codes.has(code)) || names.has(r.t.toLowerCase())
  })
}

function Records({rows}) {
  return rows.map(row => <details key={row.id} className="workspace-record">
    <summary>{row.t} <span>{row.s || 'Status unset'}</span></summary>
    <small>{row.k}{row.q && ' · Quantity '+row.q}</small>
    {row.n && <p>{row.n}</p>}
  </details>)
}

function Reference({source, children}) {
  return <Figures.Provider value={source?.figures}><div className="garage-doc">
    <Markdown remarkPlugins={[remarkGfm]} {...markdownProps} skipHtml>{children}</Markdown>
  </div></Figures.Provider>
}

function Diagram({drawing, jump}) {
  const [zoom,setZoom] = useState(false)
  const {source, id, caption, markup, groups} = drawing
  const available = source?.figures && Object.hasOwn(source.figures,id)
  return <section className={zoom ? 'workspace-zoom' : ''}>
    <h4>{caption || id}</h4>
    {available ? <>
      <button aria-pressed={zoom} onClick={()=>setZoom(!zoom)}>{zoom ? 'Fit to width' : 'Enlarge drawing'}</button>
      <Reference source={source}>{markup}</Reference>
    </> : <p>Drawing unavailable in this guide.</p>}
    {[...groups].map(i => <button className="workspace-link" key={i} onClick={()=>jump(i)}>Go to group {i+1} →</button>)}
  </section>
}

export default function SessionWorkspace({current, record, rows, onJump}) {
  const dialog = useRef(null)
  const [page,setPage] = useState(null)
  const [query,setQuery] = useState('')
  const {drawings,supplies} = useMemo(()=>references(current.parts),[current.parts])
  const stock = useMemo(()=>rows.filter(r=>['Parts','Tools','Audio gear'].includes(r.k)),[rows])
  const search = query.trim().toLowerCase()
  const results = search ? stock.filter(r=>r.t.toLowerCase().includes(search)) : []
  useEffect(()=>{
    if (!page) return
    if (!dialog.current.open) dialog.current.showModal()
    dialog.current.scrollTop = 0
  },[page])
  function jump(index) {
    dialog.current.close()
    requestAnimationFrame(()=>onJump(index))
  }
  return <>
    <button className="workspace-trigger" aria-haspopup="dialog" onClick={()=>setPage('Steps')}>Workspace</button>
    <dialog className="session-workspace" ref={dialog} aria-label="Installation workspace" onClose={()=>{setPage(null);setQuery('')}}>
      {page && <>
        <div className="workspace-head">
          <div><strong>{current.title}</strong><button onClick={()=>dialog.current.close()}>Close</button></div>
          <div role="group" aria-label="Session resources">
            {['Steps','Supplies','Diagrams','Inventory'].map(name=>
              <button key={name} aria-pressed={page===name} onClick={()=>setPage(name)}>{name}</button>)}
          </div>
        </div>
        <div className="workspace-body" key={page}>
          {page==='Steps' && <>
            <h3>Session steps</h3>
            {current.parts.map((part,i)=><button key={i} className="workspace-step" onClick={()=>jump(i)}>
              <strong>{i+1}</strong><span>{part.title || part.note || 'Reference'}
              <small>{part.item ? (isDone(record,part.item) ? 'Complete' : 'Unchecked')+' · '+part.steps.length+(part.steps.length===1?' step':' steps') : 'Reference'}</small></span>›
            </button>)}
            <button className="workspace-link" onClick={()=>jump(-1)}>Session notes →</button>
          </>}
          {page==='Supplies' && <>
            <h3>Tools and parts</h3>
            <p>{supplies.length ? 'From the guide, in session order. Expand linked inventory records for details. Use Inventory for other items.' : 'No separate supply list for this session. Check the instructions and inventory.'}</p>
            {supplies.map(({index,intro,source})=>{
              const linked = matches(stock,intro)
              return <section key={index}>
                <h4>{index+1} · {current.parts[index].title}</h4>
                <Reference source={source}>{intro}</Reference>
                {linked.length>0 && <><strong>Linked inventory</strong><Records rows={linked}/></>}
                <button className="workspace-link" onClick={()=>jump(index)}>Go to group {index+1} →</button>
              </section>
            })}
          </>}
          {page==='Diagrams' && <>
            <h3>Session diagrams · {drawings.length}</h3>
            {!drawings.length && <p>No drawings are embedded in these steps. Check the linked source guides for other references.</p>}
            {drawings.map((drawing,i)=><Diagram key={i} drawing={drawing} jump={jump}/>)}
          </>}
          {page==='Inventory' && <>
            <h3>Audio inventory</h3>
            <p>Look up any tool, part or audio component without leaving this session.</p>
            <input type="search" aria-label="Search audio inventory" placeholder="Name or code" value={query} onChange={e=>setQuery(e.target.value)}/>
            {search && <p role="status">{results.length ? results.length+(results.length===1?' record':' records') : 'No matches. Try another name or code.'}</p>}
            <Records rows={results}/>
          </>}
        </div>
      </>}
    </dialog>
  </>
}
