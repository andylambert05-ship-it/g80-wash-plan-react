import Modal from './Modal'
import { useState, useCallback } from 'react'
import { getBrand, getShortName, CAT_ORDER } from '../constants'
import { EditChemicalForm, SyncStatus } from './SyncForm'
import { getConfig, deleteChemical, toggleChemicalStatus, cycleChemicalMode } from '../utils/PlanStore'

import { parseRatio, calcProduct, volume, recipeFor, formatRatio } from '../utils/dilution'

// ── Calc Modal ───────────────────────────────────────────────────────────────
// Container presets — Andy's actual tooling
const CONTAINER_PRESETS = [
  { label: 'Pressol',    ml: 500,  sub: '500ml' },
  { label: 'Pressol',    ml: 750,  sub: '750ml' },
  { label: 'IK 2',       ml: 1250, sub: 'Foam Pro' },
  { label: 'Marolex 3k', ml: 3000, sub: '3L' },
  { label: 'IK 12',      ml: 6000, sub: 'Foam Pro' },
  { label: 'Bucket',     ml: 15000, sub: '4 gal' },
]

function RecipeDialog({ product, onClose }) {
  const [choice, choose] = useState(product.index)
  const selected = recipeFor(product, choice)
  const multiple = product.dilutions.length > 1
  return (
    <Modal label={product.name + ' applications'} onClose={onClose} maxWidth={460}>
      <div className="calc-modal">
        <div className="calc-header">
          <div className="calc-chem-name">{product.name}</div>
          <button onClick={onClose} className="calc-close" aria-label="Close">
            <i className="ti ti-x" aria-hidden="true" />
          </button>
        </div>
        {!product.dilutions.length && <p>{product.usedOn || "No application recorded."}</p>}
        {multiple && <label className="recipe-picker">Application
          <select value={choice ?? ''} onChange={e => choose(Number(e.target.value))}>
            <option value="" disabled>Choose an application</option>
            {product.dilutions.map((d, i) =>
              <option key={i} value={i}>{d.context || 'Application ' + (i+1)} · {formatRatio(d.ratio)}</option>)}
          </select>
        </label>}
        {selected && <>
          <p className="calc-chem-ctx">{selected.ctx} · <strong className="calc-chem-ratio">{formatRatio(selected.ratio)}</strong></p>
          {selected.amount && <p>{selected.amount}</p>}
          {selected.note && <p className="recipe-note">{selected.note}</p>}
          {selected.action === 'calculate' && <Calculator key={choice} selected={selected} />}
        </>}
      </div>
    </Modal>
  )
}

