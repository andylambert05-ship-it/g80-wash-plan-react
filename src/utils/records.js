export function localDay(d = new Date()) {
  return [d.getFullYear(), d.getMonth()+1, d.getDate()].map(n => String(n).padStart(2,'0')).join('-')
}

export function historyDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(value+'T12:00:00').toLocaleDateString()
    : new Date(value).toLocaleString()
}

// Correct known legacy copy without modifying stored records or historical entries.
export function washView(data) {
  if (!data) return data
  const clean = v => {
    if (typeof v === 'string') return v.replace(/\bION Green\b/g,'Isle of Man Green').replace(/(\d)\s*degF\b/g,'$1°F')
    if (Array.isArray(v)) return v.map(clean)
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,clean(x)]))
    return v
  }
  const view = {...data}
  for (const k of ['chemicals','washSteps','engineBay','gaps','seasonalNotes','reminders']) {
    if (data[k]) view[k] = clean(data[k])
  }
  const meta = data.meta
  if (meta?.version === '3.4' && meta.lastUpdated === '2026-08-07' && meta.changelog?.[0]?.startsWith('v3.4 (2026-09-03)'))
    view.meta = {...meta,lastUpdated:'2026-09-03'}
  return view
}

export function mergeReminders(plan, stored, defaults, hidden) {
  const definitions = plan ?? defaults
  const local = new Map(stored.map(r => [r.id,r]))
  const remote = new Set(definitions.map(r => r.id))
  return [
    ...definitions.map(r => ({...r,lastDone:local.get(r.id)?.lastDone || r.lastDone || null})),
    ...stored.filter(r => r.custom && !remote.has(r.id))
  ].filter(r => !hidden.includes(r.id))
}
