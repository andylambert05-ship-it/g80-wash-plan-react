import { guideCodes, stockIndex } from './stockReferences'
import { useState, createContext, useContext, useEffect, useMemo, useRef } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import DrawingViewer, { drawingUrl } from './DrawingViewer'

function textOf(node) {
  return node.type === 'text' ? node.value : (node.children || []).map(textOf).join('')
}

// Keep native table semantics and repeat each heading beside its value on small screens.
function mobileLabels() {
  return tree => {
    for (const table of tree.children.filter(n => n.tagName === 'table')) {
      const head = table.children.find(n => n.tagName === 'thead')
      const body = table.children.find(n => n.tagName === 'tbody')
      if (!head || !body) continue
      const labels = head.children.find(n => n.tagName === 'tr')?.children
        .filter(n => n.tagName === 'th').map(textOf) || []
      // On a phone each row becomes a card. Short columns sit side by side in it.
      const rows = body.children.filter(n => n.tagName === 'tr').map(r => r.children.filter(n => n.tagName === 'td'))
      const short = labels.map((_, i) => Math.max(...rows.map(cells => cells[i] ? textOf(cells[i]).length : 0)) <= 12)
      table.properties.className = [labels.length === 2 ? 'pairs' : 'cards', short[0] && !short[1] ? 'coded' : '']
      for (const row of body.children.filter(n => n.tagName === 'tr')) {
        row.children.filter(n => n.tagName === 'td').forEach((cell, index) => {
          cell.properties['data-label'] = labels[index] || ''
          cell.properties.className = [textOf(cell).length <= 14 ? 'short' : 'long', textOf(cell).trim() ? '' : 'blank']
        })
      }
    }
  }
}

// Drawings travel with the document as SVG text and are written ![description](#figure-name).
// They are shown as images, so nothing inside one can run. The colors follow the app theme.
const palette = {
  dark:'--bg:#0a1510;--ink:#e6efe9;--band:#5a6e63;--rule:#476053;--soft:#13241b;--m3:#79a8f0;--m4:#f07a6c;--cab:#c79be0;--gn:#6fcf97;--brass:#d9b84a',
  light:'--bg:#fff;--ink:#1b1c1d;--band:#8e9093;--rule:#d2d3d4;--soft:#f2f2f1;--m3:#1f5fbf;--m4:#c0392b;--cab:#7d3c98;--gn:#1e8449;--brass:#c9a227',
}
export const Figures = createContext({})
export const Theme = createContext('dark')
function Drawing({src, alt}) {
  const figures = useContext(Figures), theme = useContext(Theme), [open,show] = useState(false)
  const name = src?.startsWith('#figure-') ? src.slice(8) : '', svg = figures && Object.hasOwn(figures,name) && figures[name]
  if (!svg) return <span>{alt}</span>
  const themed = svg.replace('<style>', '<style>svg{'+palette[theme==='light'?'light':'dark']+'}')
  const [, width, height] = /<svg [^>]*?width="(\d+)" height="(\d+)"/.exec(svg) || [] // holds the space while it loads
  return <><button type="button" className="ag-figure" aria-haspopup="dialog" onClick={()=>show(true)}>
    <img alt="" width={width} height={height} src={drawingUrl(themed)}/><span>{alt || 'Drawing'}. Tap to enlarge.</span></button>
    {open && width && <DrawingViewer svg={themed} width={Number(width)} height={Number(height)} title={alt || 'Drawing'} onClose={()=>show(false)}/>}</>
}

const Stock = createContext(null)

// Tag explicit inventory references in Markdown while leaving code, links,
// headings, drawings and the original guide text untouched.
function references() {
  return tree => {
    function visit(node,kind='') {
      if (!node.children || /^(a|code|pre|button|h[1-6]|th)$/.test(node.tagName)) return
      if (node.tagName==='tr') kind=textOf(node.children.find(x=>x.tagName==='td') || {}).trim()
      if (node.tagName==='td' && /^code$/i.test(node.properties['data-label'])) kind='Code'
      node.children=node.children.flatMap(child=>{
        if (child.type!=='text') {visit(child,kind);return [child]}
        const tokens=guideCodes(child.value,kind)
        if (!tokens.length) return [child]
        const output=[]
        let pos=0
        for (const {start,end,code} of tokens) {
          output.push({type:'text',value:child.value.slice(pos,start)},
            {type:'element',tagName:'stock-ref',properties:{},children:[{type:'text',value:code}]})
          pos=end
        }
        return [...output,{type:'text',value:child.value.slice(pos)}]
      })
    }
    visit(tree)
  }
}

