import { useEffect, useMemo, useRef } from 'react'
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

const elements = {
  h1: ({children}) => <h2>{children}</h2>,
  h2: ({children}) => <h3>{children}</h3>,
  h3: ({children}) => <h4>{children}</h4>,
  img: ({alt}) => <span>{alt}</span>,
}

export const markdownProps = {rehypePlugins:[mobileLabels], components:elements}

export default function LibraryDocument({doc, section}) {
  const root = useRef(null)
  // Same rule as the renderer: "## " at the start of a line, outside code fences.
  const heads = useMemo(() => doc.text.replace(/^```[\s\S]*?^```/gm,'').match(/^## .+$/gm)?.map(x=>x.slice(3).trim()) || [], [doc.text])
  const jump = i => root.current?.querySelectorAll('h3')[i]?.scrollIntoView({block:'start'})
  useEffect(() => {
    const i = section ? heads.findIndex(h => h.startsWith(section+'.')) : -1
    if (i >= 0) jump(i)
  }, [doc.title, section]) // only when a record asks for a section
  return <article className="garage-doc" ref={root}>
    {heads.length>4 && <select aria-label="Jump to section" value="" onChange={e=>jump(Number(e.target.value))}>
      <option value="" disabled>Jump to section…</option>{heads.map((h,i)=><option key={i} value={i}>{h}</option>)}</select>}
    {!/^#\s/.test(doc.text.trimStart()) && <h2>{doc.title}</h2>}
    <Markdown remarkPlugins={[remarkGfm]} rehypePlugins={[mobileLabels]} components={elements} skipHtml>
      {doc.text}
    </Markdown>
  </article>
}
