// Plan storage via the m3care Cloudflare Worker (D1-backed).
//
// Plan reads and writes go through the m3care Worker, which owns the D1 binding.
// (Historical note: this replaced a GitHub Contents API layer that base64-encoded the
// whole plan on every save, which silently corrupted it (asymmetric atob/btoa
// doubled every non-ASCII char per round-trip), capped out at GitHub's 1 MiB
// inline limit, needed SHA-conflict retries, and triggered a full CI deploy per
// checkbox. None of that applies here: the Worker holds the D1 binding, the
// browser just sends JSON, and reads are consistent immediately after write.
//
// Export names were kept stable during that migration so no component changed.

import { localDay } from './records.js'

const API = 'https://m3care-anthropic-proxy.andy-lambert05.workers.dev/api/plan'
const TOKEN_KEY = 'gwp_plan_token'
const CACHE_PLAN_KEY = 'gwp_plan_cache'   // last-good server copy { content, sha, ts }
const PENDING_KEY = 'gwp_plan_pending'    // unsynced local edits   { data, ops, ts }

function loadJSON(key) {
  try { return JSON.parse(localStorage.getItem(key) || 'null') } catch { return null }
}
function saveJSON(key, val) {
  try {
    const raw = JSON.stringify(val)
    localStorage.setItem(key, raw)
    return localStorage.getItem(key) === raw
  } catch { return false }
}

// ── Config ───────────────────────────────────────────────────────────────────

export function getConfig() {
  let token = ''
  try { token = localStorage.getItem(TOKEN_KEY) || '' } catch {}
  return { token }
}

export function saveConfig(config) {
  const failed = []
  try {
    localStorage.setItem(TOKEN_KEY, config.token || '')
    if (localStorage.getItem(TOKEN_KEY) !== (config.token || '')) {
      failed.push({ key: TOKEN_KEY, reason: 'Value did not persist (write-read mismatch)' })
    }
  } catch (e) {
    failed.push({ key: TOKEN_KEY, reason: e.message || 'Storage write failed' })
  }
  return { ok: failed.length === 0, failed }
}

function hasPlanToken() {
  try { return !!localStorage.getItem(TOKEN_KEY) } catch { return false }
}


export async function testConnection(token) {
  const res = await fetch(API, { headers: { Authorization: `Bearer ${token || ''}` } })
  if (!res.ok) throw new Error(`Worker returned ${res.status}`)
  const body = await res.json()
  if (!body.data) throw new Error('Worker returned no plan data')
  return 'connected'
}

// ── Core read / write ────────────────────────────────────────────────────────
//
// Offline behaviour: every successful read caches the plan locally, so a read
// with no network falls back to the last-good copy instead of erroring. Writes
// that fail at the network level are queued (latest full document wins, since
// each queued mutation builds on the previous one) and flushed automatically
// when connectivity returns.

let lastReadFailed = false
let cacheFailed = false
let blockedCopy = null
function hasConflict(pending) {
  return !!pending && (pending.conflict || (blockedCopy && unchanged(blockedCopy)))
}
function cachePlan(content, sha) {
  cacheFailed = !saveJSON(CACHE_PLAN_KEY, {content, sha, ts:Date.now()})
  reportWash(false)
}
export function washDeviceState() {
  const pending = loadJSON(PENDING_KEY), cache = loadJSON(CACHE_PLAN_KEY)
  const plan = pending?.data || cache?.content
  return {conflict:!!hasConflict(pending), cacheFailed, available: !cacheFailed && !!plan?.washSteps && Array.isArray(plan.chemicals), pending:pending?.ops || 0,
    last:cache?.ts, failed:lastReadFailed}
}
function reportWash(failed) {
  lastReadFailed = failed
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('garage-wash-status'))
}

// One transaction at a time across tabs where Web Locks are available.
let tail = Promise.resolve()
function exclusive(task) {
  if (globalThis.navigator?.locks?.request) return navigator.locks.request(PENDING_KEY, task)
  const next = tail.then(task)
  tail = next.catch(() => {})
  return next
}

async function remotePlan() {
  const res = await fetch(API, {cache:'no-store'})
  if (!res.ok) throw new Error('Plan read failed ('+res.status+')')
  const {data,updated_at:sha} = await res.json()
  if (!data || !sha) throw new Error('Missing plan or revision')
  return {content:data, sha}
}

async function readPlan() {
  const pending = loadJSON(PENDING_KEY)
  if (pending) return {content:pending.data, sha:pending.sha, offline:true}
  try {
    const plan = await remotePlan()
    cachePlan(plan.content, plan.sha)
    return plan
  } catch (e) {
    reportWash(true)
    const cached = loadJSON(CACHE_PLAN_KEY)
    if (!cached) throw e
    return {content:cached.content, sha:cached.sha, offline:true}
  }
}

export function fetchFile() {
  return exclusive(async () => {
    if (getPendingOps() && await flushLocked()) {
      const cache = loadJSON(CACHE_PLAN_KEY)
      if (cache) return {content:cache.content, sha:cache.sha}
    }
    return readPlan()
  })
}