function Calculator({ selected }) {
  const [containerVal, setContainerVal] = useState('')
  const [unit, setUnit] = useState('ml')
  const [manualMode, setManualMode] = useState(false)
  const [manualRatio, setManualRatio] = useState('')

  const activeRatio = manualMode ? manualRatio : (selected?.ratio || '')
  const parsed = parseRatio(activeRatio)
  const containerMl = containerVal
    ? (unit === 'L' ? parseFloat(containerVal) * 1000 : parseFloat(containerVal))
    : 0
  const result = calcProduct(parsed, containerMl)

  const setPreset = (ml) => {
    if (ml >= 1000 && ml % 1000 === 0) {
      setContainerVal(String(ml / 1000)); setUnit('L')
    } else if (ml >= 1000) {
      setContainerVal((ml / 1000).toFixed(2).replace(/\.?0+$/, '')); setUnit('L')
    } else {
      setContainerVal(String(ml)); setUnit('ml')
    }
  }
  const activePreset = CONTAINER_PRESETS.find(p => p.ml === containerMl)

  // Average ml of product for mix-ratio visualization
  const productAvg = result && result.type !== 'rtu' ? (result.lo + result.hi) / 2 : 0
  const fixed = parsed?.type === 'fixed'
  const total = fixed ? containerMl + productAvg : containerMl
  const productPct = total > 0 ? 100 * productAvg / total : 0
  function changeUnit(next) {
    if (unit === next) return
    if (containerVal) setContainerVal(String(Number((next === 'L' ? containerMl / 1000 : containerMl).toPrecision(12))))
    setUnit(next)
  }

  return (
    <>
        {/* Manual ratio toggle */}
        <button onClick={() => setManualMode(m => !m)} className={`calc-manual-toggle${manualMode ? ' active' : ''}`}>
          <i className={`ti ${manualMode ? 'ti-chevron-up' : 'ti-edit'}`} aria-hidden="true" />
          {manualMode ? 'Hide manual ratio' : 'Use manual ratio'}
        </button>
        {manualMode && (
          <input value={manualRatio} onChange={e => setManualRatio(e.target.value)}
            placeholder="e.g. 1:10, 5%, 400:1"
            className="calc-manual-input" />
        )}

        {/* Container presets */}
        <div className="calc-section-label">{fixed ? 'Starting water volume' : 'Finished volume'}</div>
        <div className="calc-presets">
          {CONTAINER_PRESETS.map(p => (
            <button
              key={p.ml}
              onClick={() => setPreset(p.ml)}
              className={`calc-preset${activePreset?.ml === p.ml ? ' active' : ''}`}
            >
              <span className="calc-preset-main">{p.label}</span>
              <span className="calc-preset-sub">{p.ml >= 1000 ? `${p.ml/1000} L` : `${p.ml} mL`}</span>
            </button>
          ))}
        </div>

        {/* Custom container input */}
        <div className="calc-custom-row">
          <input
            type="number" min="0" step="any" aria-label="Volume" placeholder="Custom amount"
            value={containerVal}
            onChange={e => setContainerVal(e.target.value)}
            className="calc-custom-input"
          />
          <div className="calc-unit-toggle">
            {['ml', 'L'].map(u => (
              <button key={u} onClick={() => changeUnit(u)}
                className={`calc-unit${unit === u ? ' active' : ''}`}>{u === 'ml' ? 'mL' : u}</button>
            ))}
          </div>
        </div>

        {/* Result */}
        {containerMl > 0 && result && result.type !== 'rtu' && (
          <div className="calc-result">
            <div className="calc-result-label">Add product</div>
            <div className="calc-result-value">
              {volume(result.lo, result.hi)}
            </div>
            {fixed && <p>Finished volume {volume(containerMl + result.lo, containerMl + result.hi)}</p>}
            {/* Mix ratio bar */}
            <div className="calc-mix">
              <div className="calc-mix-legend">
                <span><span className="calc-dot calc-dot-product" /> Product</span>
                <span><span className="calc-dot calc-dot-water" /> Water {volume(result.waterLo, result.waterHi)}</span>
              </div>
              <div className="calc-mix-bar">
                <div className="calc-mix-fill" style={{ width: `${productPct}%` }} />
              </div>
            </div>
          </div>
        )}
        {containerMl > 0 && result && result.type === 'rtu' && (
          <div className="calc-result calc-result-rtu">
            <div className="calc-result-label">Ready to use</div>
            <div className="calc-result-rtu-msg">No dilution needed — apply undiluted.</div>
          </div>
        )}
        {containerMl > 0 && !result && (
          <div className="calc-result calc-result-warn">
            <div className="calc-result-warn-msg">
              <i className="ti ti-alert-circle" aria-hidden="true" /> Can't calculate this ratio — try Manual mode.
            </div>
          </div>
        )}
        {!containerMl && parsed && parsed.type !== 'rtu' && (
          <div className="calc-hint">Pick a container or enter custom amount.</div>
        )}
    </>
  )
}

// ── Chem chart ───────────────────────────────────────────────────────────────
function ChemChart({ chemicals, onSelectDil }) {
  const sorted = [...chemicals].sort((a, b) => {
    const ba = getBrand(a.name), bb = getBrand(b.name)
    return ba < bb ? -1 : ba > bb ? 1 : a.name < b.name ? -1 : 1
  })
  let lastBrand = ''
  return (
    <div className="chem-chart">
      <div className="cc-head">
        <div className="cc-cell">Brand</div>
        <div className="cc-cell cc-name">Product</div>
        <div className="cc-cell cc-use">Application</div>
        <div className="cc-cell cc-ratio">Dilution</div>
      </div>
      {sorted.map(c => {
        const brand = getBrand(c.name)
        const showBrand = brand !== lastBrand
        if (showBrand) lastBrand = brand
        const normalOnly = c.modes.length === 1 && c.modes[0] === 'normal'
        const maintOnly = c.modes.length === 1 && c.modes[0] === 'maint'
        const single = c.dilutions.length === 1 ? recipeFor(c, 0) : null
        const ready = c.dilutions.length > 0 && c.dilutions.every((_,i) => recipeFor(c,i).action === 'ready')
        const use = c.dilutions.length > 1 ? c.dilutions.length + " applications" : single?.ctx || c.usedOn
        const label = ready || !c.dilutions.length ? 'Details' : single
          ? (single.action === 'calculate' ? formatRatio(single.ratio) : 'Details') : 'Choose use'
        return (
          <div key={c.name} className="cc-row">
            <div className="cc-cell cc-brand">{showBrand ? brand : ''}</div>
            <div className="cc-cell cc-name">
              {getShortName(c.name)}
              {maintOnly && <span className="cc-pill cc-pm">D</span>}
              {normalOnly && <span className="cc-pill cc-pn">B</span>}
            </div>
            <div className="cc-cell cc-use">{use}</div>
            <div className="cc-cell cc-ratio">
              {ready && <span className="stock-badge">Ready to use</span>}
              <button aria-label={label+' · '+c.name}
                onClick={() => onSelectDil({...c, index: single ? 0 : null})}>{label}</button>
            </div>
          </div>
        )
      })}
    </div>
  )
}

