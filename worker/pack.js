// Library packs waiting for approval in the app. The private data repo uploads one, the app shows it, Andy applies it.
// GET /api/pack        -> the newest pack's details, without its contents
// GET /api/pack?id=3   -> that pack
// PUT /api/pack        -> add a pack
export async function pack(request, env, json) {
  const send = (data, status = 200) => json(request, data, status, { 'Cache-Control': 'private, no-store' })
  if (!env.PLAN_TOKEN || request.headers.get('Authorization') !== 'Bearer ' + env.PLAN_TOKEN) return send({ error: 'Unauthorized' }, 401)
  if (!['GET', 'PUT'].includes(request.method)) return send({ error: 'Method not allowed' }, 405)
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS audio_packs (id INTEGER PRIMARY KEY AUTOINCREMENT, release TEXT NOT NULL, summary TEXT NOT NULL, data TEXT NOT NULL, saved TEXT NOT NULL)').run()
  if (request.method === 'GET') {
    const id = new URL(request.url).searchParams.get('id')
    if (id === null) return send({ pack: await env.DB.prepare('SELECT id,release,summary,saved FROM audio_packs ORDER BY id DESC LIMIT 1').first() })
    const row = /^\d+$/.test(id) && await env.DB.prepare('SELECT data FROM audio_packs WHERE id=?').bind(Number(id)).first()
    return row ? send(JSON.parse(row.data)) : send({ error: 'Not found' }, 404)
  }
  const text = await request.text()
  if (new TextEncoder().encode(text).length > 1500000) return send({ error: 'Pack is too large' }, 413)
  let p
  try { p = JSON.parse(text) } catch { return send({ error: 'Not a JSON file' }, 400) }
  if (!['garage-docs-2', 'garage-docs-3'].includes(p?.format)) return send({ error: 'Not a library pack' }, 400)
  if (typeof p.release !== 'string' || !p.release.trim()) return send({ error: 'The pack has no release name' }, 400)
  if (!Array.isArray(p.docs) || !p.docs.length || !p.docs.every(d => d && typeof d.title === 'string' && d.title && typeof d.text === 'string' && d.text)) return send({ error: 'The pack has a document without a title or text' }, 400)
  const last = await env.DB.prepare('SELECT id,release,data FROM audio_packs ORDER BY id DESC LIMIT 1').first()
  if (last?.data === text) return send({ id: last.id, release: last.release })
  if (last?.release === p.release) return send({ error: 'Release ' + p.release + ' was already sent with different contents. Give this pack a new release name.' }, 409)
  const summary = typeof p.summary === 'string' ? p.summary.slice(0, 600) : ''
  const { meta } = await env.DB.prepare('INSERT INTO audio_packs(release,summary,data,saved) VALUES (?,?,?,?)').bind(p.release, summary, text, new Date().toISOString()).run()
  return send({ id: meta.last_row_id, release: p.release })
}
