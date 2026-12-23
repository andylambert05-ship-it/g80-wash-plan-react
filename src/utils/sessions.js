// Turns a Markdown guide plus a session plan into checklists.
//
// The guide stays one document. The plan (doc.sessions) says which groups of steps
// belong to each day and in what order. Each group has one tick. A group done on
// both sides of the car, or repeated every session, gets its own tick each time:
//   { title, note, parts: [{ s:'3', sub:'B-pillar', phase:'Remove', nums:[1,2], as:'Left', note }] }
// s = section number, sub = "###" heading, phase = bold line above a list.
// doc = title of another guide to take the section from. Leave it out for this document.

const plain = t => t.replace(/!?\[([^\]]*)\]\([^)]*\)/g,'$1').replace(/[*_`\\]/g,'').replace(/\s+/g,' ').trim()
function hash(t) {
  let h = 5381
  for (const c of t) h = ((h*33) ^ c.codePointAt(0)) >>> 0
  return h.toString(36)
}
const ITEM = /^(?:\d+\.|[-*]) +(?:\[[ xX]\] +)?(.*)$/

// -> [{ s, title, intro, blocks: [{ sub, phase, items:[text], extra }] }]
export function parseGuide(text) {
  const sections = []
  let sec = null, sub = '', block = null
  const paragraphs = text.split(/\n{2,}/)
  paragraphs.forEach((raw,i) => {
    const p = raw.trim()
    if (!p) return
    const h2 = /^## (?:(\d+)\. )?(.+)$/.exec(p)
    if (h2) { sec = {s:h2[1]||'', title:h2[2].trim(), intro:'', blocks:[]}; sections.push(sec); sub=''; block=null; return }
    if (!sec) return
    const h3 = /^### (.+)$/.exec(p)
    if (h3) { sub = plain(h3[1]); block = null; return }
    const lines = raw.split('\n').filter(l => l.trim())
    if (ITEM.test(lines[0])) {
      if (!block || block.items.length) { block = {sub, phase:'', items:[], extra:'', lead:''}; sec.blocks.push(block) }
      for (const line of lines) {
        const m = ITEM.exec(line)
        if (m) block.items.push(m[1].trim())
        else block.items[block.items.length-1] += '\n' + line.trim()
      }
      return
    }
    // A bold line above a list names that list, with at most one paragraph between.
    // "**Label:** text" is a note unless the list follows directly.
    const start = n => paragraphs[i+n]?.trimStart().split('\n')[0] || ''
    const bold = /^\*\*(.+?)\*\*/.exec(p)
    if (bold && (ITEM.test(start(1)) || (!bold[1].endsWith(':') && !/^(\*\*|#|\|)/.test(start(1)) && ITEM.test(start(2))))) {
      block = {sub, phase:plain(bold[1]).replace(/[.:]$/,''), items:[], extra:'', lead:p.slice(bold[0].length).trim()}
      sec.blocks.push(block)
    } else if (block && !block.items.length) block.lead += (block.lead?'\n\n':'') + p
    else if (block) block.extra += (block.extra?'\n\n':'') + p
    else sec.intro += (sec.intro?'\n\n':'') + p
  })
  return sections
}

// Setup tables (channels, filters) must stay in view. Only the tools and parts table folds away.
function splitIntro(intro) {
  const setup = p => p.startsWith('|') && !/^\| Need \|/.test(p), all = intro.split('\n\n')
  return {tables:all.filter(setup).join('\n\n'), supplies:all.filter(p => !setup(p)).join('\n\n')}
}

const cache = new Map()
export function sessionPlan(doc, docs = []) {
  if (!doc?.sessions?.length) return []
  const hit = cache.get(doc.title)
  if (hit?.doc === doc && hit.docs === docs) return hit.value
  const parsed = new Map()
  const sourceOf = title => title ? docs.find(x => x.title === title) : doc
  const guideOf = source => {
    if (!parsed.has(source)) parsed.set(source, source ? parseGuide(source.text) : [])
    return parsed.get(source)
  }
  const value = doc.sessions.map(session => {
    const shown = new Set()
    const parts = session.parts.map(part => {
      const source = sourceOf(part.doc), sec = part.s ? guideOf(source).find(x => x.s === part.s) : null
      const block = sec?.blocks.find(b => b.sub.startsWith(part.sub||'') && b.phase.startsWith(part.phase||''))
      if (!block) return {title:part.title||'', note:part.note||'', intro:'', tables:'', lead:'', extra:'', steps:[], item:null}
      const where = [part.as, sec.title, part.phase ? '' : part.sub, part.phase].filter(Boolean).join(' · ')
      const steps = block.items.map((text,i) => ({n:i+1, text})).filter(x => !part.nums || part.nums.includes(x.n))
      const label = part.title || where
      const {tables, supplies} = splitIntro(sec.intro)
      // One tick covers the group. Its mark includes every step, so changed wording clears it.
      const item = {
        key:[...(part.doc?[part.doc]:[]), part.as||'', ...(part.doc?[session.title]:[]), part.s, block.sub, block.phase, part.nums?.join(',')||'all'].join('|'),
        label, mark:label+' #'+hash(steps.map(x => plain(x.text)).join('\n')+(tables && '\n'+plain(tables))),
      }
      const place = source.title+'|'+part.s, intro = shown.has(place) ? '' : supplies
      shown.add(place)
      return {title:label, note:part.note||'', source:{title:source.title, section:part.s, figures:source.figures}, intro, tables, lead:block.lead, extra:block.extra, steps, item}
    })
    return {title:session.title, group:session.group||'', note:session.note||'', parts, items:parts.flatMap(p => p.item || [])}
  })
  cache.set(doc.title, {doc, docs, value})
  return value
}

// "Session 8 · Trunk" in the records opens the first of "Session 8A · …", "Session 8B · …".
export function findSession(doc, name) {
  const wanted = name.split(' · ')[0]
  return doc?.sessions?.find(x => {
    const short = x.title.split(' · ')[0]
    return short === wanted || (short.startsWith(wanted) && /^[A-Z]$/.test(short.slice(wanted.length)))
  })?.title
}

export const shortTitle = title => title.split(' · ')[0]

// What an import did to the ticks: kept, reopened because the steps changed, or retired.
export function tickReport(doc, before, after) {
  const now = new Map(sessionPlan(doc, after.docs).flatMap(x => x.items).map(x => [x.key, x]))
  const done = Object.entries(before.checks?.[doc.title]?.done || {})
  const changed = done.filter(([k, mark]) => now.has(k) && now.get(k).mark !== mark).map(([k]) => now.get(k).label)
  return {kept:done.filter(([k, mark]) => now.get(k)?.mark === mark).length, changed, retired:done.filter(([k]) => !now.has(k)).length}
}

// Keep guide-defined session names visible without changing the stored selection.
export function sessionOptionLabel(title, done, total) {
  return (done === total ? '✓ ' : '') + title + ' · ' + done + '/' + total
}
