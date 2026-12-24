import { useVisitState } from './Visit'
import ProgressCount from './ProgressCount'
import { useEffect, useRef, useState } from 'react'
import { logFinishedWash } from './TabHistory'
import StepCard, { PhaseHeader, ExpandToggle } from './StepCard'
import ResetButton from './ResetButton'
import FocusMode from './FocusMode'
import { getVisibleSteps } from '../constants'
import { useWakeLock } from '../hooks/useWakeLock'

export default function TabSteps({ data, mode, done, timer, onToggle, onReset, onStartTimer, onStopTimer, onExtendTimer }) {
  const [expandAll, setExpandAll] = useVisitState('expandAll',false)
  const [focusOpen, setFocusOpen] = useState(false)
  const steps = getVisibleSteps(data, mode)

  // Keep the screen awake for the whole wash while focus mode is up,
  // not just while a dwell timer runs.
  useWakeLock(focusOpen)
  const n = steps.filter(s => done.has(s.id)).length
  const t = steps.length
  const pct = t > 0 ? Math.round((n / t) * 100) : 0
  const allDone = t > 0 && n === t

  // Log the wash the moment its last step is ticked.
  const before = useRef({ mode, allDone })
  useEffect(() => {
    if (allDone && !before.current.allDone && before.current.mode === mode) logFinishedWash(mode, t)
    before.current = { mode, allDone }
  }, [allDone, mode])

  let lastPhase = ''

  return (
    <div className="panel">
      {allDone && (
        <div className="wash-complete">
          <i className="ti ti-circle-check" aria-hidden="true" />
          <div>
            <div className="wc-title">Wash Complete</div>
            <div className="wc-sub">All {t} steps done — she's ready.</div>
          </div>
        </div>
      )}
      <section className="session">
      <div className="prog-wrap">
        <div className="prog-meta">
          <span className="prog-lbl">Wash progress</span>
          <ProgressCount done={n} total={t} />
        </div>
        <div className="prog-track">
          <div className="prog-bar" style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="actions">
        <button className="focus-btn" onClick={() => setFocusOpen(true)}>
          <i className="ti ti-focus-2" aria-hidden="true" />
          Focus mode
        </button>
        <ResetButton onReset={onReset} label="Reset all" />
        <ExpandToggle expanded={expandAll} onToggle={() => setExpandAll(x => !x)} />
      </div>

      </section>
      <div className="steps-list">
        {steps.map((step, idx) => {
          const phase = step.phase || ''
          const showPhase = phase && phase !== lastPhase
          if (showPhase) lastPhase = phase
          return (
            <div key={step.id}>
              {showPhase && <PhaseHeader phase={phase} />}
              <StepCard
                step={step}
                index={idx}
                isDone={done.has(step.id)}
                isActive={timer?.activeId === step.id}
                onToggle={onToggle}
                onStartTimer={onStartTimer}
                chemicals={data.chemicals}
                forceExpand={expandAll}
              />
            </div>
          )
        })}
      </div>

      {focusOpen && (
        <FocusMode
          steps={steps}
          done={done}
          onToggle={onToggle}
          mode={mode}
          timer={timer}
          onStartTimer={onStartTimer}
          onStopTimer={onStopTimer}
          onExtendTimer={onExtendTimer}
          chemicals={data.chemicals}
          onClose={() => setFocusOpen(false)}
        />
      )}
    </div>
  )
}
