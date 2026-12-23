import { createContext, useContext, useLayoutEffect, useState } from 'react'

// View preferences belong to this open Garage window. Never persist forms or records here.
export const Visit = createContext(null)

export function useVisitState(key, initial, reset = false) {
  const page = useContext(Visit)
  const [value, setValue] = useState(() => !reset && page?.has(key) ? page.get(key) : initial)
  useLayoutEffect(() => { page?.set(key, value) }, [page, key, value])
  return [value, setValue]
}

export function Feedback({ children, error = false, onDismiss }) {
  if (!children) return null
  return <div className="garage-feedback" role={error ? 'alert' : 'status'}>
    <span>{children}</span>
    {onDismiss && <button aria-label="Dismiss message" onClick={onDismiss}>×</button>}
  </div>
}

export function Empty({ children }) {
  return <p className="garage-empty">{children}</p>
}
