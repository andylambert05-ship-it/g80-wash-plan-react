import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { fmtTime } from '../constants'
import { useFullScreen } from '../hooks/useFullScreen'
import { Stripes } from './InstallMode'
import './focusMode.css'

const store = 'g80.wash.place'
const today = () => new Date().toDateString()
function savedPlace() {
  try { const p = JSON.parse(localStorage.getItem(store)); return p?.day === today() ? p.id : null } catch { return null }
}

function Product({ chem, chemicals }) {
  if (typeof chem === 'string') return <li><strong>{chem}</strong></li>
  const name = chem.chemId && (chemicals?.find(c => c.id === chem.chemId)?.name || chem.chemId)
  return <li><strong>{name || chem.usage}</strong>{name && chem.usage && <span>{chem.usage}</span>}</li>
}

function Dwell({ timer, here, onStop, onExtend }) {
  return <div className={'wm-dwell' + (timer.done ? ' up' : timer.remaining <= 30 ? ' soon' : '')} role="group" aria-label="Dwell timer">
    <strong role="timer">{timer.done ? '+' + fmtTime(timer.over) : fmtTime(timer.remaining)}</strong>
    <span role={timer.done ? 'alert' : undefined}>{timer.done ? "Time is up. Don't let it dry." : here ? 'Dwelling' : timer.label}</span>
    <button onClick={() => onExtend(60)}>+1 min</button>
    <button onClick={onStop}>{timer.done ? 'Clear' : 'Stop'}</button>
    <i aria-hidden="true" style={{ width: (timer.done ? 100 : 100 * timer.remaining / timer.total) + '%' }} />
  </div>
}

// One wash step at a time, for wet gloves. Same layout as Install mode.
export default function FocusMode({ steps, done, mode, onToggle, chemicals, onClose, timer, onStartTimer, onStopTimer, onExtendTimer }) {
  const left = steps.filter(s => !done.has(s.id))
  const [id, setId] = useState(() => {
    const place = savedPlace()
    return left.some(s => s.id === place) ? place : left[0]?.id
  })
  const [finished, finish] = useState(!left.length)
  const root = useRef(null), body = useRef(null)
  useFullScreen(root, onClose)

  const at = Math.max(0, steps.findIndex(s => s.id === id)), step = steps[at]
  useEffect(() => {
    body.current?.scrollTo(0, 0)
    try { if (step) localStorage.setItem(store, JSON.stringify({ day: today(), id: step.id })) } catch {}
  }, [step?.id, finished])
  if (!step) return null

  const ticked = done.has(step.id)
  const phase = steps.filter(s => s.phase === step.phase)
  // What is left once this step is ticked: the next one down, then anything skipped earlier.
  const others = left.filter(s => s.id !== step.id)
  const next = others.find(s => steps.indexOf(s) > at) || others[0]
  const here = timer?.activeId === step.id
  const times = !step.dwellMin ? [] : [...new Set([step.dwellMin, step.dwellMax || step.dwellMin])]
  const size = step.desc.length < 170 ? 'medium' : 'long'

  function forward() {
    if (!ticked) onToggle(step.id)
    next ? setId(next.id) : finish(true)
  }

  return createPortal(<div className="ag install-mode wash-mode" ref={root} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Focus mode">
    <div className="im-head">
      <select aria-label="Choose step" value={step.id} onChange={e => { finish(false); setId(e.target.value) }}>
        {[...new Set(steps.map(s => s.phase))].map(name => <optgroup key={name} label={name || 'Wash'}>
          {steps.map((s, i) => s.phase === name && <option key={s.id} value={s.id}>{(done.has(s.id) ? '✓ ' : '') + (i + 1) + ' of ' + steps.length + ' · ' + s.title}</option>)}
        </optgroup>)}
      </select>
      <button aria-label="Leave focus mode" onClick={onClose}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
    </div>
    {finished && !left.length ? <div className="im-screen im-clear">
      <Stripes /><h2>{mode === 'normal' ? 'Wash finished' : 'Deep clean finished'}</h2>
      <p>All {steps.length} steps are done, and it's in your wash history.</p>
      <div className="im-foot"><button className="im-big" onClick={onClose}>Done</button></div>
    </div> : <>
      <div className="im-body" ref={body}>
        <h2>{step.phase || 'Wash'}{ticked && <small>Already ticked</small>}</h2>
        <div className="im-count"><span>Step {at + 1} of {steps.length}{step.isMaint ? ', deep clean only' : step.optional ? ', optional' : ''}</span>
          <div aria-hidden="true">{phase.map(s => <i key={s.id} className={s.id === step.id ? 'now' : done.has(s.id) ? 'past' : ''} />)}</div></div>
        <p className="im-step short">{step.title}</p>
        {step.chems?.length > 0 && <ul className="wm-products" aria-label="Products">{step.chems.map((c, i) => <Product key={i} chem={c} chemicals={chemicals} />)}</ul>}
        {times.length > 0 && !here && <div className="wm-times">{times.map((sec, i) =>
          <button key={sec} onClick={() => onStartTimer(sec, step.title, step.id)}>Start {fmtTime(sec)}{times.length > 1 && <small>{i ? 'longest dwell' : 'shortest dwell'}</small>}</button>)}</div>}
        {step.dwellMins && !times.length && <p className="ag-note">Dwell time: {step.dwellMins}</p>}
        <p className={'im-step wm-text ' + size}>{step.desc}</p>
        {step.tools?.length > 0 && <div className="wm-tools"><h3>You need</h3><ul>{step.tools.map(t => <li key={t}>{t}</li>)}</ul></div>}
        {ticked ? <button className="wm-quiet" onClick={() => onToggle(step.id)}>This step isn't done yet</button>
          : next && <button className="wm-quiet" onClick={() => setId(next.id)}>Skip to: {next.title}</button>}
      </div>
      {timer && <Dwell timer={timer} here={here} onStop={onStopTimer} onExtend={onExtendTimer} />}
      <div className="im-foot im-nav">
        <button aria-label="Previous step" className="im-back" disabled={!at} onClick={() => setId(steps[at - 1].id)}><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg></button>
        <button className="im-big" onClick={forward}>{!next ? 'Finish the wash' : ticked ? 'Next step' : 'Done, next step'}</button>
      </div>
    </>}
  </div>, document.querySelector('.app'))
}
