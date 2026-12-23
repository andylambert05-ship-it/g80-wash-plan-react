import { expect, it } from 'vitest'
import { SELF } from 'cloudflare:test'
const h = { Authorization: 'Bearer test-plan-token' }, base = 'https://example.com/api/'
const put = (body, headers = h) => SELF.fetch(base + 'pack', { method: 'PUT', headers, body: typeof body === 'string' ? body : JSON.stringify(body) })
const get = async (q = '') => (await SELF.fetch(base + 'pack' + q, { headers: h })).json()
const make = (release, text = 'x') => ({ format: 'garage-docs-3', release, summary: 'What changed', docs: [{ title: 'Guide', type: 'text', text }] })

it('holds packs for approval, privately', async () => {
  expect((await SELF.fetch(base + 'pack')).status).toBe(401)
  expect((await put(make('r1'), {})).status).toBe(401)
  expect(await get()).toEqual({ pack: null })
  for (const bad of ['nope', { format: 'garage-1' }, { ...make('r1'), docs: [] }, { ...make('r1'), docs: [{ title: 'Guide', text: '' }] }, make(' ')]) expect((await put(bad)).status).toBe(400)
  expect((await put(make('r1'))).status).toBe(200)
  expect(await (await put(make('r1'))).json()).toMatchObject({ id: 1 }) // sent twice, stored once
  expect((await put(make('r1', 'different'))).status).toBe(409)
  await put(make('r2'))
  const { pack } = await get()
  expect(pack).toMatchObject({ id: 2, release: 'r2', summary: 'What changed' })
  expect(pack.data).toBeUndefined()
  expect(await get('?id=1')).toEqual(make('r1'))
  expect((await SELF.fetch(base + 'pack?id=9', { headers: h })).status).toBe(404)
})
