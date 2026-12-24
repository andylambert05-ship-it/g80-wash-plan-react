import { useEffect, useRef } from 'react'

// Shared by Install mode and Focus mode. Everything behind stays out of reach,
// apart from anything `keep` says should stay available.
export function useFullScreen(root, onExit, keep = () => false) {
  const exit = useRef(onExit)
  exit.current = onExit
  useEffect(() => {
    const from = document.activeElement
    const behind = [...document.querySelector('.app').children].filter(x => x !== root.current && !keep(x) && !x.inert)
    behind.forEach(x => { x.inert = true })
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const key = e => { if (e.key === 'Escape' && !document.querySelector('dialog[open]') && !document.querySelector('.ag-win:not([hidden])')) exit.current() }
    window.addEventListener('keydown', key)
    root.current.focus({ preventScroll: true })
    return () => {
      behind.forEach(x => { x.inert = false })
      document.body.style.overflow = overflow
      window.removeEventListener('keydown', key)
      if (from?.isConnected) from.focus?.({ preventScroll: true })
    }
  }, [])
}
