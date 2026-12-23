import { useContext, useLayoutEffect, useState } from 'react'
import { Visit } from './Visit'
import { byCode } from './stockReferences'
import './inventory.css'

const collator = new Intl.Collator('en', { numeric:true, sensitivity:'base' })
const compare = collator.compare
const normalize = text => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const unique = values => [...new Set(values.filter(Boolean))].sort(compare)
const defaults = { text:'', category:'', status:'', order:'' }

// Sort a filtered copy only. The saved order never changes.
export function useInventory(items, noun, { grouped=false, chemical=false, initialStatus="", direct=false } = {}) {
  // One filter set per category for this visit. Direct links must expose their target.
  const page = useContext(Visit)
  const [filters, save] = useState(() => {
    const saved = page?.get('stockFilters') || {}
    return direct ? {...saved,[noun]:{...defaults,status:initialStatus}} : saved
  })
  useLayoutEffect(()=>{page?.set('stockFilters',filters)},[page,filters])
  const values = filters[noun] || defaults
  const set = (next, key=noun) => save(prev => ({...prev,[key]:next}))
  const { text, category, status, order } = values
  const field = key => ({ value:values[key], onChange:e=>set({...values,[key]:e.target.value}) })
  const name = item => item.name || item.t
  const state = item => chemical ? (item.status === 'inactive' ? 'Inactive' : 'Active') : item.s || item.status || 'Unset'
  const words = text.trim().split(/\s+/).map(normalize)
  const exact = byCode(items,text)
  const rows = (exact.length ? exact : items).filter(item => {
    if (category && item.category !== category || status && state(item) !== status) return false
    if (!text.trim()) return true
    const content = normalize([name(item),item.category,item.usedOn,item.usedFor,item.n,item.q,item.qty,
      item.tool,item.storageNote,item.dilutions?.map(d=>[d.context,d.ratio,d.note,d.amount]),item.tasks,state(item)].join(' '))
    return words.every(w => content.includes(w))
  })
  if (order) rows.sort((a,b) => {
    if (order === 'status') return compare(state(a),state(b)) || compare(name(a),name(b))
    return compare(name(a),name(b)) * (order === 'desc' ? -1 : 1)
  })
  const controls = <div className="inv-controls">
    <div className="inv-fields">
      <input type="search" placeholder={'Search '+noun} aria-label={'Search '+noun} {...field('text')} />
      {grouped && <select aria-label="Filter category" {...field('category')}>
        <option value="">All categories</option>
        {unique([category,...items.map(x=>x.category)]).map(v=><option key={v}>{v}</option>)}
      </select>}
      <select aria-label="Filter status" {...field('status')}>
        <option value="">All statuses</option>
        {unique([status,...items.map(state)]).map(v=><option key={v}>{v}</option>)}
      </select>
      <select aria-label="Sort inventory" {...field('order')}>
        <option value="">{grouped ? 'By category' : 'Plan order'}</option>
        <option value="asc">Name A–Z</option><option value="desc">Name Z–A</option>
        {!chemical && <option value="status">By status</option>}
      </select>
    </div>
    <div className="inv-count"><span role="status">{rows.length ? rows.length+' of '+items.length : 'No matches'} · {noun}</span>
      {Object.values(values).some(Boolean) && <button onClick={()=>set(defaults)}>Reset filters</button>}
    </div>
  </div>
  return { rows, controls, order, reset:(key=noun)=>set(defaults,key) }
}

export function StatusPicker({name,value='',choices,change,disabled}) {
  return <select className="quick-stock" data-status={value} aria-label={'Status for '+name}
    value={value} disabled={disabled} onChange={e=>change(e.target.value)}>
    <option value="">Unset</option>
    {[...new Set([...choices,value])].filter(Boolean).map(v=><option key={v}>{v}</option>)}
  </select>
}