function StockLink({children}) {
  const stock=useContext(Stock)
  const row=stock?.index.get(children)
  if (!row) return children
  return <button type="button" className="stock-ref" aria-haspopup="dialog"
    aria-label={'Inventory · '+row.t} onClick={()=>stock.choose(children)}>{children}</button>
}

export function GuideInventory({rows,children}) {
  const [code,choose]=useState(null)
  const dialog=useRef(null)
  const stock=useMemo(()=>({index:stockIndex(rows),choose}),[rows])
  const item=stock.index.get(code)
  useEffect(()=>{
    if (item && !dialog.current.open) dialog.current.showModal()
    if (!item && dialog.current.open) dialog.current.close()
  },[item])
  return <Stock.Provider value={stock}>
    {children}
    <dialog className="stock-preview" ref={dialog} aria-label="Inventory details" onClose={()=>choose(null)}>
      {item && <>
        <div><strong>{item.k}</strong><button onClick={()=>dialog.current.close()}>Close</button></div>
        <h3>{item.t}</h3>
        <p><strong>{item.s || 'Status unset'}</strong>{item.q && ' · Quantity '+item.q}</p>
        {item.n && <p>{item.n}</p>}
      </>}
    </dialog>
  </Stock.Provider>
}

const elements = {
  h1: ({children}) => <h2>{children}</h2>,
  h2: ({children}) => <h3>{children}</h3>,
  h3: ({children}) => <h4>{children}</h4>,
  img: Drawing,
  'stock-ref':StockLink,
}

export const markdownProps = {rehypePlugins:[mobileLabels,references], components:elements}

export default function LibraryDocument({doc, section}) {
  const root = useRef(null)
  // Same rule as the renderer: "## " at the start of a line, outside code fences.
  const heads = useMemo(() => doc.text.replace(/^```[\s\S]*?^```/gm,'').match(/^## .+$/gm)?.map(x=>x.slice(3).trim()) || [], [doc.text])
  const [at,setAt] = useState(-1)
  const titles = () => [...root.current?.querySelectorAll('.garage-doc > h3') || []]
  const jump = i => titles()[i]?.scrollIntoView({block:'start'})
  // The bar names the section being read.
  useEffect(() => {
    if (heads.length < 5) return
    let frame = 0
    const read = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => setAt(titles().findLastIndex(h => h.getBoundingClientRect().top < 170))) }
    read()
    document.addEventListener('scroll',read,{capture:true,passive:true})
    return () => { cancelAnimationFrame(frame); document.removeEventListener('scroll',read,{capture:true}) }
  }, [doc.title, heads.length])
  useEffect(() => {
    const i = section ? heads.findIndex(h => h.startsWith(section+'.')) : -1
    if (i >= 0) jump(i)
  }, [doc.title, section]) // only when a record asks for a section
  return <Figures.Provider value={doc.figures}><div className="guide" ref={root}>
    {heads.length>4 && <div className="ag-steps"><div className="ag-row">
      <button aria-label="Previous section" disabled={at<1} onClick={()=>jump(at-1)}>‹</button>
      <select aria-label="Jump to section" value={at<0 ? '' : at} onChange={e=>jump(Number(e.target.value))}>
        <option value="" disabled>Jump to section…</option>{heads.map((h,i)=><option key={i} value={i}>{h}</option>)}</select>
      <button aria-label="Next section" disabled={at>=heads.length-1} onClick={()=>jump(at+1)}>›</button></div></div>}
    <article className="garage-doc">
    {!/^#\s/.test(doc.text.trimStart()) && <h2>{doc.title}</h2>}
    <Markdown remarkPlugins={[remarkGfm]} {...markdownProps} skipHtml>
      {doc.text}
    </Markdown>
  </article></div></Figures.Provider>
}