// ── Chem card ─────────────────────────────────────────────────────────────────
function ChemCard({ chem, onSelectDil, onToggleStatus, onCycleMode }) {
  const [editing, setEditing] = useState(false)
  const [confirmDel, setConfirmDel] = useState(false)
  const [delStatus, setDelStatus] = useState(null)
  const [toggling, setToggling] = useState(false)
  const [cycling, setCycling] = useState(false)

  const handleDelete = async () => {
    if (!confirmDel) { setConfirmDel(true); setTimeout(() => setConfirmDel(false), 3000); return }
    const config = getConfig()
    if (!config.token) { setDelStatus({ type: 'notoken' }); return }
    setDelStatus({ type: 'saving' })
    try {
      await deleteChemical(config, chem.name)
      setDelStatus({ type: 'success' })
    } catch (e) {
      setDelStatus({ type: 'error', message: e.message })
    }
  }

  if (editing) return <EditChemicalForm chem={chem} onClose={() => setEditing(false)} />

  return (
    <div className="chem-card" data-result={chem.name}>
      <div className="chem-hd">
        <div>
          <div className="chem-nm">{chem.name}</div>
          <div className="chem-cat">{chem.category}</div>
        </div>
        <div className="garage-actions">
          {/* Mode cycle button — only for active chemicals */}
          {chem.status !== 'inactive' && (
            <button onClick={() => !cycling && onCycleMode(chem.name, setCycling)} title="Cycle wash mode">
              <i className="ti ti-refresh" style={{ fontSize: 13 }} aria-hidden="true" />
              {chem.modes?.includes('normal') && chem.modes?.includes('maint') ? 'Both' : chem.modes?.includes('normal') ? 'Bi-weekly' : 'Deep Clean'}
            </button>
          )}
          {/* Status toggle */}
          <button onClick={() => !toggling && onToggleStatus(chem.name, setToggling)} title={chem.status === 'inactive' ? 'Move to active' : 'Move to library'}
              className={chem.status === 'inactive' ? 'activate' : ''}>
            {toggling ? '...' : chem.status === 'inactive' ? 'Activate' : 'Library'}
          </button>
          <button onClick={() => setEditing(true)} title="Edit">
            <i className="ti ti-pencil" aria-hidden="true" />
          </button>
          <button onClick={handleDelete} title={confirmDel ? 'Confirm delete' : 'Delete'}
              className={confirmDel ? 'confirming' : ''}>
            <i className={`ti ${confirmDel ? 'ti-check' : 'ti-trash'}`} aria-hidden="true" />
          </button>
        </div>
      </div>
      {delStatus && <SyncStatus status={delStatus} />}
      <div className="chem-bd">
        <div className="chem-used">{chem.usedOn}</div>
        {chem.dilutions.map((d, i) => {
          const calculable = recipeFor(chem, i).action === 'calculate'
          return (
            <div key={i} className="dil">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div className="dil-ctx">{d.context}</div>
                {calculable && (
                  <button className="calc-link" onClick={() => onSelectDil({...chem,index:i})}>Calculate</button>
                )}
              </div>
              <div className="dil-ratio">{formatRatio(d.ratio)}</div>
              {d.amount && d.amount !== 'No dilution' && <div className="dil-amt">{d.amount}</div>}
              {d.note && <div className="dil-note">{d.note}</div>}
            </div>
          )
        })}
        {chem.tool && <div className="chem-tool"><i className="ti ti-tool" aria-hidden="true" /> {chem.tool}</div>}
        {chem.shelfLife && <div className="chem-shelf"><i className="ti ti-clock" aria-hidden="true" /><span><strong>Shelf life:</strong> {chem.shelfLife}</span></div>}
        {chem.storageNote && <div className="chem-shelf"><i className="ti ti-alert-circle" aria-hidden="true" /><span>{chem.storageNote}</span></div>}
      </div>
    </div>
  )
}

