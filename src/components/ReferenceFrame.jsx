import { useMemo, useRef, useEffect } from 'react'
import styles from './reference.css?inline'

// Imported HTML is inert. Only the parent can operate the viewer and print.
function viewerSource(text) {
  const template = document.createElement('template')
  template.innerHTML = text
  const root = template.content
  root.querySelectorAll('meta,link,script,base,iframe,frame,object,embed,form,button').forEach(e => e.remove())
  root.querySelectorAll('*').forEach(el => {
    for (const attr of [...el.attributes]) {
      if (/^on/i.test(attr.name) || (/href$/i.test(attr.name) && !/^#step-\d+$/.test(attr.value)))
        el.removeAttribute(attr.name)
    }
  })
  return `<!doctype html><html lang="en"><head>
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    </head><body>${template.innerHTML}<style>${styles}</style></body></html>`
}

export default function ReferenceFrame({doc, theme}) {
  const frame = useRef(null)
  const source = useMemo(() => viewerSource(doc.text), [doc.text])
  function applyTheme() {
    const root = frame.current?.contentDocument?.documentElement
    if (root) root.dataset.theme = theme
  }
  useEffect(applyTheme, [theme])
  function prepare() {
    applyTheme()
    const page = frame.current.contentDocument
    page.querySelectorAll('a[href^="#step-"]').forEach(link => {
      link.onclick = event => {
        event.preventDefault()
        page.getElementById(link.hash.slice(1))?.scrollIntoView({block:'start'})
      }
    })
    const notes = page.querySelector('textarea')
    const output = page.getElementById('printnotes')
    if (notes && output) notes.oninput = () => { output.textContent = notes.value }
  }
  return <>
    <div className="ag-row">
      <button onClick={() => frame.current.contentWindow.print()}>Print or save PDF</button>
      {doc.title === 'Board inspection' && <span className="scope-note">Print before leaving to keep measurements and checks.</span>}
    </div>
    <iframe ref={frame} title={doc.title} sandbox="allow-same-origin allow-modals"
      onLoad={prepare} srcDoc={source} />
  </>
}
