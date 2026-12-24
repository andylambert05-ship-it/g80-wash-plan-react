export const printStates = ['Print', 'Reprint', 'Printing', 'Fit check', 'On hold']
export const printable = row => ['Parts','Tools'].includes(row.k)
export const printFields = ['Files', 'Material', 'Settings']
export function profile(row) {
  const info = {}
  for (const field of printFields) {
    const saved = row.printJob?.[field]
    info[field] = typeof saved === 'string' ? saved : ''
  }
  return info
}
export function tracked(row) {
  return printable(row) && (printStates.includes(row.s) || row.printJob?.tracked === true)
}
export function phase(row) {
  if (row.s==='Print' && row.printJob?.replacement) return 'Reprint'
  if (['On hand','Installed'].includes(row.s)) return 'Accepted'
  return printStates.includes(row.s) ? row.s : 'Review'
}
export function savePrint(row) {
  if (!tracked(row)) return row
  return {...row, printJob:{...row.printJob,...profile(row), tracked:true, replacement:phase(row)==='Reprint'}}
}
export function jobs(rows) {
  return rows.filter(tracked)
}
export function active(row) {
  return ['Print','Reprint','Printing','Fit check'].includes(phase(row))
}
