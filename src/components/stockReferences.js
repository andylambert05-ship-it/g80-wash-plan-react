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
