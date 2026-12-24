import { jobs,active } from '../utils/printing'
import { useEffect, useMemo, useState } from 'react'
import { planTitle } from '../utils/audio'
import { readAudioSnapshot, openIssues, sessionSummary } from './TabAudio'
import { daysUntil, readReminders } from './TabReminders'
import { upgradeSummary } from './TabUpgrades'
import ProgressCount from './ProgressCount'

function audioSummary() {
  try {
    const { data, blocked } = readAudioSnapshot()
    if (blocked) return { message: 'Saved audio records could not be read.' }
    if (!data) return { message: 'Open Audio to load the build on this device.' }
    const master = data.docs.find(d => d.title === planTitle && d.sessions?.length)
    const issues = openIssues(data)
    const countStock = (kind,status) => data.rows.filter(r => r.k === kind && r.s === status).length
    const needed = countStock('Parts','Needed')
    const readiness = [['Parts','Check','Parts to check'],['Tools','Check','Tools to check']]
      .map(([kind,status,label])=>({kind,status,label,count:countStock(kind,status)}))
    readiness.unshift({label:'Active print groups',count:jobs(data.rows).filter(active).length,status:'Print'})
    if (master) {
      const { next, count, all } = sessionSummary(data, master)
      return { count, total: all.length, next: next?.title, issues, readiness, needed, master:true }
    }
    // Older builds track stages instead of the master session checklist.
    const stages = data.rows.filter(r => r.k === 'Stages')
    const tasks = stages.flatMap(r => r.tasks)
    const todo = stages.flatMap(r => r.tasks.filter((_, i) => !r.done.includes(i)))
    return { count: tasks.length - todo.length, total: tasks.length, next: todo[0], issues, readiness, needed }
  } catch {
    return { message: 'Open Audio to check the saved install plan.' }
  }
}

function Meter({ title, count, total }) {
  if (!total) return null
  return <div className="dash-meter">
    <ProgressCount done={count} total={total} />
    <div role="progressbar" className="dash-track" aria-label={title} aria-valuemin={0} aria-valuenow={count} aria-valuemax={total}>
      <span style={{width:100*count/total+'%'}} />
    </div>
  </div>
}

function Panel({ title, icon, onOpen, children }) {
  return <section className="dash-card">
    <h2><button onClick={onOpen}>
      <i className={'ti ti-' + icon} aria-hidden="true" />
      {title}<i className="ti ti-chevron-right" aria-hidden="true" />
    </button></h2>
    {children}
  </section>
}

function Care({ data, open }) {
  const reminders = readReminders(data)
  const scheduled = reminders.map(r => ({ ...r, days: daysUntil(r.lastDone, r.interval) }))
    .filter(r => Number.isFinite(r.days)).sort((a, b) => a.days - b.days)
  const undated = reminders.length - scheduled.length
  return <Panel title="Care reminders" icon="calendar-event" onOpen={open}>
    {scheduled.length > 0 && <ul>{scheduled.slice(0, 3).map(r =>
      <li key={r.id}><span>{r.name}</span>
        <strong className={r.days < 0 ? 'dash-late' : ''}>
          {r.days < 0 ? -r.days + 'd overdue' : r.days === 0 ? 'Due today' : 'In ' + r.days + 'd'}
        </strong>
      </li>)}</ul>}
    {!reminders.length && <p>No care reminders yet.</p>}
    {undated > 0 && <p>{undated} {undated === 1 ? 'reminder needs' : 'reminders need'} a completion date to calculate the next due date.</p>}
    <button className="dash-link" onClick={open}>View reminders ({reminders.length})</button>
  </Panel>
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
  const upgrades = upgradeSummary(data)
  const remaining = steps.filter(s => !done.has(s.id))
  const issues = audio.issues
  const due = readReminders(data).filter(r => {
    const days = daysUntil(r.lastDone,r.interval)
    return Number.isFinite(days) && days <= 7
  }).length
  const reminders = () => navigate('care', 'reminders')
  const unresolved = () => navigate('audio','Issues',{unresolved:true})
  const install = () => navigate('audio', audio.message ? 'Overview' : 'Install')
  const wash = () => navigate('wash', 'steps')
  return <main className="dash">
    <section className="dash-focus" aria-label="Garage priorities">
      <button aria-label={due+" care reminders overdue or due within 7 days"} onClick={reminders}><strong>{due}</strong><span>Care due<span>Now + 7 days</span></span></button>
      {!audio.message && <>
        <button onClick={unresolved}><strong>{issues.length}</strong><span>Open issues<span>Audio build</span></span></button>
        <button onClick={() => navigate('audio','Inventory',{kind:'Parts',stockStatus:'Needed'})}><strong>{audio.needed}</strong><span>Parts needed<span>Audio build</span></span></button>
      </>}
    </section>
    <Care data={data} open={reminders} />
    <Panel title="Audio installation" icon="device-speaker" onOpen={install}>
      {audio.message ? <p>{audio.message}</p> : <>
        <Meter title="Audio installation" {...audio} />
        <p>{audio.next || (audio.total ? 'Installation checklist complete.' : 'No installation tasks yet.')}</p>
        <button className="dash-link" onClick={audio.master && audio.next
          ? () => navigate('audio','Library',{doc:planTitle,step:audio.next}) : install}>
          {audio.master && audio.next ? 'Open next session →' : 'Review installation'}
        </button>
        {issues.length > 0 && <button className="dash-link dash-issue" onClick={unresolved}>
          <strong>Open issue</strong><span>{issues[0].t}</span>
        </button>}
        <div className="stock-readiness" role="group" aria-label="Installation readiness">
          {audio.readiness.map(({kind,status,label,count})=>
            <button key={label} onClick={()=>status==='Print'?navigate('audio','3D Printing',{printFilter:'Active'}):navigate('audio','Inventory',{kind,stockStatus:status})}>
              <strong>{count}</strong><span>{label}</span>
            </button>)}
        </div>
        <small>Saved on this device · Open Audio to sync</small>
      </>}
    </Panel>
    <Panel title={mode === 'normal' ? 'Bi-weekly wash' : 'Deep clean'} icon="droplet" onOpen={wash}>
      <Meter title="Wash checklist" count={steps.length - remaining.length} total={steps.length} />
      <p>{remaining[0]?.title || (steps.length ? 'Wash checklist complete.' : 'No wash steps yet.')}</p>
      <div className="dash-links">
        <button className="dash-link" onClick={wash}>{remaining.length ? 'Open checklist' : 'Review checklist'}</button>
        <button className="dash-link" onClick={() => navigate('more', 'history')}>Wash history</button>
      </div>
    </Panel>
    <Panel title="Upgrades" icon="tools" onOpen={() => navigate('upgrades', 'mods')}>
      {upgrades && <Meter title="Upgrades" {...upgrades} />}
      <p>{upgrades?.next || (upgrades?.total ? 'Upgrade checklist complete.' : 'No upgrades in the plan yet.')}</p>
      <button className="dash-link" onClick={() => navigate('upgrades', 'mods')}>View upgrades</button>
    </Panel>
  </main>
}
