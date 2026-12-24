// Build photos. Private: every request needs the plan token.
// GET    /api/photos                    -> details of every photo, without pictures
// GET    /api/photos?id=<id>            -> the picture, as base64 JPEG text (&size=small for the thumbnail)
// PUT    /api/photos?id=<id>            -> add a photo { session, job, note, taken, image, small }, or change its { note }
// DELETE /api/photos?id=<id>            -> remove it. The id stays, so other devices remove their copy too.
// Pictures are stored as base64 text: D1 hands text back untouched, which keeps each request cheap.
const LIMIT = 1500000, SMALL = 120000
const jpeg = (x, max) => typeof x === 'string' && x.length <= max && x.startsWith('/9j/') && /^[A-Za-z0-9+/]+={0,2}$/.test(x)
const words = (x, max) => typeof x === 'string' && x.length <= max

export async function photos(request, env, json) {
  const send = (data, status = 200) => json(request, data, status, { 'Cache-Control': 'private, no-store' })
  if (!env.PLAN_TOKEN || request.headers.get('Authorization') !== 'Bearer ' + env.PLAN_TOKEN) return send({ error: 'Unauthorized' }, 401)
  if (!['GET', 'PUT', 'DELETE'].includes(request.method)) return send({ error: 'Method not allowed' }, 405)
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS build_photos (id TEXT PRIMARY KEY, session TEXT NOT NULL, job TEXT NOT NULL, note TEXT NOT NULL, taken TEXT NOT NULL, saved TEXT NOT NULL, image TEXT, small TEXT, removed TEXT)').run()
  const query = new URL(request.url).searchParams, id = query.get('id')
  if (request.method === 'GET' && id === null) {
    const { results } = await env.DB.prepare('SELECT id,session,job,note,taken,saved,removed FROM build_photos ORDER BY taken').all()
    return send({ photos: results.filter(x => !x.removed).map(({ removed, ...x }) => x), removed: results.filter(x => x.removed).map(x => x.id) })
  }
  if (!/^[a-z0-9-]{8,64}$/i.test(id || '')) return send({ error: 'Not a photo id' }, 400)
  if (request.method === 'GET') {
    const row = await env.DB.prepare(`SELECT ${query.get('size') === 'small' ? 'small' : 'image'} AS picture FROM build_photos WHERE id=? AND removed IS NULL`).bind(id).first()
    return row ? send({ picture: row.picture }) : send({ error: 'Not found' }, 404)
  }
  if (request.method === 'DELETE') {
    await env.DB.prepare('UPDATE build_photos SET removed=?, image=NULL, small=NULL WHERE id=? AND removed IS NULL').bind(new Date().toISOString(), id).run()
    return send({ ok: true })
  }
  const text = await request.text()
  if (text.length > LIMIT + SMALL + 10000) return send({ error: 'Photo is too large' }, 413)
  let p
  try { p = JSON.parse(text) } catch { return send({ error: 'Not JSON' }, 400) }
  if (!p || !words(p.note, 2000)) return send({ error: 'The note is missing or too long' }, 400)
  const old = await env.DB.prepare('SELECT removed FROM build_photos WHERE id=?').bind(id).first()
  if (old?.removed) return send({ error: 'This photo was deleted' }, 410)
  if (p.image === undefined) {
    if (!old) return send({ error: 'Not found' }, 404)
    await env.DB.prepare('UPDATE build_photos SET note=? WHERE id=?').bind(p.note, id).run()
    return send({ ok: true })
  }
  if (!words(p.session, 200) || !words(p.job, 200) || !words(p.taken, 40) || !Number.isFinite(Date.parse(p.taken))) return send({ error: 'Photo details are incomplete' }, 400)
  if (!jpeg(p.image, LIMIT) || !jpeg(p.small, SMALL)) return send({ error: 'Not a JPEG photo, or too large' }, 400)
  // Sent twice, stored once: the phone retries when a reply is lost.
  await env.DB.prepare('INSERT OR IGNORE INTO build_photos(id,session,job,note,taken,saved,image,small) VALUES (?,?,?,?,?,?,?,?)')
    .bind(id, p.session, p.job, p.note, p.taken, new Date().toISOString(), p.image, p.small).run()
  return send({ ok: true })
}
