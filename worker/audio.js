// Separate append-only snapshots. The public /api/plan never returns these records.
export async function audio(request,env,json) {
  const send=(data,status)=>json(request,data,status,{'Cache-Control':'private, no-store'})
  if(!env.PLAN_TOKEN || request.headers.get('Authorization')!=='Bearer '+env.PLAN_TOKEN)
    return send({error:'Unauthorized'},401)
  if(!['GET','PUT'].includes(request.method)) return send({},405)
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS audio_versions (rev INTEGER PRIMARY KEY, data TEXT NOT NULL, saved TEXT DEFAULT CURRENT_TIMESTAMP)').run()
  if(request.method==='GET'){
    const last=await env.DB.prepare('SELECT rev,data FROM audio_versions ORDER BY rev DESC LIMIT 1').first()
    return send(last?{rev:last.rev,data:JSON.parse(last.data)}:{rev:0,data:null})
  }
  const expected=request.headers.get('If-Match')
  if(!expected || !/^\d+$/.test(expected)||!Number.isSafeInteger(Number(expected))) return send({},428)
  const data=await request.text()
  if(new TextEncoder().encode(data).length>1500000) return send({},413)
  try {
    const d=JSON.parse(data)
    if(d.format!=='garage-1'||!Array.isArray(d.rows)||!d.rows.length||!Array.isArray(d.docs)||!Array.isArray(d.log)) return send({},400)
  }catch{return send({},400)}
  const rev=Number(expected)
  const result=await env.DB.prepare('INSERT OR IGNORE INTO audio_versions(rev,data) SELECT ?,? WHERE (SELECT COALESCE(MAX(rev),0) FROM audio_versions)=?').bind(rev+1,data,rev).run()
  return result.meta.changes?send({rev:rev+1}):send({},409)
}