// ── Main tab ──────────────────────────────────────────────────────────────────
export default function TabChemicals({ data, mode }) {
  const [calcModal, setCalcModal] = useState(null)
  const closeCalculator = useCallback(() => setCalcModal(null), [])
  const [localData, setLocalData] = useState(null) // optimistic UI updates

  const chemicals = (localData || data).chemicals || []

  const handleToggleStatus = async (name, setToggling) => {
    setToggling(true)
    // Optimistic update
    const updated = { ...(localData || data), chemicals: (localData || data).chemicals.map(c => c.name === name ? { ...c, status: c.status === 'active' ? 'inactive' : 'active' } : c) }
    setLocalData(updated)
    const config = getConfig()
    if (config.token) {
      try { await toggleChemicalStatus(config, name) } catch(e) { setLocalData(null) }
    }
    setToggling(false)
  }

  const handleCycleMode = async (name, setCycling) => {
    setCycling(true)
    // Cycle modes optimistically
    const updated = { ...(localData || data), chemicals: (localData || data).chemicals.map(c => {
      if (c.name !== name) return c
      let modes = c.modes || ['normal', 'maint']
      if (modes.includes('normal') && modes.includes('maint')) modes = ['normal']
      else if (modes.includes('normal')) modes = ['maint']
      else modes = ['normal', 'maint']
      return { ...c, modes }
    })}
    setLocalData(updated)
    const config = getConfig()
    if (config.token) {
      try { await cycleChemicalMode(config, name) } catch(e) { setLocalData(null) }
    }
    setCycling(false)
  }

  const active = chemicals.filter(c => c.status !== 'inactive' && c.modes.includes(mode))
  const library = chemicals.filter(c => c.status === 'inactive')
  const sorted = [...active].sort((a, b) => {
    const ai = CAT_ORDER.indexOf(a.category)
    const bi = CAT_ORDER.indexOf(b.category)
    return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi)
  })
  const cats = {}
  sorted.forEach(c => { if (!cats[c.category]) cats[c.category] = []; cats[c.category].push(c) })

  const modeLabel = mode === 'normal' ? 'Bi-weekly wash' : 'Deep Clean'

  return (
    <div className="panel inventory-panel">
      {calcModal && <RecipeDialog product={calcModal} onClose={closeCalculator} />}
      <div className="chem-content">
        <div className="notice info" style={{ marginBottom: 14 }}>
          <i className="ti ti-info-circle" aria-hidden="true" />
          <span><strong>{modeLabel}</strong> · Choose a use or select a ratio to calculate a mix.</span>
        </div>
        <ChemChart chemicals={active} onSelectDil={setCalcModal} />
        <div className="cc-legend">
          <span className="cc-pill cc-pm">D</span> Deep Clean only &nbsp;&nbsp;
          <span className="cc-pill cc-pn">B</span> Bi-weekly only
        </div>
        {Object.entries(cats).map(([cat, chems]) => (
          <div key={cat}>
            <div className="slbl" style={{ marginTop: 12 }}>{cat}</div>
            {chems.map(c => <ChemCard key={c.name} chem={c} onSelectDil={setCalcModal} onToggleStatus={handleToggleStatus} onCycleMode={handleCycleMode} />)}
          </div>
        ))}
      </div>

      {/* Library — inactive chemicals */}
      {library.length > 0 && (
        <div style={{ marginTop: 24 }}>
          <div className="slbl" style={{ marginBottom: 8 }}>Inactive chemicals</div>
          <div className="notice info" style={{ marginBottom: 12 }}>
            <i className="ti ti-archive" aria-hidden="true" />
            <span>{library.length} chemical{library.length !== 1 ? 's' : ''} in library. Tap <strong>Activate</strong> to add to an active wash.</span>
          </div>
          {library.map(c => (
            <ChemCard key={c.name} chem={c} onSelectDil={setCalcModal} onToggleStatus={handleToggleStatus} onCycleMode={handleCycleMode} />
          ))}
        </div>
      )}
    </div>
  )
}