async function writeFile(config, content, sha) {
  const { token } = config && config.token ? config : getConfig()
  let res
  try {
    res = await fetch(API, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'If-Match': sha,
      },
      body: JSON.stringify({ data: content }),
    })
  } catch (e) {
    // fetch() itself threw — no connectivity. Flag it so mutate() can queue
    // instead of surfacing an error. Server rejections (4xx/5xx) fall through
    // below and still throw normally.
    const err = new Error('No connection')
    err.network = true
    throw err
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    const failure = new Error(err.error || `Plan write failed (${res.status})`)
    failure.status = res.status
    throw failure
  }
  return res.json()
}

// ── Offline write queue ──────────────────────────────────────────────────────

export function getPendingOps() {
  return loadJSON(PENDING_KEY)?.ops || 0
}

function notifyPending() {
  try { window.dispatchEvent(new CustomEvent('plan-pending', { detail: { ops: getPendingOps() } })) } catch {}
}

function publish(data) {
  notifyPending()
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('plan-saved', {detail:data}))
}

function queuePending(data, sha, previous) {
  const entry = {data, sha, ops:(previous?.ops || 0)+1, ts:Date.now(), id:crypto.randomUUID()}
  if (!saveJSON(PENDING_KEY, entry)) {
    throw new Error('Change not saved. Free device storage or reconnect and try again.')
  }
  publish(data)
  return 'queued'
}

function unchanged(pending) {
  return JSON.stringify(loadJSON(PENDING_KEY)) === JSON.stringify(pending)
}

function conflict(pending) {
  if (unchanged(pending)) {
    blockedCopy = pending
    saveJSON(PENDING_KEY, {...pending, conflict:true})
  }
  notifyPending()
  return false
}

function finish(pending, data, sha) {
  if (!unchanged(pending)) return false
  cachePlan(data, sha)
  if (pending) {
    if (cacheFailed) return false
    localStorage.removeItem(PENDING_KEY)
    if (loadJSON(PENDING_KEY)) return false
  }
  blockedCopy = null
  publish(data)
  return true
}

async function flushLocked() {
  const pending = loadJSON(PENDING_KEY)
  if (!pending || !getConfig().token || hasConflict(pending)) return false
  try {
    // A previous PUT may have succeeded without its response reaching this device.
    const remote = await remotePlan()
    if (!unchanged(pending)) return false
    if (JSON.stringify(remote.content) === JSON.stringify(pending.data))
      return finish(pending, pending.data, remote.sha)
    if (!pending.sha || pending.sha !== remote.sha) return conflict(pending)
    const saved = await writeFile(getConfig(), pending.data, pending.sha)
    return finish(pending, pending.data, saved.updated_at)
  } catch (error) {
    if (error.status === 412) return conflict(pending)
    reportWash(true)
    return false
  }
}

export function flushPending() {
  return exclusive(flushLocked)
}

// Only switch to the server copy after the user backs up this exact revision.
export function pendingBackup() {
  return loadJSON(PENDING_KEY)
}

export function useServerCopy(backup) {
  return exclusive(async () => {
    if (!hasConflict(backup) || !unchanged(backup)) return false
    const remote = await remotePlan()
    return finish(backup, remote.content, remote.sha)
  })
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { flushPending() })
}

function mutate(config, fn) {
  return exclusive(async () => {
    const pending = loadJSON(PENDING_KEY)
    if (hasConflict(pending)) throw new Error('Resolve the wash sync conflict in Offline access first.')
    const {content, sha} = await readPlan()
    if (!sha) throw new Error('No saved revision. Reconnect and refresh before editing.')
    const result = await fn(content)
    if (result === false || result === null) return false
    const final = result && typeof result === 'object' ? result : content
    if (!unchanged(pending)) throw new Error('Plan changed in another tab. Refresh and retry.')
    if (pending) {
      queuePending(final, sha, pending)
      return await flushLocked() || 'queued'
    }
    try {
      const saved = await writeFile(config, final, sha)
      if (!finish(null, final, saved.updated_at)) throw new Error('Another tab has pending changes. Refresh to review.')
      return true
    } catch (e) {
      if (!e.network) throw e
      if (!unchanged(null)) throw new Error('Another tab has pending changes. Refresh and retry.')
      return queuePending(final, sha, null)
    }
  })
}

// ── Upgrades ─────────────────────────────────────────────────────────────────

export async function addUpgrade(config, upgrade) {
  return mutate(config, content => {
    const items = content.upgrades?.items || []
    const nums = items.map(i => Number(i.priority) || 0)
    const samePhase = items.filter(i => i.phase === upgrade.phase).map(i => Number(i.priority) || 0)
    const after = samePhase.length ? Math.max(...samePhase) : (nums.length ? Math.max(...nums) : 0)
    const next = nums.filter(p => p > after).sort((a, b) => a - b)[0]
    upgrade.priority = next === undefined ? after + 1 : (after + next) / 2

    const lastOfPhase = items.map(i => i.phase).lastIndexOf(upgrade.phase)
    if (lastOfPhase === -1) items.push(upgrade)
    else items.splice(lastOfPhase + 1, 0, upgrade)
    content.upgrades.items = items
  })
}

