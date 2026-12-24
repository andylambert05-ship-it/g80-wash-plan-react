import { expect, it } from 'vitest'
import { SELF } from 'cloudflare:test'
const h = { Authorization: 'Bearer test-plan-token' }, base = 'https://example.com/api/photos', id = 'aaaaaaaa-1111'
const call = (q = '', method = 'GET', body, headers = h) => SELF.fetch(base + q, { method, headers, body: body && JSON.stringify(body) })
const photo = { session: 'Session 1 · Test', job: 'A job', note: '', taken: '2026-12-24T10:00:00.000Z', image: '/9j/' + 'A'.repeat(900000), small: '/9j/BBBB' }

it('keeps photos private, once each, and tells other devices what was deleted', async () => {
  for (const [q, m, b] of [['', 'GET'], ['?id=' + id, 'GET'], ['?id=' + id, 'PUT', photo], ['?id=' + id, 'DELETE']]) expect((await call(q, m, b, {})).status).toBe(401)
  expect(await (await call()).json()).toEqual({ photos: [], removed: [] })
  expect((await call('?id=' + id, 'PUT', { note: 'x' })).status).toBe(404)
  for (const bad of [{ ...photo, image: 'PHN2Zz4=' }, { ...photo, image: '/9j/<script>' }, { ...photo, taken: 'soon' }, { ...photo, note: 5 }, { ...photo, small: undefined }]) expect((await call('?id=' + id, 'PUT', bad)).status).toBe(400)
  expect((await call('?id=../x', 'PUT', photo)).status).toBe(400)
  expect((await call('?id=' + id, 'PUT', { ...photo, image: '/9j/' + 'A'.repeat(1700000) })).status).toBe(413)
  expect((await call('?id=' + id, 'PUT', photo)).status).toBe(200)
  expect((await call('?id=' + id, 'PUT', { ...photo, session: 'Changed' })).status).toBe(200) // a retry
  expect((await call('?id=' + id, 'PUT', { note: 'Left side' })).status).toBe(200)
  const { photos } = await (await call()).json()
  expect(photos).toHaveLength(1)
  expect(photos[0]).toMatchObject({ id, session: photo.session, note: 'Left side' })
  expect(photos[0].image).toBeUndefined()
  expect((await (await call('?id=' + id)).json()).picture).toBe(photo.image)
  expect((await (await call('?id=' + id + '&size=small')).json()).picture).toBe(photo.small)
  expect((await call('?id=' + id, 'DELETE')).status).toBe(200)
  expect(await (await call()).json()).toEqual({ photos: [], removed: [id] })
  expect((await call('?id=' + id)).status).toBe(404)
  expect((await call('?id=' + id, 'PUT', photo)).status).toBe(410) // an old copy cannot bring it back
})
it('lets the app delete from its own address', async () => {
  const r = await SELF.fetch(base, { method: 'OPTIONS', headers: { Origin: 'https://andylambert05-ship-it.github.io' } })
  expect(r.headers.get('Access-Control-Allow-Methods')).toContain('DELETE')
})
