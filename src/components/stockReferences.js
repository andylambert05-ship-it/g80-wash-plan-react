// A code is only a code when it prefixes an inventory title.
export const stockCode = title => /^([A-Z]{1,3}\d*[A-Z]?)\s+·\s+/.exec(title)?.[1]

// Prefer a complete code to substring matches, without hiding free-text results
// when that code is absent from the current category.
export function byCode(rows, query) {
  const key = query.trim().toUpperCase()
  return key ? rows.filter(row => stockCode(row.t || row.name) === key) : []
}

export function supplyRecords(rows, intro) {
  const text = intro.replace(/!\[[^\]]*\]\([^)]+\)/g, '').replace(/[*`]/g,'')
  const tools = new Set([...text.matchAll(/\(([^()]*)\)/g)].flatMap(m =>
    m[1].split(/[,;/]/).map(x => x.trim()).filter(x => /^T\d+[A-Z]?$/.test(x))))
  const names = new Set(text.split(/[|,;\n]/).map(x => x.trim().toLowerCase()))
  const parts = new Set()
  // Limit short codes to explicit labels in the Parts row. Never infer a
  // component from a hole label, screw dimension or a drawing caption.
  for (const line of text.split('\n')) {
    if (!/^\s*\|?\s*Parts?\s*\|/i.test(line)) continue
    for (const field of line.split(/[|;,]/)) {
      const code = stockCode(field.trim())
      if (code) parts.add(code)
    }
  }
  return rows.filter(r => {
    const code = stockCode(r.t)
    if (names.has(r.t.trim().toLowerCase())) return true
    if (!code || !(r.k === 'Tools' ? tools : parts).has(code)) return false
    return rows.filter(x => (x.k === 'Tools') === (r.k === 'Tools') && stockCode(x.t) === code).length === 1
  })
}

// Only explicit references count. A plain "A", hole S1 or a driver size
// such as T25 is not sufficient evidence of an inventory reference.
export function guideCodes(text, kind = '') {
  const matches = []
  const add = (code, start) => {
    if (kind !== 'Code' && /^T\d/.test(code)) {
      const context = text.slice(0,start).split(/[;\n|]/).pop()
      if (/\btorx\b[^(),;]{0,40}\(?[\dT, /]*$/i.test(context) ||
          /^\s*\)?\s*torx\b/i.test(text.slice(start+code.length))) return
    }
    matches.push({code,start,end:start+code.length})
  }
  if (kind === 'Code' && /^[A-Z]{1,3}\d*[A-Z]?$/.test(text.trim())) {
    add(text.trim(),text.indexOf(text.trim()))
    return matches
  }
  for (const m of text.matchAll(/\((T\d+[A-Z]?(?:\s*[,;/]\s*T\d+[A-Z]?)*)\)/g)) {
    for (const token of m[1].matchAll(/T\d+[A-Z]?/g)) add(token[0],m.index+1+token.index)
  }
  for (const m of text.matchAll(/\b(?:part|tool|washer|bolt|screw|insert|standoff|bushing|jig|fuse|grommet)s?\s+\(?([A-Z]{1,2}\d*[A-Z]?)\b/gi)) {
    const code=m[1]
    if (/^\s+Eight\b/.test(text.slice(m.index+m[0].length))) continue // the V Eight amp, not part V
    if (/^[A-Z]+\d*[A-Z]?$/.test(code) && !/^(?:S\d+|M\d+|C\d+|G\d+|OD|ID|AWG|ANL)$/.test(code))
      add(code,m.index+m[0].length-code.length)
  }
  if (/^Parts?$/i.test(kind)) {
    for (const m of text.matchAll(/(?:^|[;,])\s*([A-Z]{1,3}\d*[A-Z]?)\s+·\s+/g))
      add(m[1],m.index+m[0].indexOf(m[1]))
  }
  return matches.sort((a,b)=>a.start-b.start).filter((m,i,a)=>!i||a[i-1].end<=m.start)
}

export function stockIndex(rows) {
  const index=new Map()
  for (const row of rows) {
    if (!['Parts','Tools','Audio gear'].includes(row.k)) continue
    const code=stockCode(row.t)
    if (code) index.set(code,index.has(code) ? null : row)
  }
  return index
}

export function sessionReadiness(current,rows) {
  const stock=rows.filter(r=>['Parts','Tools','Audio gear'].includes(r.k))
  const index=stockIndex(stock), linked=new Map(), review=[]
  for (const [i,part] of current.parts.entries()) {
    const intro=part.intro || ''
    const add = row => linked.set(row.id,row)
    for (const row of supplyRecords(stock,intro)) add(row)
    for (const line of intro.split('\n')) {
      const match=/^\s*\|?\s*(Tools?|Parts?)\s*\|(.+?)\|?\s*$/i.exec(line)
      if (!match) continue
      const value=match[2].replace(/[*`]/g,'').trim()
      if (!value || /^(none|n\/a|—|-)\.?$/i.test(value)) continue
      for (const item of value.split(/;\s*/)) {
        const refs=guideCodes(item,match[1])
        const exact=stock.filter(r=>r.t.toLowerCase()===item.trim().toLowerCase())
        if (exact.length===1) add(exact[0])
        for (const ref of refs) if (index.get(ref.code)) add(index.get(ref.code))
        // Keep mixed rows visible if a comma-separated description has no code.
        const mixed=item.split(/,(?![^()]*\))/).some(field=>!guideCodes(field,match[1]).length)
        if (exact.length!==1 && (mixed || refs.some(ref=>!index.get(ref.code))))
          review.push({i,item,kind:match[1]})
      }
    }
    const body=[part.note,part.lead,part.tables,part.extra,...part.steps.map(s=>s.text)].join('\n')
    for (const ref of guideCodes(body)) if (index.get(ref.code)) add(index.get(ref.code))
  }
  const groups = [
    ['Needed',['Needed']],['To print',['Print']],['To check',['Check','Review']],
    ['Purchased',['Purchased']],['On hand',['On hand','Installed','Retained']],['Other',[]]
  ].map(([label,statuses])=>({label,statuses,items:[]}))
  for(const row of linked.values()) (groups.find(g=>g.statuses.includes(row.s)) || groups.at(-1)).items.push(row)
  const name=current.title.split(' · ')[0].trim().toLowerCase()
  const open=rows.filter(r=>r.k==='Issues' && r.s!=='Resolved')
  const issues=open.filter(r=>([r.t,r.n].join(' ').match(/\b(?:Session|Bench)\s+\d+[a-z]?\b/gi)||[])
    .some(label=>label.toLowerCase().replace(/\s+/g,' ')===name))
  return {groups:groups.filter(g=>g.items.length),review,issues,otherIssues:open.length-issues.length,total:linked.size}
}