export async function deleteUpgrade(config, id) {
  return mutate(config, content => {
    content.upgrades.items = content.upgrades.items.filter(u => u.id !== id)
  })
}

export async function bulkSetUpgradesDone(config, idDoneMap, idEditMap = {}) {
  return mutate(config, content => {
    const deletedIds = Object.keys(idEditMap).filter(id => idEditMap[id]?._deleted)
    if (deletedIds.length) {
      content.upgrades.items = content.upgrades.items.filter(u => !deletedIds.includes(u.id))
    }
    content.upgrades.items = content.upgrades.items.map(u => {
      const edit = idEditMap[u.id]
      if (!edit || edit._deleted) return u
      const { _deleted, ...fields } = edit
      return { ...u, ...fields }
    })
    let changed = 0
    content.upgrades.items = content.upgrades.items.map(u => {
      if (!(u.id in idDoneMap)) return u
      if (u.done === idDoneMap[u.id]) return u
      changed++
      return { ...u, done: idDoneMap[u.id], completedDate: idDoneMap[u.id] ? localDay() : null }
    })
    if (changed + Object.keys(idEditMap).length === 0) return false
  })
}

// ── Chemicals ────────────────────────────────────────────────────────────────

export async function addChemical(config, chem) {
  return mutate(config, content => {
    content.chemicals = content.chemicals || []
    if (!chem.id) {
      chem = { id: chem.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), ...chem }
    }
    content.chemicals.push(chem)
  })
}

export async function editChemical(config, updated) {
  return mutate(config, content => {
    content.chemicals = content.chemicals.map(c => c.id === updated.id ? updated : c)
  })
}

export async function deleteChemical(config, nameOrId) {
  return mutate(config, content => {
    content.chemicals = content.chemicals.filter(c => c.id !== nameOrId && c.name !== nameOrId)
  })
}

export async function toggleChemicalStatus(config, nameOrId) {
  return mutate(config, content => {
    content.chemicals = content.chemicals.map(c => {
      if (c.id !== nameOrId && c.name !== nameOrId) return c
      return { ...c, status: c.status === 'inactive' ? 'active' : 'inactive' }
    })
  })
}

export async function cycleChemicalMode(config, nameOrId) {
  return mutate(config, content => {
    content.chemicals = content.chemicals.map(c => {
      if (c.id !== nameOrId && c.name !== nameOrId) return c
      let modes = c.modes || ['normal', 'maint']
      if (modes.includes('normal') && modes.includes('maint')) modes = ['normal']
      else if (modes.includes('normal')) modes = ['maint']
      else modes = ['normal', 'maint']
      return { ...c, modes }
    })
  })
}

// ── Tools ────────────────────────────────────────────────────────────────────

export async function addTool(config, tool) {
  return mutate(config, content => { content.tools = content.tools || []; content.tools.push(tool) })
}

export function setToolStatus(config, tool, status) {
  return mutate(config, content => {
    const matches = content.tools.filter(t => tool.id ? t.id === tool.id : t.name === tool.name)
    if (matches.length !== 1 || (matches[0].status || '') !== (tool.status || '')) {
      throw new Error('Tool changed. Refresh and check the current status.')
    }
    if (status) matches[0].status = status
    else delete matches[0].status
  })
}

export async function editTool(config, updated, originalName) {
  return mutate(config, content => {
    content.tools = content.tools.map(t => t.name === originalName ? { ...t, ...updated } : t)
  })
}

export async function deleteTool(config, name) {
  return mutate(config, content => { content.tools = content.tools.filter(t => t.name !== name) })
}

// ── Reminders ────────────────────────────────────────────────────────────────

export async function addReminder(config, reminder) {
  return mutate(config, content => { content.reminders = content.reminders || []; content.reminders.push(reminder) })
}

export async function editReminder(config, updated) {
  return mutate(config, content => {
    content.reminders = content.reminders.map(r => r.id === updated.id ? updated : r)
  })
}

export async function deleteReminder(config, id) {
  return mutate(config, content => { content.reminders = content.reminders.filter(r => r.id !== id) })
}

// ── Factory parts ────────────────────────────────────────────────────────────

export async function addFactoryPart(config, part) {
  return mutate(config, content => {
    if (!content.factoryParts) content.factoryParts = { note: '', items: [] }
    if (!content.factoryParts.items) content.factoryParts.items = []
    content.factoryParts.items.push(part)
  })
}

export async function editFactoryPart(config, part) {
  return mutate(config, content => {
    if (!content.factoryParts?.items) throw new Error('factoryParts not found')
    content.factoryParts.items = content.factoryParts.items.map(p => p.id === part.id ? part : p)
  })
}

export async function deleteFactoryPart(config, id) {
  return mutate(config, content => {
    if (!content.factoryParts?.items) throw new Error('factoryParts not found')
    content.factoryParts.items = content.factoryParts.items.filter(p => p.id !== id)
  })
}
