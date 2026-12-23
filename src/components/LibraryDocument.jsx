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

export default function LibraryDocument({doc}) {
  return <article className="garage-doc">
    {!/^#\s/.test(doc.text.trimStart()) && <h2>{doc.title}</h2>}
    <Markdown remarkPlugins={[remarkGfm]} rehypePlugins={[mobileLabels]} components={elements} skipHtml>
      {doc.text}
    </Markdown>
  </article>
}
