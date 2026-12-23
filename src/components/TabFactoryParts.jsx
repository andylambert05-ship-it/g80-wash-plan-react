import Modal from './Modal'
import { localDay } from '../utils/records'
import { useState } from 'react'
import { SyncStatus } from './SyncForm'
import { getConfig, addFactoryPart, editFactoryPart, deleteFactoryPart } from '../utils/PlanStore'

const CONDITIONS = ['Mint', 'Excellent', 'Good', 'Fair', 'Damaged']
const CONDITION_COLORS = {
  'Mint': 'var(--accent)', 'Excellent': 'var(--accent)', 'Good': '#0066b1',
  'Fair': '#c8860a', 'Damaged': '#cc1e1e'
}

export default function TabFactoryParts({ data }) {
  const [editing, setEditing] = useState(null)
  const [showForm, setShowForm] = useState(false)

  const factoryParts = data.factoryParts || { note: '', items: [] }
  const items = factoryParts.items || []

  // Group by replacement mod (so you can see "these parts came off when I did X")
  const byMod = {}
  const order = []
  items.forEach(p => {
    const key = p.replacedBy || 'Stored — not yet replaced'
    if (!byMod[key]) { byMod[key] = []; order.push(key) }
    byMod[key].push(p)
  })

  return (
    <div>
      {factoryParts.note && (
        <div className="notice info" style={{ borderLeftColor: '#0066b1' }}>
          <i className="ti ti-archive" aria-hidden="true" />
          <span>{factoryParts.note}</span>
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '14px 0 10px' }}>
        <div style={{ fontSize: 13, color: 'var(--t3)', fontWeight: 700 }}>
          {items.length} part{items.length !== 1 ? 's' : ''} tracked
        </div>
        <button className="add-action" onClick={() => setShowForm(true)}>
          <i className="ti ti-plus" style={{ fontSize: 12 }} aria-hidden="true" /> Log part
        </button>
      </div>

      {items.length === 0 && (
        <div style={{ padding: 24, textAlign: 'center', color: 'var(--t3)', fontSize: 12, border: '1px dashed var(--bd2)', background: 'var(--card)' }}>
          <i className="ti ti-archive" style={{ fontSize: 28, display: 'block', width: '1em', margin: '0 auto 8px', opacity: 0.4 }} aria-hidden="true" />
          No factory parts logged yet. When you remove an OEM component, log it here so you know where to find it for reinstall.
        </div>
      )}

      {order.map(modName => (
        <div key={modName} style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--t2)', padding: '8px 0', borderBottom: '1px solid var(--bd)', marginBottom: 8 }}>
            <i className="ti ti-arrow-right" style={{ fontSize: 13, marginRight: 6 }} aria-hidden="true" />
            {modName}
          </div>
          {byMod[modName].map(part => (
            <PartCard key={part.id} part={part} onEdit={() => setEditing(part)} />
          ))}
        </div>
      ))}

      {showForm && <FactoryPartForm onClose={() => setShowForm(false)} />}
      {editing && <FactoryPartForm part={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

function PartCard({ part, onEdit }) {
  return (
    <div data-result={part.id || part.component} style={{ background: 'var(--card)', border: '1px solid var(--bd)', borderRadius: 12, padding: 12, marginBottom: 6 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 6 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--t1)', lineHeight: 1.3 }}>{part.component}</div>
        <button className="gbtn small" onClick={onEdit} style={{ flexShrink: 0 }}>Edit</button>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6, fontSize: 13, color: 'var(--t2)' }}>
        <i className="ti ti-map-pin" style={{ fontSize: 12, color: '#0066b1' }} aria-hidden="true" />
        <span style={{ fontWeight: 500 }}>{part.location}</span>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, fontSize: 13, color: 'var(--t3)', fontWeight: 700, marginBottom: part.notes ? 8 : 0 }}>
        {part.partNumber && <span style={{ background: 'var(--card2)', padding: '2px 6px', border: '1px solid var(--bd2)' }}>P/N {part.partNumber}</span>}
        {part.condition && <span style={{ background: 'var(--card2)', padding: '2px 6px', border: '1px solid var(--bd2)', color: CONDITION_COLORS[part.condition] || 'var(--t3)' }}>{part.condition}</span>}
        {part.removedDate && <span style={{ background: 'var(--card2)', padding: '2px 6px', border: '1px solid var(--bd2)' }}>Removed {part.removedDate}</span>}
        {part.hardware && <span style={{ background: 'var(--card2)', padding: '2px 6px', border: '1px solid var(--bd2)' }}><i className="ti ti-screw-driver" style={{ fontSize: 13, marginRight: 3 }} />HW saved</span>}
      </div>

      {part.notes && (
        <div style={{ fontSize: 13, color: 'var(--t2)', fontWeight: 400, lineHeight: 1.45, marginTop: 6, paddingTop: 6, borderTop: '1px solid var(--bd)' }}>
          {part.notes}
        </div>
      )}
    </div>
  )
}

