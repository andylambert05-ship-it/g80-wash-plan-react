// The system diagram is private build data, so it travels in a guide's figures as
// 'system-map' (JSON text), like the drawings. This file only knows how to draw one:
//   { views:[{ title, tone, nodes:[{ id, side:'left'|'right'|'wide', row, name, sub, kind, gear, facts:[[label,text]], note, guide:[title,section] }],
//     links:[{ from, to, tone, label }] }] }
const str = x => typeof x === 'string'
export function readSystem(docs) {
  for (const doc of docs || []) {
    const text = doc.figures && Object.hasOwn(doc.figures,'system-map') && doc.figures['system-map']
    if (!text) continue
    try {
      const map = JSON.parse(text)
      const ok = map.views.length && map.views.every(v => {
        const ids = new Set(v.nodes.map(n => n.id))
        return str(v.title) && ids.size === v.nodes.length &&
          v.nodes.every(n => str(n.id) && str(n.name) && ['left','right','wide'].includes(n.side) && Number.isInteger(n.row) && n.row >= 0 && n.row < 30 && n.facts.every(f => f.length === 2 && f.every(str))) &&
          v.links.every(l => ids.has(l.from) && ids.has(l.to))
      })
      if (ok) return map
    } catch {}
  }
  return null
}

export const rowGap = 34, gutter = 38
export const boxHeight = width => width < 310 ? 104 : 82
// Boxes and arrow paths for a container `width` pixels wide.
export function layout(view, width) {
  const column = (width-gutter)/2, h = boxHeight(width), boxes = {}
  for (const n of view.nodes) boxes[n.id] = {x:n.side==='right' ? column+gutter : 0, y:n.row*(h+rowGap), w:n.side==='wide' ? width : column, h}
  const height = Math.max(...Object.values(boxes).map(b => b.y+b.h))
  const links = view.links.map(link => {
    const a = boxes[link.from], b = boxes[link.to], tip = 9, middle = column+gutter/2
    const ax = a.x+a.w/2, ay = a.y+a.h/2, by = b.y+b.h/2
    if (a.y === b.y) { // side by side
      const right = b.x > a.x, x = right ? a.x+a.w : a.x, end = right ? b.x-tip : b.x+b.w+tip
      return {...link, d:`M${x} ${ay}H${end}`, at:[(x+end)/2,ay]}
    }
    if (a.x === b.x || b.w === width) { // straight down
      return {...link, d:`M${ax} ${a.y+a.h}V${b.y-tip}`, at:[ax,(a.y+a.h+b.y)/2]}
    }
    if (link.drop) { // out of the side, then down onto the top of the next box
      const x = b.x+b.w/2, start = b.x > a.x ? a.x+a.w : a.x
      return {...link, d:`M${start} ${ay}H${x}V${b.y-tip}`, at:[x,(ay+b.y)/2+10]}
    }
    // out of the side, along the gutter, then into the side of the next box
    const right = b.x > a.x
    return {...link, d:`M${right ? a.x+a.w : a.x} ${ay}H${middle}V${by}H${right ? b.x-tip : b.x+b.w+tip}`, at:[middle,by]}
  })
  return {boxes, links, height}
}
