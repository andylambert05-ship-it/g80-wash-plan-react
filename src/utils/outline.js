// What can be tracked in an HTML reference: numbered steps, checkboxes, a notes box.
const cache = new Map()
const clean = el => (el?.textContent || '').replace(/\s+/g,' ').trim()

export function outline(doc) {
  if (doc?.type !== 'html') return {steps:[],checks:[],notes:null}
  if (cache.get(doc.title)?.text === doc.text) return cache.get(doc.title).value
  const template = document.createElement('template')
  template.innerHTML = doc.text
  const root = template.content
  const steps = [...root.querySelectorAll('.step[id^="step-"]')].filter(x => /^step-\d+$/.test(x.id))
    .map(x => ({key:x.id, label:'Step '+x.id.slice(5)+' · '+clean(x.querySelector('h2'))}))
  const checks = [...root.querySelectorAll('input[type=checkbox]')].map((x,i) => {
    const label = clean(x.closest('label')) || 'Check '+(i+1)
    return {key:label, label}
  })
  const area = root.querySelector('textarea')
  const value = {steps, checks, notes: area ? area.getAttribute('placeholder') || '' : null}
  cache.set(doc.title, {text:doc.text, value})
  return value
}
