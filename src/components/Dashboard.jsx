import { useEffect, useMemo, useState } from 'react'
import { jobs, active } from '../utils/printing'
import { planTitle } from '../utils/audio'
import { carMap } from '../utils/carMap'
import { readSystem } from '../utils/systemMap'
import { readAudioSnapshot, openIssues, sessionSummary } from './TabAudio'
import { daysUntil, readReminders } from './TabReminders'
import { upgradeSummary } from './TabUpgrades'
import CarMap from './CarMap'
import './home.css'

function audioSummary() {
  try {
    const { data, blocked } = readAudioSnapshot()
    if (blocked) return { message:'Saved audio records could not be read.' }
    if (!data) return { message:'Open Audio to load the build on this device.' }
    const master = data.docs.find(d => d.title === planTitle && d.sessions?.length)
    const count = (kind, status) => data.rows.filter(r => r.k === kind && r.s === status).length
    const summary = { system:!!readSystem(data.docs), issues:openIssues(data).length, prints:jobs(data.rows).filter(active).length,
      needed:count('Parts','Needed'), parts:count('Parts','Check'), tools:count('Tools','Check') }
    if (!master) return { ...summary, message:'Open Audio to see the install plan.' }
    const { plan, record } = sessionSummary(data, master)
    return { ...summary, map:carMap(plan, record) }
  } catch {
    return { message:'Open Audio to check the saved install plan.' }
  }
}

function careText(reminders) {
  const days = reminders.map(r => daysUntil(r.lastDone, r.interval)).filter(Number.isFinite)
  const late = days.filter(d => d < 0).length, soon = days.filter(d => d >= 0 && d <= 7).length
  const undated = reminders.length - days.length
  if (!reminders.length) return ['No reminders yet']
  if (late) return [late + ' overdue' + (soon ? ', ' + soon + ' due this week' : ''), true]
  if (soon) return [soon + ' due this week']
  if (undated) return [undated + (undated === 1 ? ' reminder needs' : ' reminders need') + ' a first date']
  return ['Next in ' + Math.min(...days) + ' days']
}

function Row({ title, late, onClick, children }) {
  return <button className="home-row" onClick={onClick}>
    <strong>{title}</strong><span className={late ? 'late' : undefined}>{children}</span>
    <i className="ti ti-chevron-right" aria-hidden="true" />
  </button>
}

export default function Dashboard({ data, mode, steps, done, navigate }) {
  const [revision, refresh] = useState(0)
  useEffect(() => {
    const update = () => refresh(n => n + 1)
    const timer = setInterval(update, 60000)
    window.addEventListener('storage', update)
    window.addEventListener('focus', update)
    return () => {
      clearInterval(timer)
      window.removeEventListener('storage', update)
      window.removeEventListener('focus', update)
    }
  }, [])
  const audio = useMemo(audioSummary, [revision])
  const { map } = audio, next = map?.next
  const upgrades = upgradeSummary(data)
  const washed = steps.filter(s => done.has(s.id)).length
  const [care, late] = careText(readReminders(data))
  const session = (title, install) => navigate('audio', 'Library', { doc:planTitle, step:title, install })
  const stock = (kind, stockStatus) => navigate('audio', 'Inventory', { kind, stockStatus })
  return <main className="home">
    <div className="home-next">
      <h1>{!map ? 'G80 Garage' : next ? (next.done ? next.name + ', in progress' : next.headline) : 'The build is done'}</h1>
      <p>{!map ? audio.message : !next ? 'Every area of the car is finished.' :
        next.done ? next.done + ' of ' + next.total + ' jobs done. Next job: ' + next.job : 'First job: ' + next.job}</p>
      <button onClick={() => next ? session(next.title, true) : navigate('audio', map ? 'Install' : 'Overview')}>
        {next ? (next.done ? 'Continue ' : 'Open ') + next.short : map ? 'See the finished build' : 'Open Audio'}
      </button>
    </div>
    {map && <CarMap map={map} openSession={title => session(title)} />}
    <div className="home-rows">
      {audio.system && <Row title="System diagram" onClick={() => navigate('audio', 'Diagram')}>Music and power wiring</Row>}
      {audio.issues > 0 && <Row title="Open issues" onClick={() => navigate('audio', 'Issues', { unresolved:true })}>{audio.issues} to resolve</Row>}
      {audio.needed > 0 && <Row title="Parts to buy" onClick={() => stock('Parts', 'Needed')}>{audio.needed} needed</Row>}
      {audio.parts > 0 && <Row title="Audio parts" onClick={() => stock('Parts', 'Check')}>{audio.parts} to check</Row>}
      {audio.tools > 0 && <Row title="Audio tools" onClick={() => stock('Tools', 'Check')}>{audio.tools} to check</Row>}
      {audio.prints > 0 && <Row title="3D printing" onClick={() => navigate('audio', '3D Printing', { printFilter:'Active' })}>{audio.prints} active</Row>}
      <Row title={mode === 'normal' ? 'Bi-weekly wash' : 'Deep clean'} onClick={() => navigate('wash', 'steps')}>
        {!steps.length ? 'No steps yet' : !washed ? steps.length + ' steps, not started' : washed === steps.length ? 'Finished' : washed + ' of ' + steps.length + ' steps done'}
      </Row>
      <Row title="Care" late={late} onClick={() => navigate('care', 'reminders')}>{care}</Row>
      <Row title="Upgrades" onClick={() => navigate('upgrades', 'mods')}>
        {upgrades?.total ? upgrades.count + ' of ' + upgrades.total + ' fitted' : 'None in the plan yet'}
      </Row>
    </div>
  </main>
}
