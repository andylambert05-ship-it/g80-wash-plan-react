import { Visit } from './components/Visit'
import { washView } from './utils/records'
import { useMemo, useState, useEffect, useCallback, useRef, Component } from 'react'

class ErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { error: null } }
  static getDerivedStateFromError(error) { return { error } }
  componentDidCatch(error, info) { console.error('Tab error:', error, info) }
  render() {
    if (this.state.error) return (
      <div style={{ padding: 20, color: '#cc1e1e', fontSize: 12 }}>
        <div style={{ fontWeight: 700, marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Error loading tab</div>
        <div style={{ color: '#888', fontWeight: 400 }}>{this.state.error.message}</div>
      </div>
    )
    return this.props.children
  }
}
import './index.css'
import './icons.css'
import './garage.css'
import { useTimer } from './hooks/useTimer'
import { usePullToRefresh } from './hooks/usePullToRefresh'
import { useWakeLock } from './hooks/useWakeLock'
import { getVisibleSteps } from './constants'
import { useWashState } from './hooks/useWashState'
import FloatingTimer from './components/FloatingTimer'
import TabSteps from './components/TabSteps'
import TabChemicals from './components/TabChemicals'
import {
  TabShortList, TabTools, TabInterior, TabEngine, TabBetweenWash, TabSeasonal
} from './components/Tabs'
import TabUpgrades from './components/TabUpgrades'
import TabHistory from './components/TabHistory'
import TabReminders from './components/TabReminders'
import TabSettings from './components/TabSettings'
import GarageSearch from './components/GarageSearch'
import Dashboard from './components/Dashboard'
import AskBuild from './components/AskBuild'
import { Theme } from './components/LibraryDocument'
import TabAudio, { readAudioSnapshot } from './components/TabAudio'
import { AddChemicalForm, AddToolForm } from './components/SyncForm'
import WeatherBanner from './components/WeatherBanner'
import WashDayPicker from './components/WashDayPicker'
import Modal from './components/Modal'
import { fetchFile, flushPending, getPendingOps } from './utils/PlanStore'

// ── 6 top-level tabs with sub-navigation ────────────────────────────────────
const TABS = [
  { id: 'wash', label: 'Wash', icon: 'ti-droplet' },
  { id: 'inventory', label: 'Inventory', icon: 'ti-flask' },
  { id: 'care', label: 'Care', icon: 'ti-calendar-event' },
  { id: 'upgrades', label: 'Upgrades', icon: 'ti-tools' },
  { id: 'audio', label: 'Audio', icon: 'ti-device-speaker' },
  { id: 'more', label: 'More', icon: 'ti-dots' },
]

const SUBTABS = {
  wash: [
    { id: 'steps', label: 'Steps' },
    { id: 'shortlist', label: 'Shortlist' },
    { id: 'interior', label: 'Interior' },
    { id: 'engine', label: 'Engine Bay' },
  ],
  inventory: [
    { id: 'chems', label: 'Chemicals' },
    { id: 'tools', label: 'Tools' },
  ],
  care: [
    { id: 'reminders', label: 'Reminders' },
    { id: 'between', label: 'Between Washes' },
    { id: 'seasonal', label: 'Seasonal' },
  ],
  more: [
    { id: 'history', label: 'History' },
    { id: 'settings', label: 'Settings' },
  ],
}

export default function App() {
  const [rawData, setData] = useState(() => window.__garageWash || null)
  const [error, setError] = useState(null)
  // Tab position is persisted so a reload - including the automatic one after a
  // deploy - puts you back where you were instead of on the landing tab.
  const DEFAULT_SUB = { wash: 'steps', inventory: 'chems', care: 'reminders', more: 'history' }
  const [activeTab, setActiveTab] = useState(() => {
    try { return localStorage.getItem('gwp_tab') || 'home' } catch { return 'home' }
  })
  const [destination, setDestination] = useState(null)
  const [searching, setSearching] = useState(false)
  const [hit, setHit] = useState(null)
  const audioTools = useRef(null)
  const [snapshot, setSnapshot] = useState(readAudioSnapshot)
  const [chat, setChat] = useState([])
  const [asking, setAsking] = useState(false)
  function followSource(source) {
    setAsking(false)
    if (audioTools.current) return audioTools.current.follow(source)
    const kind = ['Audio gear','Parts','Tools'].includes(source.view) ? source.view : null
    navigate('audio', source.doc ? 'Library' : kind ? 'Inventory' : source.view, {...source, kind})
  }
  const [visit, setVisit] = useState(0)
  useEffect(() => {
    function shortcut(e) {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'k' || e.altKey) return
      if (document.querySelector('dialog[open], [role="dialog"]:not([hidden])')) return
      e.preventDefault()
      setSearching(true)
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [])
  const [pages] = useState(() => new Map())
  const [restore, setRestore] = useState(null)
  function navigate(tab, target = null, result = null) {
    page.set('scroll', document.body.scrollTop || window.scrollY)
    const next = tab+'/' + (SUBTABS[tab] ? target || sub[tab] : '')
    const resume = !result && !target && tab !== activeTab
    const subResume = !result && tab === activeTab && target && target !== activeSub
    setRestore(resume || subResume ? pages.get(next)?.get('scroll') ?? null : null)
    if (result && tab !== 'audio') pages.delete(next)
    if (target && tab !== activeTab) pages.get(next)?.delete('scroll')
    setHit(result)
    if (result) setVisit(n => n + 1)
    setDestination(target)
    if (target && SUBTABS[tab]) setSub(prev => ({ ...prev, [tab]: target }))
    setActiveTab(tab)
    document.body.scrollTop = 0
    window.scrollTo(0, 0)
  }
  const [sub, setSub] = useState(() => {
    try { return { ...DEFAULT_SUB, ...JSON.parse(localStorage.getItem('gwp_sub') || '{}') } }
    catch { return DEFAULT_SUB }
  })
  const { mode: savedMode, setMode: saveMode, done, toggleStep, resetSteps, engDone, toggleEng, resetEng, intDone, toggleInt, resetInt } = useWashState()
  const mode = hit?.mode || savedMode
  function setMode(value) {
    setHit(null)
    saveMode(value)
  }
  const data = useMemo(() => washView(rawData), [rawData])
  const [theme, setTheme] = useState(() => localStorage.getItem('gwp_theme') || 'dark')
  const [addForm, setAddForm] = useState(null) // 'chemical' | 'tool'
  const [pendingOps, setPendingOps] = useState(getPendingOps)

  const activeSub = sub[activeTab] || null
  const setActiveSub = (id) => navigate(activeTab, id)
  const pageId = activeTab+'/'+(activeSub || '')
  if (!pages.has(pageId)) pages.set(pageId, new Map())
  const page = pages.get(pageId)
  const panelKey = `${activeTab}-${activeSub || ''}-${visit}`
  useEffect(() => {
    if (!hit) return
    const frame = requestAnimationFrame(() => {
      const match = [...document.querySelectorAll('.tab-panel [data-result]')]
        .find(el => el.dataset.result === String(hit.anchor))
      const guide = hit.doc && document.querySelector('.ag-steps, .ag .garage-doc, .ag iframe')
      const target = match || guide || document.querySelector('.garage h1')
      if (!target) return
      target.tabIndex = -1
      target.focus({ preventScroll: true })
      if (guide && !hit.step && !hit.section) guide.scrollIntoView({ block: 'start' })
      if (match) {
        match.scrollIntoView({ block: match.offsetHeight > innerHeight - 180 ? 'start' : 'center' })
        match.classList.add('search-destination')
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [hit])

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    localStorage.setItem('gwp_theme', theme)
  }, [theme])

  const toggleTheme = () => setTheme(t => t === 'dark' ? 'light' : 'dark')
  const { timer, start: startTimer, stop: stopTimer, extend: extendTimer } = useTimer()

  // Screen Wake Lock — keep phone screen alive while a timer is running
  useWakeLock(!!timer)

  // Pull-to-refresh — re-reads the plan from the Worker
  const refreshData = useCallback(() => {
    return fetchFile()
      .then(({ content }) => { setData(content); setError(null) })
      .catch(err => setError(err.message))
  }, [])
  const pullState = usePullToRefresh(refreshData)

  useEffect(() => {
    try {
      localStorage.setItem('gwp_tab', activeTab)
      localStorage.setItem('gwp_sub', JSON.stringify(sub))
    } catch {}
  }, [activeTab, sub])

  useEffect(() => {
    if (restore == null || hit) return
    const frame = requestAnimationFrame(() => {
      document.body.scrollTop = restore
      if (!document.body.scrollTop) window.scrollTo(0, restore)
    })
    return () => cancelAnimationFrame(frame)
  }, [panelKey, restore, hit])

  // Re-read the plan whenever the app regains focus, so an edit made on another
  // device shows up without a pull-to-refresh. Only touches `data` - unsaved
  // local edits live in their own localStorage cache and are unaffected.
  // Any successful write anywhere in the app updates the view immediately.
  // PlanStore hands us the document it just wrote, so there is nothing to fetch.
  useEffect(() => {
    const onSaved = (e) => { if (e.detail) { setData(e.detail); setError(null) } }
    window.addEventListener('plan-saved', onSaved)
    return () => window.removeEventListener('plan-saved', onSaved)
  }, [])

  useEffect(() => {
    const onVisible = () => { if (!document.hidden) refreshData() }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  }, [refreshData])

  useEffect(() => {
    fetchFile()
      .then(({ content }) => setData(content))
      .catch(err => setError(err.message))
    // Retry any writes queued while offline
    flushPending()
  }, [])

  // Offline write queue indicator
  useEffect(() => {
    const onPending = (e) => setPendingOps(e.detail?.ops ?? getPendingOps())
    window.addEventListener('plan-pending', onPending)
    return () => window.removeEventListener('plan-pending', onPending)
  }, [])

  if (error && !data) return (
    <div className="app">
      <div className="panel" style={{ textAlign: 'center', paddingTop: 48 }}>
        <i className="ti ti-alert-triangle" style={{ fontSize: 32, color: 'var(--red)', marginBottom: 12, display: 'block' }} aria-hidden="true" />
        <div style={{ fontSize: 15, fontWeight: 500, color: 'var(--t1)', marginBottom: 8 }}>Could not load plan</div>
        <div style={{ fontSize: 12, color: 'var(--t3)' }}>{error}</div>
          <button className="add-action" onClick={refreshData}>Try again</button>
      </div>
    </div>
  )

  if (!data) return (
    <div className="app">
      <div className="panel" style={{ textAlign: 'center', paddingTop: 48 }}>
        <div style={{ fontSize: 13, color: 'var(--t3)' }}>Loading wash plan…</div>
      </div>
    </div>
  )

  const { meta } = data

  // Sticky mini-progress — only meaningful on Wash > Steps
  const visibleSteps = getVisibleSteps(data, mode)
  const stepsDone = visibleSteps.filter(s => done.has(s.id)).length
  const stepsPct = visibleSteps.length > 0 ? Math.round((stepsDone / visibleSteps.length) * 100) : 0
  const showMiniProgress = activeTab === 'wash' && activeSub === 'steps' && stepsDone > 0

  // Mode toggle only matters on Wash + Inventory
  const showModeRow = activeTab === 'wash' || (activeTab === 'inventory' && activeSub === 'chems')

  // Contextual + button
  const addAction =
    activeTab === 'inventory' && activeSub === 'chems' ? 'chemical' :
    activeTab === 'inventory' && activeSub === 'tools' ? 'tool' :
    null

  return (
    <div className="app">
      {/* Pull-to-refresh indicator */}
      {(pullState.pulling || pullState.refreshing) && (
        <div className="ptr-indicator" style={{ height: `calc(${pullState.pullDistance}px + env(safe-area-inset-top, 0px))` }}>
          <div className={`ptr-spinner${pullState.refreshing ? ' spinning' : ''}`}>
            {pullState.refreshing ? (
              <i className="ti ti-loader-2" aria-hidden="true" />
            ) : pullState.pullDistance >= 80 ? (
              <i className="ti ti-arrow-down" aria-hidden="true" />
            ) : (
              <i className="ti ti-arrow-down" style={{ opacity: pullState.pullDistance / 80 }} aria-hidden="true" />
            )}
          </div>
          <div className="ptr-text">
            {pullState.refreshing ? 'Updating…' : pullState.pullDistance >= 80 ? 'Release to refresh' : 'Pull to refresh'}
          </div>
        </div>
      )}
      {/* Sticky mini progress — top of viewport on Wash > Steps */}
      {showMiniProgress && (
        <div className="mini-progress">
          <div className="mini-progress-bar" style={{ width: `${stepsPct}%` }} />
        </div>
      )}
      {/* Header */}
      <div className="hdr" style={{ position: 'relative' }}>
        <div className="hdr-top">
          <button className="hdr-left garage-home-link" onClick={() => navigate('home')}
            aria-label="G80 Garage dashboard" aria-current={activeTab === 'home' ? 'page' : undefined}>
            <span className="m-stripe" aria-hidden="true">
              <span className="ms ms1" /><span className="ms ms2" /><span className="ms ms3" />
            </span>
            <strong className="brand">G80 Garage</strong>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 10 12 3l9 7v11h-7v-7h-4v7H3Z" />
            </svg>
          </button>
      <nav className="bottom-nav" role="tablist" aria-label="Primary">
        {TABS.map(tab => {
          const isActive = activeTab === tab.id
          return (
            <button
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              className={`bnav-btn ${isActive ? 'active' : ''}`}
              onClick={() => {
                try { navigator.vibrate && navigator.vibrate(8) } catch (e) {}
                navigate(tab.id)
              }}
            >
              <i className={`ti ${tab.icon}`} aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          )
        })}
      </nav>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button className="theme-toggle" aria-label="Search Garage" title="Search Garage (⌘K or Ctrl+K)" aria-keyshortcuts="Meta+k Control+k" onClick={() => setSearching(true)}>
              <i className="ti ti-search" aria-hidden="true" />
            </button>
            <button className="theme-toggle" onClick={toggleTheme} title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} aria-label="Toggle theme">
              <i className={`ti ${theme === 'dark' ? 'ti-sun' : 'ti-moon'}`} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
      {searching && <GarageSearch data={data} mode={savedMode} onClose={() => setSearching(false)}
        onChoose={result => { setSearching(false); navigate(result.tab, result.target, result) }} />}
      <header className="garage">
        <div className="model" title={meta.car}>G80 &nbsp; / &nbsp; M3 Competition xDrive</div>
        <h1>{{home:'Dashboard', wash:'Wash plan', upgrades:'Upgrades', inventory:'Inventory', care:'Car care', audio:'Audio build', more:activeSub === 'history' ? 'Wash history' : 'Settings'}[activeTab]}</h1>
      </header>
      {showModeRow && (
          <div className="mode-row">
            <button
              className={`mbtn ${mode === 'normal' ? 'normal' : ''}`}
              aria-pressed={mode === 'normal'} onClick={() => setMode('normal')}
            >
              <i className="ti ti-droplet" aria-hidden="true" /> Bi-weekly wash
            </button>
            <button
              className={`mbtn ${mode === 'maint' ? 'maint' : ''}`}
              aria-pressed={mode === 'maint'} onClick={() => setMode('maint')}
            >
              <i className="ti ti-shield-check" aria-hidden="true" /> Deep Clean
            </button>
          </div>
      )}

      {error && <p role="status">Offline wash snapshot · reconnect to refresh.</p>}
      {pendingOps > 0 && (
        <div style={{ padding: '10px 20px 0' }}>
          <button className="pending-pill" onClick={() => flushPending()} title="Tap to retry sync">
            <i className="ti ti-cloud-off" aria-hidden="true" />
            {pendingOps} change{pendingOps !== 1 ? 's' : ''} pending sync — tap to retry
          </button>
        </div>
      )}

      {/* Sub-navigation */}
      {SUBTABS[activeTab] && (
        <div className="subnav">
          {SUBTABS[activeTab].map(st => (
            <button
              key={st.id}
              aria-pressed={activeSub === st.id}
              className={`subnav-btn ${activeSub === st.id ? 'active' : ''}`}
              onClick={() => {
                try { navigator.vibrate && navigator.vibrate(8) } catch (e) {}
                setActiveSub(st.id)
              }}
            >
              {st.label}
            </button>
          ))}
        </div>
      )}

      {addAction && <div className="section-actions">
        <button className="add-action" onClick={() => setAddForm(addAction)}>
          <i className="ti ti-plus" aria-hidden="true" /> Add {addAction}
        </button>
      </div>}

      {/* Panels — keyed div re-triggers fade on every tab/sub change */}
      <Visit.Provider value={page}>
      <div key={panelKey} className="tab-panel">
        {activeTab === 'home' && <ErrorBoundary>
          <Dashboard data={data} mode={mode} steps={visibleSteps} done={done} navigate={navigate} />
        </ErrorBoundary>}
        {activeTab === 'wash' && <WeatherBanner />}
        {activeTab === 'wash' && activeSub === 'steps' && <WashDayPicker />}
        {activeTab === 'wash' && activeSub === 'steps' && (
          <TabSteps
            data={data} mode={mode} done={done} activeId={timer?.activeId}
            onToggle={toggleStep} onReset={resetSteps} onStartTimer={startTimer}
          />
        )}
        {activeTab === 'wash' && activeSub === 'shortlist' && <TabShortList mode={mode} />}
        {activeTab === 'wash' && activeSub === 'interior' && (
          <TabInterior
            data={data} intDone={intDone}
            onToggle={toggleInt} onReset={resetInt} onStartTimer={startTimer}
            chemicals={data.chemicals}
          />
        )}
        {activeTab === 'wash' && activeSub === 'engine' && (
          <TabEngine
            data={data} engDone={engDone}
            onToggle={toggleEng} onReset={resetEng}
            chemicals={data.chemicals}
          />
        )}

        {activeTab === 'inventory' && activeSub === 'chems' && (
          <div className="panel-full">
            <TabChemicals data={data} mode={mode} />
          </div>
        )}
        {activeTab === 'inventory' && activeSub === 'tools' && <TabTools data={data} />}

        {activeTab === 'care' && activeSub === 'reminders' && <ErrorBoundary><TabReminders data={data} /></ErrorBoundary>}
        {activeTab === 'care' && activeSub === 'between' && <TabBetweenWash data={data} />}
        {activeTab === 'care' && activeSub === 'seasonal' && <TabSeasonal data={data} />}

        {activeTab === 'upgrades' && <ErrorBoundary><TabUpgrades hit={hit} initialSection={destination} data={data} /></ErrorBoundary>}

        {activeTab === 'audio' && <ErrorBoundary><TabAudio tools={audioTools} onSnapshot={setSnapshot} hit={hit} initialView={destination} theme={theme} /></ErrorBoundary>}

        {activeTab === 'more' && activeSub === 'history' && <ErrorBoundary><TabHistory fromSearch={!!hit} data={data} mode={mode} done={done} /></ErrorBoundary>}
        {activeTab === 'more' && activeSub === 'settings' && <ErrorBoundary><TabSettings /></ErrorBoundary>}

        {/* Floating add forms */}
        {addForm === 'chemical' && (
          <Modal onClose={() => setAddForm(null)} label="Add chemical">
            <AddChemicalForm data={data} onClose={() => setAddForm(null)} />
          </Modal>
        )}
        {addForm === 'tool' && (
          <Modal onClose={() => setAddForm(null)} label="Add tool">
            <AddToolForm data={data} onClose={() => setAddForm(null)} />
          </Modal>
        )}
      </div>

      </Visit.Provider>

      <ErrorBoundary><Theme.Provider value={theme}>
        <div className="ag global-ask">
          <AskBuild data={snapshot.data} dirty={snapshot.dirty} chat={chat} onChat={setChat}
            open={asking} timerActive={!!timer} onToggle={open => {
              if (open && !audioTools.current) setSnapshot(readAudioSnapshot())
              setAsking(open)
            }}
            loadAudio={() => { setAsking(false); navigate('audio', 'Overview') }}
            sync={() => audioTools.current?.sync() ?? false}
            locate={win => audioTools.current?.locate(win)}
            onOpen={followSource} />
        </div>
      </Theme.Provider></ErrorBoundary>

      {/* Floating timer */}
      {timer && <FloatingTimer timer={timer} onStop={stopTimer} onExtend={extendTimer} />}


      <footer>Wash plan v{meta.version} · Updated {meta.lastUpdated} · Build {__COMMIT__}</footer>
    </div>
  )
}
