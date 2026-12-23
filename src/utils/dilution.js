// Fixed recipes specify starting water. Ratios and percentages use finished volume.
export function parseRatio(input) {
  const r = (input || '').trim().replace(/[–—]/g, '-')
  if (['RTU', 'Direct', 'Neat to 100%'].includes(r)) return { type: 'rtu' }
  const fixed = r.match(/^(\d+(?:\.\d+)?)(?:-(\d+(?:\.\d+)?))?\s*ml\s*:\s*(\d+(?:\.\d+)?)\s*(ml|l)(?: water)?$/i)
  if (fixed && +fixed[3] > 0) {
    const water = +fixed[3] * (fixed[4].toLowerCase() === 'l' ? 1000 : 1)
    return { type: 'fixed', a: +fixed[1] / water, b: +(fixed[2] || fixed[1]) / water }
  }
  const pct = r.match(/^(\d+(?:\.\d+)?)%(?:-(\d+(?:\.\d+)?)%)?( PIR)?$/i)
  if (pct && +pct[1] <= 100 && +(pct[2] || 0) <= 100)
    return { type: pct[3] ? 'pir' : 'pct', a: +pct[1]/100, b: +(pct[2] || pct[1])/100 }
  const range = r.match(/^(\d+(?:\.\d+)?)(?:(?::1)?-(\d+(?:\.\d+)?))?:1$/)
  const single = r.match(/^1:(\d+(?:\.\d+)?)$/)
  const match = range || single
  if (!match || !+match[1] || (match[2] && !+match[2])) return null
  return { type: range ? 'xto1' : '1tox', a: 1/(1 + +match[1]), b: 1/(1 + +(match[2] || match[1])) }
}

export function calcProduct(parsed, ml) {
  if (!parsed || !Number.isFinite(ml) || ml <= 0) return null
  if (parsed.type === 'rtu') return parsed
  const lo = ml * Math.min(parsed.a, parsed.b)
  const hi = ml * Math.max(parsed.a, parsed.b)
  if (parsed.type === 'fixed') return { lo, hi, waterLo: ml, waterHi: ml }
  return { lo, hi, waterLo: ml - hi, waterHi: ml - lo }
}

export function volume(lo, hi = lo) {
  for (let digits = 1; digits <= 10; digits++) {
    const a = +lo.toFixed(digits), b = +hi.toFixed(digits)
    if ((lo && !a) || (lo !== hi && a === b)) continue
    return (lo === hi ? a : a + '–' + b) + ' mL'
  }
  return (lo === hi ? lo : lo + '–' + hi) + ' mL'
}
