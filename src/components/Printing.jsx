import { jobs, active, profile, phase, printFields, printStates, modelsIn, previews } from '../utils/printing'
import { useMemo } from 'react'
import PartPreview from './PartPreview'
import { Empty } from './Visit'
import './printing.css'

export function PrintFields({form,open}) {
  const values = profile(form)
  return <fieldset className="print-fields"><legend>3D printing</legend>
    {printFields.map(key=>{
      const props = {value:values[key],onChange:e=>open({...form,printJob:{...form.printJob,...values,tracked:true,[key]:e.target.value}})}
      return <label key={key}>{key}
        {key==='Material'?<input {...props}/>:<textarea rows={2} {...props}/>}
      </label>
    })}
  </fieldset>
}

export default function Printing({rows,docs,filter,status,search,query,open,quickStatus}) {
  const all = jobs(rows), models = useMemo(()=>modelsIn(docs),[docs])
  const ready = all.filter(row=>phase(row)==='Accepted').length
  const pending = all.filter(active).length
  const visible = all.filter(row=>{
    if (filter==='Active' ? !active(row) : filter && phase(row)!==filter) return false
    return [row.t,row.k,row.q,row.n,phase(row),...Object.values(profile(row))]
      .join(' ').toLowerCase().includes(search.trim().toLowerCase())
  })
  return <div className="printing">
    <article>
      <div className="ag-row"><h2>3D printing</h2><strong>{ready} of {all.length} accepted</strong></div>
      {all.length>0&&<progress value={ready} max={all.length} aria-label="Accepted print groups"/>}
      <p>{pending} active · {all.length-ready-pending} on hold or under review</p>
      <div className="ag-row">
        <button className="ag-primary" onClick={()=>open({id:crypto.randomUUID(),k:'Parts',t:'',n:'',q:'1',s:'Print'})}>Add print</button>
        <span>For existing parts or tools, set inventory status to Print.</span>
      </div>
    </article>
    <div className="ag-row">
      <input type="search" placeholder="Search prints, materials or files" aria-label="Search prints" value={search} onChange={e=>query(e.target.value)}/>
      <select aria-label="Filter prints" value={filter} onChange={e=>status(e.target.value)}>
        <option value="">All groups ({all.length})</option>
        <option value="Active">Active ({pending})</option>
        {[...printStates,'Review','Accepted'].map(s=><option key={s} value={s}>{s} ({all.filter(x=>phase(x)===s).length})</option>)}
      </select>
      {(filter||search)&&<button onClick={()=>{status('');query('')}}>Reset filters</button>}
    </div>
    {!visible.length&&<Empty>{all.length?'No prints match these filters.':'No print groups yet.'}</Empty>}
    {visible.map(row=>{
      const info=profile(row), stage=phase(row), parts=previews(row,models)
      const next={Print:'Printing',Reprint:'Printing',Printing:'Fit check','Fit check':'On hand'}[stage]
      const notes=row.n.trim()
      return <article className="audio-record" key={row.id}>
        <div className="ag-row"><h3>{row.t}</h3><strong>{stage}</strong></div>
        <p>{row.k} · Qty {row.q||'unspecified'} · {info.Material||'Confirm material'}</p>
        <PartPreview parts={parts} title={row.t}/>
        <div className="print-specs">
          <div><small>Files</small>{info.Files||'See notes or add a filename'}</div>
          <div><small>Settings</small>{info.Settings||'Unspecified'}</div>
        </div>
        {notes&&<details><summary>Notes & fit checks</summary><p>{notes}</p></details>}
        <div className="ag-row print-actions">
          {next&&<button className="ag-primary" onClick={()=>quickStatus(row,next)}>
            {stage==='Printing'?'Send to fit check':stage==='Fit check'?'Accept fit':'Start printing'}
          </button>}
          {['Printing','Fit check','Accepted'].includes(stage)&&row.s!=='Installed'&&<button onClick={()=>quickStatus(row,'Reprint')}>Queue reprint</button>}
          {['On hold','Review'].includes(stage)&&<button onClick={()=>quickStatus(row,'Print')}>Queue print</button>}
          <button aria-label={'Edit '+row.t} onClick={()=>open({...row,source:JSON.stringify(row)})}>Edit</button>
        </div>
      </article>
    })}
  </div>
}
