import { describe, it, expect, beforeEach, beforeAll, afterEach } from 'vitest'
import { env, SELF, fetchMock } from 'cloudflare:test'

const url = 'https://example.com/api/ask', headers = { Authorization: 'Bearer test-plan-token', 'Content-Type': 'application/json' }
const guide = '# T\n\n## 3. Front seats\n\nIntro.\n\n**Install**\n\n1. New screws, **42 Nm (AIR)**.\n'
const build = {
  format: 'garage-1', release: 'r1', paths: [['Power', 'Battery to VANL1']], log: [{ at: '2026-12-22', message: 'Saved' }],
  rows: [{ id: 'p', k: 'Parts', t: 'Tweeter capacitors', s: 'Check', q: '2', n: 'Parts Express' }],
  docs: [
    { title: 'Install plan', type: 'text', text: '# P\n', sessions: [{ title: 'Session 1 · Left', note: 'Battery off.', parts: [{ doc: 'Teardown guide', s: '3', phase: 'Install', title: 'Seat · Install' }] }] },
    { title: 'Teardown guide', type: 'text', text: guide, figures: { x: '<svg>DRAWING</svg>' } }],
  checks: { 'Install plan · Session 1': { done: {}, notes: 'metal 0.9 mm' } },
}
const seed = async () => {
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS audio_versions (rev INTEGER PRIMARY KEY, data TEXT NOT NULL, saved TEXT DEFAULT CURRENT_TIMESTAMP)').run()
  await env.DB.prepare('DELETE FROM audio_versions').run()
  await env.DB.prepare('INSERT INTO audio_versions(rev,data) VALUES (4,?)').bind(JSON.stringify(build)).run()
}
const post = (messages, h = headers) => SELF.fetch(url, { method: 'POST', headers: h, body: JSON.stringify({ messages }) })
const q = content => [{ role: 'user', content }]
let sent
const claude = (status, reply) => fetchMock.get('https://api.anthropic.com').intercept({ path: '/v1/messages', method: 'POST', body: b => { sent = JSON.parse(b); return true } }).reply(status, JSON.stringify(reply))

beforeAll(() => { fetchMock.activate(); fetchMock.disableNetConnect() })
beforeEach(async () => { sent = null; await seed() })
afterEach(() => fetchMock.assertNoPendingInterceptors())

describe('POST /api/ask', () => {
  it('needs the token and a well formed question, and never calls Claude otherwise', async () => {
    expect((await post(q('hi'), { 'Content-Type': 'application/json' })).status).toBe(401)
    for (const bad of [[], [{ role: 'assistant', content: 'x' }], q(''), q('x'.repeat(2001)), [...q('a'), ...q('b')], [{ role: 'system', content: 'x' }]]) expect((await post(bad)).status).toBe(400)
    expect((await SELF.fetch(url, { headers })).status).toBe(405)
  })
  it('sends the build as context and returns only the visible answer', async () => {
    claude(200, { stop_reason: 'end_turn', usage: { input_tokens: 5 }, content: [{ type: 'thinking', thinking: 'secret' }, { type: 'text', text: '42 Nm [[Teardown guide §3]]' }] })
    const res = await post([...q('Hi'), { role: 'assistant', content: 'Hello' }, ...q('Seat torque?')])
    expect(await res.json()).toMatchObject({ answer: '42 Nm [[Teardown guide §3]]', rev: 4, cut: false })
    const all = sent.system.map(x => x.text).join('\n')
    for (const x of ['42 Nm (AIR)', 'Battery off.', '[ ] Seat · Install (Teardown guide §3, Install)', 'metal 0.9 mm', 'Tweeter capacitors | status: Check', 'Battery to VANL1']) expect(all).toContain(x)
    expect(all).not.toContain('DRAWING')
    expect(sent.tools).toBeUndefined()
    expect(sent.messages.map(m => m.role)).toEqual(['user', 'assistant', 'user'])
  })
  it('does not change the saved build', async () => {
    claude(200, { content: [{ type: 'text', text: 'ok' }] })
    await post(q('Mark the capacitors on hand'))
    const { results } = await env.DB.prepare('SELECT rev,data FROM audio_versions').all()
    expect(results).toEqual([{ rev: 4, data: JSON.stringify(build) }])
  })
  it('explains failures without leaking details', async () => {
    claude(529, { error: { type: 'overloaded_error', message: 'internal' } })
    const busy = await post(q('x')); expect(busy.status).toBe(502); expect((await busy.json()).error).toMatch(/busy/)
    claude(200, { content: [] })
    expect((await (await post(q('x'))).json()).error).toMatch(/No answer/)
    await env.DB.prepare('DELETE FROM audio_versions').run()
    expect((await post(q('x'))).status).toBe(409)
  })
})
