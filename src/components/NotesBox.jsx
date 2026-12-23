import { useEffect, useRef, useState } from 'react'

// Saves shortly after typing stops, and at once when the box or app is left.
export default function NotesBox({value, onSave, ...props}) {
  const [text, setText] = useState(value)
  const latest = useRef(), saved = useRef(value)
  latest.current = {text, onSave}
  function flush() {
    const {text, onSave} = latest.current
    if (text !== saved.current && onSave(text) !== false) saved.current = text
  }
  // Take a change synced from another device, unless there is unsaved typing here.
  useEffect(() => {
    if (latest.current.text === saved.current) setText(value)
    saved.current = value
  }, [value])
  useEffect(() => {
    const t = setTimeout(flush, 800)
    return () => clearTimeout(t)
  }, [text])
  useEffect(() => {
    document.addEventListener('visibilitychange', flush)
    window.addEventListener('pagehide', flush)
    return () => {
      document.removeEventListener('visibilitychange', flush)
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [])
  return <textarea {...props} value={text} onChange={e => setText(e.target.value)} onBlur={flush}/>
}
