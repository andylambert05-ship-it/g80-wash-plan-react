import { endpoint, kinds } from './audio.js'
import { parseGuide, findSession } from './sessions.js'

export async function askBuild(messages, token) {
  const res = await fetch(endpoint.replace('/audio','/ask'), {method:'POST', cache:'no-store',
    headers:{'Content-Type':'application/json', Authorization:'Bearer '+token},
    body:JSON.stringify({messages}), signal:AbortSignal.timeout(120000)})
  if (res.status === 401) throw Error('Check the plan token in More → Settings.')
  const body = await res.json().catch(() => ({}))
  if (typeof body.answer !== 'string') throw Error(typeof body.error === 'string' ? body.error : 'The server does not have the Ask feature yet. Deploy the Worker update.')
  return body
}

// Turns [[Teardown guide §3]] into a link target, but only when that place exists.
export function readAnswer(text, data) {
  const sources = [], seen = new Set()
  let missing = 0
  const clean = text.replace(/\s*\[\[([^\]]+)\]\]/g, (_, raw) => {
    const [, name, s] = /^(.*?)(?:\s*§\s*(\d+).*)?$/.exec(raw.trim()), doc = data.docs.find(x => x.title === name)
    let hit = null
    if (doc) hit = !s || parseGuide(doc.text).some(x => x.s === s) ? {label:s ? name+' · section '+s : name, doc:name, section:s} : null
    else if (kinds.includes(name) && name !== 'Stages') hit = {label:name, view:name}
    else {
      const plan = data.docs.find(x => x.title === 'Install plan'), title = findSession(plan, name)
      if (title) hit = {label:title, doc:'Install plan', step:title}
    }
    if (!hit) missing++
    else if (!seen.has(hit.label)) { seen.add(hit.label); sources.push(hit) }
    return ''
  })
  return {text:clean.trim(), sources, missing}
}

// One numbered section of a guide, heading included.
export function sectionText(text, s) {
  return text.split(/^(?=## )/m).find(x => x.startsWith('## '+s+'. '))?.trim() || ''
}

// Tells Claude what is on screen, so "what torque here?" makes sense.
export const withPlace = (question, place) => place
  ? `[On my screen now: ${place.text.slice(0,300)}. Use this only if the question depends on it.]\n${question}` : question