function FactoryPartForm({ part, onClose }) {
  const isEdit = !!part
  const [form, setForm] = useState(part || {
    component: '', location: '', partNumber: '', condition: 'Excellent',
    removedDate: localDay(),
    replacedBy: '', hardware: true, notes: ''
  })
  const [syncStatus, setSyncStatus] = useState({ status: 'idle', message: '' })
  const [confirmDelete, setConfirmDelete] = useState(false)

  const f = (k, v) => setForm({ ...form, [k]: v })

  const sync = async (action, label) => {
    const config = getConfig()
    if (!config.token) {
      setSyncStatus({ status: 'error', message: 'No plan token — check Settings.' }); return
    }
    setSyncStatus({ status: 'syncing', message: 'Syncing…' })
    try {
      await action(config)
      setSyncStatus({ status: 'success', message: `${label} — refresh in ~10s` })
      try { navigator.vibrate && navigator.vibrate(20) } catch (e) {}
      setTimeout(onClose, 1200)
    } catch (e) {
      setSyncStatus({ status: 'error', message: e.message })
    }
  }

  const save = () => {
    if (!form.component.trim() || !form.location.trim()) {
      setSyncStatus({ status: 'error', message: 'Component name and location required' }); return
    }
    const payload = {
      ...form,
      id: form.id || 'fp-' + Date.now(),
      component: form.component.trim(),
      location: form.location.trim(),
    }
    sync(
      (config) => isEdit ? editFactoryPart(config, payload) : addFactoryPart(config, payload),
      isEdit ? 'Saved' : 'Added'
    )
  }

  const remove = () => {
    sync((config) => deleteFactoryPart(config, form.id), 'Removed')
  }

  const inp = (label, key, props = {}) => (
    <div style={{ marginBottom: 10 }}>
      <label style={{ fontSize: 13, fontWeight: 700, color: 'var(--t3)', display: 'block', marginBottom: 4 }}>{label}</label>
      <input value={form[key] || ''} onChange={e => f(key, e.target.value)} {...props}
        style={{ width: '100%', background: 'var(--card2)', border: '1px solid var(--bd2)', color: 'var(--t1)', padding: '7px 10px', fontSize: 12, outline: 'none' }} />
    </div>
  )

  return (
    <Modal label="Factory part" onClose={onClose}>
          <div style={{ maxWidth: 600, margin: '0 auto', background: 'var(--card)', border: '1px solid var(--bd2)', borderRadius: 14, padding: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--t1)' }}>
            <i className="ti ti-archive" style={{ marginRight: 6, color: 'var(--accent)' }} aria-hidden="true" />
            {isEdit ? 'Edit factory part' : 'Log factory part'}
          </div>
          <button onClick={onClose} style={{ background: 'transparent', border: 'none', color: 'var(--t3)', cursor: 'pointer', fontSize: 18 }}>×</button>
        </div>

        {inp('Component *', 'component', { placeholder: 'e.g. OEM front kidney grilles (pair)' })}
        {inp('Storage location *', 'location', { placeholder: 'e.g. Garage — Top shelf, Bin 3' })}
        {inp('Replaced by / mod', 'replacedBy', { placeholder: 'e.g. Vorsteiner ABS grilles' })}
        {inp('Part number', 'partNumber', { placeholder: 'e.g. 51138072085' })}

        <div style={{ marginBottom: 10 }}>
          <label style={{ fontSize: 13, fontWeight: 700, color: 'var(--t3)', display: 'block', marginBottom: 4 }}>Condition</label>
          <select value={form.condition} onChange={e => f('condition', e.target.value)}
            style={{ width: '100%', background: 'var(--card2)', border: '1px solid var(--bd2)', color: 'var(--t1)', padding: '7px 10px', fontSize: 12 }}>
            {CONDITIONS.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>

        {inp('Removed date', 'removedDate', { type: 'date' })}

        <div style={{ marginBottom: 10 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, color: 'var(--t2)' }}>
            <input type="checkbox" checked={form.hardware} onChange={e => f('hardware', e.target.checked)} style={{ width: 16, height: 16 }} />
            Original hardware bagged & labeled
          </label>
        </div>

        <div style={{ marginBottom: 14 }}>
          <label style={{ fontSize: 13, fontWeight: 700, color: 'var(--t3)', display: 'block', marginBottom: 4 }}>Notes</label>
          <textarea value={form.notes || ''} onChange={e => f('notes', e.target.value)}
            placeholder="e.g. Removed 2 clips broke — replacements in same bin. Reinstall: bumper-off recommended."
            rows={3}
            style={{ width: '100%', background: 'var(--card2)', border: '1px solid var(--bd2)', color: 'var(--t1)', padding: '7px 10px', fontSize: 12, outline: 'none', resize: 'vertical' }} />
        </div>

        <SyncStatus status={syncStatus} />

        <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
          <button className="gbtn primary" onClick={save} disabled={syncStatus.status === 'syncing'} style={{ flex: 1 }}>
            {isEdit ? 'Save changes' : 'Add part'}
          </button>
          <button className="gbtn" onClick={onClose}>
            Cancel
          </button>
        </div>

        {isEdit && (
          <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--bd)' }}>
            {!confirmDelete ? (
              <button className="gbtn danger" onClick={() => setConfirmDelete(true)}>Remove from log</button>
            ) : (
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="gbtn danger solid" onClick={remove} style={{ flex: 1 }}>Confirm remove</button>
                <button className="gbtn" onClick={() => setConfirmDelete(false)}>Cancel</button>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  )
}
