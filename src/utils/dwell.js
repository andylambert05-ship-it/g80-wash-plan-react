// Dwell timers follow the clock, not a count of ticks. A phone that sleeps or
// switches apps stops ticking, and the chemical on the paint does not.
export function startDwell(seconds,label,activeId,now) {
  return {label, activeId, total:seconds, endsAt:now+seconds*1000}
}
export function addTime(timer,seconds,now) {
  return {...timer, total:timer.total+seconds, endsAt:Math.max(timer.endsAt,now)+seconds*1000}
}
// remaining counts down to 0, then over counts up.
export function dwellNow(timer,now) {
  const left = Math.ceil((timer.endsAt-now)/1000)
  return {...timer, remaining:Math.min(timer.total,Math.max(0,left)), over:Math.max(0,Math.floor((now-timer.endsAt)/1000)), done:left<=0}
}
// A saved timer comes back after a reload, unless it finished long ago.
export function readDwell(text,now) {
  try {
    const t = JSON.parse(text)
    if (t && typeof t.label==='string' && Number.isFinite(t.endsAt) && t.total>0 && now-t.endsAt < 10*60000 && t.endsAt-now <= t.total*1000) return t
  } catch {}
  return null
}
