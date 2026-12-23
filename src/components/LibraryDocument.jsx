import { guideCodes, stockIndex } from './stockReferences'
import { useState, createContext, useContext, useEffect, useMemo, useRef } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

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
      for (const row of body.children.filter(n => n.tagName === 'tr')) {
        row.children.filter(n => n.tagName === 'td').forEach((cell, index) => {
          cell.properties['data-label'] = labels[index] || ''
        })
      }
    }
  }
}

// Drawings travel with the document as SVG text and are written ![description](#figure-name).
// They are shown as images, so nothing inside one can run. The colors follow the app theme.
const palette = {
  dark:'--bg:#17181a;--ink:#e9e9e7;--band:#5b5e63;--rule:#4a4d52;--soft:#26282b;--m3:#79a8f0;--m4:#f07a6c;--cab:#c79be0;--gn:#6fcf97;--brass:#d9b84a',
  light:'--bg:#fff;--ink:#1b1c1d;--band:#8e9093;--rule:#d2d3d4;--soft:#f2f2f1;--m3:#1f5fbf;--m4:#c0392b;--cab:#7d3c98;--gn:#1e8449;--brass:#c9a227',
}
export const Figures = createContext({})
export const Theme = createContext('dark')
function Drawing({src, alt}) {
  const figures = useContext(Figures), theme = useContext(Theme)
  const name = src?.startsWith('#figure-') ? src.slice(8) : '', svg = figures && Object.hasOwn(figures,name) && figures[name]
  if (!svg) return <span>{alt}</span>
  const themed = svg.replace('<style>', '<style>svg{'+palette[theme==='light'?'light':'dark']+'}')
  const [, width, height] = /<svg [^>]*?width="(\d+)" height="(\d+)"/.exec(svg) || [] // holds the space while it loads
  return <span className="ag-figure"><img alt={alt} width={width} height={height} src={'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(themed)}/></span>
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
  const jump = i => root.current?.querySelectorAll('h3')[i]?.scrollIntoView({block:'start'})
  useEffect(() => {
    const i = section ? heads.findIndex(h => h.startsWith(section+'.')) : -1
    if (i >= 0) jump(i)
  }, [doc.title, section]) // only when a record asks for a section
  return <Figures.Provider value={doc.figures}><article className="garage-doc" ref={root}>
    {heads.length>4 && <select aria-label="Jump to section" value="" onChange={e=>jump(Number(e.target.value))}>
      <option value="" disabled>Jump to section…</option>{heads.map((h,i)=><option key={i} value={i}>{h}</option>)}</select>}
    {!/^#\s/.test(doc.text.trimStart()) && <h2>{doc.title}</h2>}
    <Markdown remarkPlugins={[remarkGfm]} {...markdownProps} skipHtml>
      {doc.text}
    </Markdown>
  </article></Figures.Provider>
}
