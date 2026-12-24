// Keeps track of airbag connectors that are unplugged, and whether the battery is off.
// Stored with the other ticks, so it syncs and merges between devices the same way:
//   data.checks['Airbag connectors'].done = { 'plug:Left seat': 'Session 1', battery: 'off' }
import { recordFor, validate } from './audio.js'

export const airbagTitle = 'Airbag connectors'
const seat = /^(Left|Right) seat · (Remove|Install)$/
const plainText = text => text.replace(/[*_]/g,'')

// Only the two front seats have an airbag connector that this build unplugs.
export const seatRemoved = title => { const m = seat.exec(title||''); return m?.[2]==='Remove' ? m[1]+' seat' : null }
export const seatRefitted = title => { const m = seat.exec(title||''); return m?.[2]==='Install' ? m[1]+' seat' : null }
export const connectorAt = (part,step) => step && /disconnect plug connection|airbag connector:/i.test(plainText(step.text)) ? seatRemoved(part.title) : null

// The battery goes off during this step.
export const batteryGoesOff = step => !!step && /^(battery (negative )?off\b|disconnect the battery negative)/i.test(plainText(step.text))
// The battery goes back on during this step, so every connector is checked before it is shown.
export const batteryGoesOn = step => !!step && /reconnect the battery|then reconnect|before the battery goes back on|run the window fully up and down/i.test(plainText(step.text))
export const startsWithBatteryOff = note => /battery negative off/i.test(note||'')

export const unplugged = data => Object.entries(recordFor(data,airbagTitle).done)
  .filter(([key]) => key.startsWith('plug:')).map(([key,where]) => ({name:key.slice(5),where}))
export const batteryIsOff = data => recordFor(data,airbagTitle).done.battery === 'off'

function save(data,done,message) {
  return validate({...data,checks:{...data.checks,[airbagTitle]:{...recordFor(data,airbagTitle),done}},
    log:[{at:new Date().toISOString(),message},...data.log]})
}
export function setBatteryOff(data) {
  return batteryIsOff(data) ? data : save(data,{...recordFor(data,airbagTitle).done,battery:'off'},'Battery confirmed off')
}
export function logUnplugged(data,name,where) {
  const done = recordFor(data,airbagTitle).done
  return done['plug:'+name] ? data : save(data,{...done,['plug:'+name]:where},'Airbag connector unplugged · '+name)
}
// Clears only the connectors that were on the list the person checked by hand.
export function confirmConnected(data,names) {
  const done = {...recordFor(data,airbagTitle).done}
  for (const name of names) delete done['plug:'+name]
  if (Object.keys(done).some(key => key.startsWith('plug:'))) return save(data,done,'Airbag connector checked · '+names.join(', '))
  delete done.battery
  return save(data,done,names.length ? 'Airbag connectors checked, battery can go on · '+names.join(', ') : 'No airbag connectors unplugged, battery can go on')
}
