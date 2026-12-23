import { useMemo, useState } from 'react'
import { historyDate } from '../utils/records'
import { stockCode } from './stockReferences'
import Modal from './Modal'
import { readAudioSnapshot } from './TabAudio'
import { readReminders } from './TabReminders'
import { loadHistory } from './TabHistory'
import { upgradeRecords } from './TabUpgrades'
import { SL_NORMAL, SL_MAINT } from './Tabs'
import { resolveChemLabel } from './StepCard'
import { shortTitle } from '../utils/sessions'
import { planTitle } from '../utils/audio'

const areas = { wash:'Wash', inventory:'Inventory', care:'Care', upgrades:'Upgrades', audio:'Audio', more:'Wash history' }
const normalize = value => value.toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'')
  .replace(/[^\p{L}\p{N}]+/gu,' ').trim()
const compact = value => normalize(value).replaceAll(' ', '')
const modeName = value => value === 'normal' ? 'Bi-weekly' : 'Deep clean'

function indexGarage(data, mode) {
  const rows = []
  function add(tab, target, label, title, description, options = {}) {
    if (!title) return
    const details = [description].flat(Infinity).filter(Boolean).join(' · ').replace(/\s+/g,' ')
    const source = [areas[tab], label].filter(Boolean).join(' / ')
    rows.push({ tab, target, source, title, details, ...options,
      name: compact(title), text: compact(details), category: compact(source) })
  }
  const step = (tab, target, label, s, washMode) => add(tab, target, label, s.title,
    [s.phase, s.desc, s.tools, s.chems?.map(c => resolveChemLabel(c, data.chemicals))],
    { anchor:s.id, mode:washMode })
  for (const s of data.washSteps.normal) step('wash','steps',s.normalOnly ? 'Bi-weekly' : 'Steps',s,s.normalOnly ? 'normal' : mode)
  for (const s of data.washSteps.maintOnly) step('wash','steps','Deep clean',s,'maint')
  for (const [m, list] of [['normal',SL_NORMAL],['maint',SL_MAINT]]) {
    for (const s of list) add('wash','shortlist',modeName(m)+' shortlist',s.t,s.note,{anchor:s.n,mode:m})
  }
  for (const s of data.interiorDetail?.steps || []) step('wash','interior','Interior',s)
  for (const s of data.engineBay?.steps || []) step('wash','engine','Engine bay',s)
  for (const c of data.chemicals || []) {
    const selected = c.modes?.includes(mode) || c.status === 'inactive' ? mode : c.modes?.[0]
    const label = c.status === 'inactive' ? 'Inactive chemicals' : c.modes?.length === 1 ? modeName(selected)+' chemicals' : 'Chemicals'
    add('inventory','chems',label,c.name,[c.usedOn,c.category,c.tool,c.storageNote,
      c.dilutions?.map(d => [d.context,d.ratio,d.amount,d.note])],{anchor:c.name,mode:selected})
  }
  for (const t of data.tools || []) add('inventory','tools','Tools',t.name,[t.category,t.usedFor,t.qty],{anchor:t.name})
  for (const r of readReminders(data)) add('care','reminders','Reminders',r.name,[r.notes,r.intervalLabel],{anchor:r.id})
  for (const s of data.betweenWash?.steps || []) step('care','between','Between washes',s)
  for (const s of data.seasonalNotes?.seasons || []) add('care','seasonal','Seasonal',s.season,s.notes,{anchor:s.season})
  for (const i of upgradeRecords(data)) add('upgrades','mods',i.phase,i.item,[i.group,i.notes,i.source],{anchor:i.id,phase:i.phase,group:i.group?.trim()})
  for (const p of data.factoryParts?.items || []) add('upgrades','oem','Factory parts',p.component,
    [p.partNumber,p.location,p.replacedBy,p.condition,p.notes],{anchor:p.id || p.component})
  for (const e of loadHistory()) add('more','history','',e.modeLabel,[new Date(e.date).toLocaleDateString(),e.date?.slice(0,10)],{anchor:e.id})

  // Limit the index to saved, user-facing content. No settings, chat, or network calls.
  const audio = readAudioSnapshot().data
  if (!audio) return {rows, hasAudio:false}
  const master = audio.docs.some(d => d.title === planTitle && d.sessions?.length)
  for (const r of audio.rows) {
    if (master && r.k === 'Stages') continue
    const stock = ['Audio gear','Tools','Parts'].includes(r.k)
    const target = stock ? 'Inventory' : r.k === 'Stages' ? 'Install' : r.k
    add('audio',target,r.k,r.t,[r.s,r.n,r.q,r.tasks],{anchor:r.id,kind:stock ? r.k : undefined})
  }
  for (const [title,body] of audio.paths || []) add('audio','Overview','System paths',title,body)
  for (const e of audio.log) add('audio','History','History',e.message,[historyDate(e.at),e.current],{anchor:e.at})
  for (const doc of audio.docs) {
    const link = {doc:doc.title}
    const notes = audio.checks?.[doc.title]?.notes
    const reference = []
    if (notes) reference.push(notes)
    for (const s of doc.sessions || []) add('audio','Library',doc.title,s.title,
      [audio.checks?.[doc.title+' · '+shortTitle(s.title)]?.notes,s.note,s.parts.map(p=>[p.title,p.note,p.phase])],{...link,step:s.title})
    if (doc.type === 'html') {
      const template = document.createElement('template')
      template.innerHTML = doc.text
      template.content.querySelectorAll('style,script,svg,noscript').forEach(el=>el.remove())
      for (const el of template.content.querySelectorAll('.step[id^="step-"]')) {
        add('audio','Library',doc.title,el.querySelector('h2')?.textContent || el.id,el.textContent,{...link,step:el.id})
        el.remove()
      }
      reference.push(template.content.textContent)
    } else {
      for (const block of doc.text.split(/(?=^## )/m)) {
        const [,number,heading] = block.match(/^## (?:(\d+)\.\s*)?(.+)/) || []
        const body = (heading ? block.slice(block.indexOf('\n')+1) : block)
          .replace(/^\s*\|?(?:\s*:?-{3,}:?\s*\|)+\s*:?-*:?\s*$/gm,' ')
          .replace(/!?\[([^\]]+)\]\([^)]+\)/g,'$1')
          .replace(/[*`#|]/g,' ')
        if (heading) add('audio','Library',doc.title,heading,body,{...link,section:number})
        else reference.push(body)
      }
    }
    add('audio','Library','Library',doc.title,reference,link)
  }
  return {rows,hasAudio:true}
}

function rank(row, words, phrase) {
  if (row.target==='Inventory' && stockCode(row.title)?.toLowerCase()===phrase) return -1
  if (row.name === phrase) return 0
  if (row.name.startsWith(phrase)) return 1
  if (row.name.includes(phrase)) return 2
  if (words.every(w=>row.name.includes(w))) return 3
  if (row.text.includes(phrase)) return 4
  return words.every(w=>row.name.includes(w)||row.text.includes(w)||row.category.includes(w)) ? 5 : 6
}

function excerpt(row, words) {
  const text = row.details
  const word = words.find(w=>!row.name.includes(w) && text.toLowerCase().includes(w))
  const start = word ? Math.max(0,text.toLowerCase().indexOf(word)-44) : 0
  return (start ? '…' : '') + text.slice(start,start+150) + (text.length > start+150 ? '…' : '')
}

export default function GarageSearch({data,mode,onChoose,onClose}) {
  const [query, setQuery] = useState('')
  const [area, setArea] = useState('')
  const [limit, setLimit] = useState(20)
  const {rows,hasAudio} = useMemo(()=>indexGarage(data,mode),[data,mode])
  const phrase = compact(query)
  const words = normalize(query).split(' ')
  const matches = phrase ? rows.filter(r=>!area || r.tab===area)
    .map(row=>({row,score:rank(row,words,phrase)})).filter(m=>m.score<6).sort((a,b)=>a.score-b.score || a.row.name.length-b.row.name.length) : []
  return <Modal label="Search Garage" maxWidth={680} onClose={onClose}>
    <div className="garage-search">
      <div className="find-bar">
        <input type="search" aria-label="Search Garage" placeholder="Search Garage" value={query}
          onChange={e=>{setQuery(e.target.value);setLimit(20)}}
          onKeyDown={e=>{if (e.key==='Enter' && !e.nativeEvent.isComposing && matches.length) onChoose(matches[0].row)}} />
        <button onClick={onClose}>Close</button>
      </div>
      <div className="find-bar">
        <select aria-label="Search section" value={area} onChange={e=>{setArea(e.target.value);setLimit(20)}}>
          <option value="">All sections</option>
          {Object.entries(areas).map(([id,label])=><option key={id} value={id}>{label}</option>)}
        </select>
        <span role="status">{phrase ? matches.length+' result'+(matches.length===1?'':'s') : 'On this device'}</span>
      </div>
      {!phrase && <p>Find a product, part number, care reminder, wash step or audio guide.</p>}
      {!hasAudio && (!area || area==='audio') && <p>Open Audio to load your saved build on this device.</p>}
      {phrase && !matches.length && <p>No matches. Try fewer words or a different section.</p>}
      <div className="find-list" key={area+':'+query}>
        {matches.slice(0,limit).map(({row},i)=><button key={i} onClick={()=>onChoose(row)}>
          <small>{row.source}</small>
          <strong>{row.title}</strong>
          {row.details && <span>{excerpt(row,words)}</span>}
        </button>)}
        {matches.length>limit && <button onClick={()=>setLimit(n=>n+20)}>Show more results</button>}
      </div>
    </div>
  </Modal>
}
