import { useState, useEffect, useRef, useCallback } from 'react'
import { startDwell, addTime, dwellNow, readDwell } from '../utils/dwell'

const KEY = 'g80.dwell'
const buzz = pattern => { try { navigator.vibrate?.(pattern) } catch {} }
function saved() { try { return readDwell(localStorage.getItem(KEY), Date.now()) } catch { return null } }
function save(timer) {
  try { timer ? localStorage.setItem(KEY, JSON.stringify(timer)) : localStorage.removeItem(KEY) } catch {}
}

export function useTimer() {
  const [base, setBase] = useState(saved)
  const [now, setNow] = useState(Date.now)
  const sound = useRef(null)
  const rung = useRef(!base || base.endsAt <= Date.now() ? base?.endsAt : null)
  // Wake lock is owned by App.jsx via useWakeLock(!!timer) — single source of truth.

  // iPhones only play sound from a context opened by a tap, so open it when a timer starts.
  function unlock() {
    try {
      sound.current ??= new (window.AudioContext || window.webkitAudioContext)()
      sound.current.resume?.()
    } catch {}
  }
  function beep() {
    const ctx = sound.current
    if (!ctx) return
    try {
      for (const delay of [0, 0.5, 1]) {
        const osc = ctx.createOscillator(), gain = ctx.createGain(), at = ctx.currentTime + delay
        osc.connect(gain); gain.connect(ctx.destination)
        osc.frequency.value = 880; osc.type = 'sine'
        gain.gain.setValueAtTime(0.6, at)
        gain.gain.exponentialRampToValueAtTime(0.001, at + 0.4)
        osc.start(at); osc.stop(at + 0.4)
      }
    } catch {}
  }

  useEffect(() => {
    save(base)
    if (!base) return
    const tick = () => {
      const at = Date.now()
      setNow(at)
      if (at >= base.endsAt && rung.current !== base.endsAt) {
        rung.current = base.endsAt
        beep()
        buzz([300, 150, 300, 150, 300])
      }
    }
    tick()
    const interval = setInterval(tick, 250)
    document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(interval); document.removeEventListener('visibilitychange', tick) }
  }, [base])

  const start = useCallback((seconds, label, activeId = null) => {
    unlock(); buzz(40)
    setBase(startDwell(seconds, label, activeId, Date.now()))
  }, [])
  const stop = useCallback(() => setBase(null), [])
  const extend = useCallback(seconds => {
    unlock(); buzz(20)
    setBase(t => t && addTime(t, seconds, Date.now()))
  }, [])

  return { timer: base && dwellNow(base, now), start, stop, extend }
}
