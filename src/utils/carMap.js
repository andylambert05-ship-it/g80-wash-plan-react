// Which part of the car each install session works on, for the map on Home.
// Matched on the wording after "Session 5A · ", so renumbering a session changes nothing.
import { countDone, isDone } from './audio.js'

export const areaNames = {
  frontWells:'Front wheel wells', rearWells:'Rear wheel wells',
  leftDoor:'Left door', rightDoor:'Right door',
  leftFront:'Left front cabin', rightFront:'Right front cabin',
  rear:'Rear cabin and shelf', trunk:'Trunk', bench:'Prep, bench and tuning',
}
const sessions = {
  'Prep':['bench','Start with prep'],
  'Left front cabin':['leftFront','Left front cabin is next'],
  'Right front cabin':['rightFront','Right front cabin is next'],
  'Left door':['leftDoor','Left door is next'],
  'Right door':['rightDoor','Right door is next'],
  'Strip and survey':['rear','Strip the rear cabin next'],
  'Drill the board':['bench','Drill the amp board next'],
  'Drill, deaden and close':['rear','Back to the rear cabin'],
  'Front wheel wells':['frontWells','Front wheel wells are next'],
  'Rear wheel wells':['rearWells','Rear wheel wells are next'],
  'Trunk deadening':['trunk','Deaden the trunk next'],
  'Finish the board and mount':['bench','Finish the amp board next'],
  'Hang the board':['trunk','Hang the board next'],
  'Signal and speakers':['bench','Signal and speakers are next'],
  'Power up and close':['trunk','Power up and close next'],
  'Tune and close out':['bench','Tune it'],
}

export function carMap(plan,record) {
  const list = plan.map(session => {
    const [short,...rest] = session.title.split(' · '), name = rest.join(' · ') || short
    const [area,headline] = sessions[name] || ['bench',name+' is next']
    const total = session.items.length, done = countDone(record,session.items)
    return {title:session.title, short, name, area, headline, total, done, finished:done===total,
      job:session.items.find(item => !isDone(record,item))?.label || ''}
  })
  const next = list.find(x => !x.finished) || null
  const areas = {}
  for (const id of Object.keys(areaNames)) {
    const mine = list.filter(x => x.area===id)
    areas[id] = {id, name:areaNames[id], sessions:mine,
      state:!mine.length || mine.every(x=>!x.done) ? 'todo' : mine.every(x=>x.finished) ? 'done' : 'started'}
  }
  return {list, next, areas, finished:list.filter(x=>x.finished).length}
}
