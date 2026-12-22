import { expect, it } from 'vitest'
import { SELF } from 'cloudflare:test'
it('keeps audio private and rejects stale saves',async()=>{
  const url='https://example.com/api/audio'
  const headers={Authorization:'Bearer test-plan-token','If-Match':'0'}
  const data={format:'garage-1',rows:[{id:'example'}],docs:[],log:[]}
  const save=()=>SELF.fetch(url,{method:'PUT',headers,body:JSON.stringify(data)})
  expect((await SELF.fetch(url)).status).toBe(401)
  expect((await save()).status).toBe(200)
  expect((await save()).status).toBe(409)
  const res=await SELF.fetch(url,{headers})
  expect(res.headers.get('Cache-Control')).toContain('no-store')
  expect(await res.json()).toEqual({rev:1,data})
})
