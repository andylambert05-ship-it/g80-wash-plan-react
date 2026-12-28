import { test } from 'node:test'
import assert from 'node:assert/strict'
import { calcProduct, parseRatio, volume, recipeFor, formatRatio } from '../src/utils/dilution.js'
import { localDay, historyDate, mergeReminders, washView } from '../src/utils/records.js'
import { parseGuide, sessionPlan, findSession, tickReport, sessionOptionLabel } from '../src/utils/sessions.js'
import { readAnswer, sectionText, withPlace } from '../src/utils/ask.js'
import { startDwell, addTime, dwellNow, readDwell } from '../src/utils/dwell.js'
import { readSystem, layout, boxHeight } from '../src/utils/systemMap.js'
import { compare, bySession } from '../src/utils/photos.js'
import { carMap, areaNames } from '../src/utils/carMap.js'
import { changesPaths, packWaiting } from '../src/utils/audio.js'
import { referenceText, stageProgress, validate, recordFor, isDone, countDone, setCheck, setNotes, applyDocs, removeRow, edit, merge, baseOf, sync } from '../src/utils/audio.js'

test('ratio shorthands agree, water plus product matches total', () => {
  const range = parseRatio('400-500:1')
  assert.deepEqual(range,parseRatio('400:1–500:1'))
  const r = calcProduct(range,6000)
  assert.equal(volume(r.lo,r.hi),'12–15 mL')
  assert.equal(r.lo+r.waterHi,6000)
  const single = calcProduct(parseRatio('1:10'),500)
  assert.equal(volume(single.lo),'45.5 mL')
  assert.equal(volume(single.waterLo),'454.5 mL')
  assert.equal(parseRatio('1:0'),null)
})
test('fixed water, percentage and small ranges stay distinct', () => {
  const r=calcProduct(parseRatio('60-90ml : 950ml water'),950)
  assert.equal(volume(r.lo,r.hi),'60–90 mL')
  assert.equal(r.waterHi,950)
  const pct=calcProduct(parseRatio('1%-2%'),15000)
  assert.equal(volume(pct.lo,pct.hi),'150–300 mL')
  assert.equal(volume(.01,.02),'0.01–0.02 mL')
})
test('calendar days stay local', () => {
  const evening=new Date(2026,11,22,21)
  assert.equal(localDay(evening),'2026-12-22')
  assert.equal(historyDate('2026-12-22'),evening.toLocaleDateString())
})
test('an empty plan is authoritative and hidden defaults stay removed', () => {
  const defaults=[{id:'a'},{id:'b'}]
  assert.deepEqual(mergeReminders([],defaults,defaults,[]),[])
  assert.deepEqual(mergeReminders(defaults,[],defaults,['a']).map(x=>x.id),['b'])
  assert.equal(mergeReminders(defaults,[{id:'a',lastDone:'today'}],[],[])[0].lastDone,'today')
})
test('normalize displayed copies and preserve original notes', () => {
  const record={seasonalNotes:['ION Green 50 degF']}
  assert.equal(washView(record).seasonalNotes[0],'Isle of Man Green 50°F')
  assert.equal(record.seasonalNotes[0],'ION Green 50 degF')
  assert.equal(referenceText('cable holes C2–C9',['C2','C9']),'2 cable holes C2 and C9')
})
test('stage status follows task completion', () => {
  assert.deepEqual([[],[0],[0,1]].map(done=>stageProgress({tasks:['a','b'],done})),['Planned','In progress','Complete'])
})

const kinds = ['Plan','Stages','Audio gear','Parts','Tools','Issues']
const sample = () => ({format:'garage-1',release:'r1',log:[],
  docs:[{title:'Guide',type:'html',text:'old'},{title:'Parts list',type:'text',text:'old'}],
  rows:kinds.map(k=>({id:k,k,t:k,n:'',s:'',q:'',...(k==='Stages'?{tasks:['a'],done:[0]}:{})}))})
const step = {key:'step-6',label:'Step 6 · Drill the shelf'}

test('guide ticks save, reopen, and clear when the step is rewritten', () => {
  const d=setCheck(sample(),'Guide',step,true)
  assert.equal(isDone(recordFor(d,'Guide'),step),true)
  assert.equal(countDone(recordFor(d,'Guide'),[step,{key:'step-7',label:'x'}]),1)
  assert.equal(isDone(recordFor(d,'Guide'),{...step,label:'Step 6 · Something new'}),false)
  assert.match(d.log[0].message,/^Completed Step 6/)
  assert.equal(isDone(recordFor(setCheck(d,'Guide',step,false),'Guide'),step),false)
})
test('notes and ticks do not overwrite each other', () => {
  const d=setNotes(setCheck(sample(),'Guide',step,true),'Guide','foam 4.8 mm')
  assert.deepEqual(recordFor(d,'Guide'),{done:{'step-6':step.label},notes:'foam 4.8 mm'})
  assert.equal(recordFor(setCheck(d,'Guide',step,false),'Guide').notes,'foam 4.8 mm')
})
test('a document pack keeps progress, tasks and other documents', () => {
  const before=setCheck(sample(),'Guide',step,true)
  const d=applyDocs(before,{format:'garage-docs-1',release:'r2',docs:[
    {title:'Guide',type:'html',text:'new'},{title:'Teardown guide',type:'text',text:'t'}]})
  assert.deepEqual(d.docs.map(x=>[x.title,x.text]),[['Guide','new'],['Parts list','old'],['Teardown guide','t']])
  assert.deepEqual(d.rows,before.rows)
  assert.deepEqual(d.checks,before.checks)
  assert.equal(d.release,'r2')
  assert.throws(()=>applyDocs(before,{format:'garage-docs-1',docs:[{title:'x'}]}))
})
test('malformed progress is rejected, older backups still load', () => {
  assert.throws(()=>validate({...sample(),checks:{Guide:{done:{a:1},notes:''}}}))
  assert.equal(validate(sample()).checks,undefined)
})
test('deleting a record keeps a copy in history and never empties a list', () => {
  const d=sample(), extra={...d.rows.find(r=>r.k==='Audio gear'),id:'x',t:'Old controller'}
  const next=removeRow({...d,rows:[...d.rows,extra]},{id:'x'})
  assert.deepEqual(next.rows,d.rows)
  assert.deepEqual([next.log[0].message,next.log[0].before],['Deleted · Old controller',extra])
  assert.throws(()=>removeRow(d,{id:'Audio gear'}),/Keep at least one/)
  assert.equal(removeRow(d,{id:'missing'}),d)
})

const guideText = `# Guide

## 1. Door

Intro.

**Remove**

1. Pull the **handle**.
2. Lift it off. 2.6 Nm

**Treat while open.** Take care.

- [Clean](https://example.com) it

**Note:** not a list name.

## 6. Pillars

### B-pillar (AIR)

1. Unclip.

**Footwell trim** (AIR)

One paragraph between.

1. Left first.
2. Both sides.
`
const guideDoc = (text=guideText) => ({title:'Teardown',type:'text',text,sessions:[
  {title:'Session 1',parts:[{s:'1',phase:'Remove',as:'Left'},{s:'6',phase:'Footwell',nums:[2],as:'Left'},{s:'',title:'Go elsewhere',note:'n'}]},
  {title:'Session 2',parts:[{s:'1',phase:'Remove',as:'Right'},{s:'1',phase:'Treat'}]}]})

test('a guide splits into named lists and notes', () => {
  const [door,pillars]=parseGuide(guideText)
  assert.deepEqual(door.blocks.map(b=>[b.phase,b.items.length,b.lead,b.extra]),[['Remove',2,'',''],['Treat while open',1,'Take care.','**Note:** not a list name.']])
  assert.deepEqual(pillars.blocks.map(b=>[b.sub,b.phase,b.items.length]),[['B-pillar (AIR)','',1],['B-pillar (AIR)','Footwell trim',2]])
})
test('each side keeps its own ticks, and changed wording clears only that group', () => {
  const plan=sessionPlan(guideDoc()), base={...sample(),docs:[guideDoc()]}
  assert.deepEqual(plan.map(x=>x.items.length),[2,2])
  assert.deepEqual(plan[0].parts.map(p=>p.steps.map(x=>x.n)),[[1,2],[2],[]])
  const d=setCheck(base,'Teardown',plan[0].items[0],true), r=recordFor(d,'Teardown')
  assert.deepEqual(plan.map(x=>countDone(r,x.items)),[1,0])
  assert.equal(countDone(r,sessionPlan(guideDoc(guideText.replace('2.6 Nm','3 Nm')))[0].items),0)
  assert.equal(countDone(r,sessionPlan(guideDoc(guideText.replace('Unclip','Release')))[0].items),1)
})
test('a pack carries its session plan, and a bad plan is refused', () => {
  const pack={format:'garage-docs-1',docs:[guideDoc()]}
  assert.equal(applyDocs(sample(),pack).docs.at(-1).sessions.length,2)
  assert.throws(()=>applyDocs(sample(),{...pack,docs:[{...guideDoc(),sessions:[{title:1}]}]}))
})

const master = {title:'Install plan',type:'text',text:'# Plan\n\n## 1. Prep\n\n**Steps**\n\n1. Count parts.\n',sessions:[
  {title:'Session 0 · Prep',group:'Prep',parts:[{s:'1',phase:'Steps',title:'Prep'}]},
  {title:'Session 1A · Door',group:'Teardown',parts:[{doc:'Teardown',s:'1',phase:'Remove',title:'Door off'},{doc:'Missing',s:'1',title:'Gone'}]},
  {title:'Session 1B · Door',group:'Teardown',parts:[{doc:'Teardown',s:'1',phase:'Remove',title:'Door off'}]}]}
test('one plan takes its steps from other guides', () => {
  const docs=[master,guideDoc()], plan=sessionPlan(master,docs)
  assert.deepEqual(plan.map(x=>[x.group,x.items.length]),[['Prep',1],['Teardown',1],['Teardown',1]])
  assert.equal(plan[1].parts[0].steps[1].text,'Lift it off. 2.6 Nm')
  assert.deepEqual([plan[1].parts[0].source.title,plan[1].parts[0].source.section],['Teardown','1'])
  assert.notEqual(plan[1].items[0].key,plan[2].items[0].key)
  // an edited guide clears the tick in the plan that uses it
  const r=recordFor(setCheck({...sample(),docs},'Install plan',plan[1].items[0],true),'Install plan')
  assert.equal(countDone(r,sessionPlan(master,docs)[1].items),1)
  assert.equal(countDone(r,sessionPlan(master,[master,guideDoc(guideText.replace('2.6 Nm','3 Nm'))])[1].items),0)
  assert.equal(findSession(master,'Session 1 · Left'),'Session 1A · Door')
  assert.equal(findSession(master,'Session 0 · Prep'),'Session 0 · Prep')
  assert.equal(findSession(master,'Session 10 · x'),undefined)
})
test('a library pack retires old documents, sets the order and keeps ticks and notes', () => {
  const before=setNotes(setCheck(sample(),'Guide',step,true),'Guide','4.8 mm')
  const pack={format:'garage-docs-2',release:'r3',remove:['Guide'],docs:[{...master,figures:{board:'<svg/>'}},guideDoc()]}
  const d=applyDocs(before,pack)
  assert.deepEqual(d.docs.map(x=>x.title),['Install plan','Teardown','Parts list'])
  assert.deepEqual(d.docs[0].figures,{board:'<svg/>'})
  assert.deepEqual(d.checks,before.checks)
  assert.deepEqual(d.rows,before.rows)
  assert.match(d.log[0].message,/Retired Guide/)
  assert.throws(()=>applyDocs(before,{...pack,docs:[{...master,figures:{board:1}}]}))
  assert.throws(()=>applyDocs(before,{...pack,remove:'Guide'}))
})

test('setup tables stay in view and changing one reopens its check', () => {
  const text=n=>'# G\n\n## 1. Filters\n\nShort intro.\n\n| Need | x |\n| --- | --- |\n| Tools | a |\n\n| Channel | Filter |\n| --- | --- |\n| Tweeter | '+n+' |\n\n**Steps**\n\n1. Enter them.\n'
  const doc=n=>({title:'F',type:'text',text:text(n),sessions:[{title:'S',parts:[{s:'1',phase:'Steps'}]}]})
  const [part]=sessionPlan(doc('2.7 kHz'))[0].parts
  assert.match(part.tables,/Tweeter/);assert.doesNotMatch(part.tables,/Need/)
  assert.match(part.intro,/Short intro[^]*Need/)
  assert.notEqual(part.item.mark,sessionPlan(doc('5 kHz'))[0].parts[0].item.mark)
})
test('notes keep their earlier text in history without an entry per keystroke', () => {
  let d=setNotes(sample(),'Install plan · Session 0','a');const size=d.log.length
  d=setNotes(setNotes(d,'Install plan · Session 0','ab'),'Install plan · Session 0','abc')
  assert.equal(d.log.length,size)
  assert.deepEqual([d.log[0].prior[0][1],d.log[0].current[0][1]],['','abc'])
  assert.equal(setNotes(d,'Install plan · Session 0','abc'),d)
  assert.equal(setNotes(d,'Install plan','x').log.length,size+1)
})
test('a pack corrects untouched records, keeps edited ones and reports ticks', () => {
  const [a,b]=sample().rows, base={...sample(),docs:[guideDoc()]}
  const ticked=setCheck(setCheck(base,'Teardown',sessionPlan(guideDoc())[0].items[0],true),'Teardown',sessionPlan(guideDoc())[0].items[1],true)
  const pack={format:'garage-docs-3',docs:[guideDoc(guideText.replace('2.6 Nm','3 Nm'))],rows:{
    set:[{id:a.id,was:a.n,n:'new'},{id:b.id,was:'something else',n:'no'}],add:[{...a,id:'fresh',t:'Fresh'}]}}
  const d=applyDocs(ticked,pack)
  assert.equal(d.rows.find(x=>x.id===a.id).n,'new')
  assert.equal(d.rows.find(x=>x.id===b.id).n,b.n)
  assert.ok(d.rows.some(x=>x.id==='fresh'))
  assert.ok(d.log.some(x=>x.message.startsWith('Left alone')))
  assert.equal(applyDocs(d,{...pack,rows:{set:[{id:a.id,was:a.n,n:'new'}]}}).log.filter(x=>x.message.startsWith('Left alone')).length,1)
  const gone=applyDocs(d,{...pack,rows:{remove:[{id:'fresh',was:a.n}]}})
  assert.ok(!gone.rows.some(x=>x.id==='fresh'));assert.ok(gone.log.some(x=>x.before?.id==='fresh'))
  assert.ok(!applyDocs(gone,pack).rows.some(x=>x.id==='fresh'))
  const r=tickReport(d.docs[0],ticked,d)
  assert.deepEqual([r.kept,r.changed.length,r.retired],[1,1,0])
})

test('edits made on two devices are combined', () => {
  const start=setNotes(setCheck(sample(),'Guide',step,true),'Guide','start'), base=baseOf(start), other={key:'step-7',label:'Step 7'}
  const [r1,r2]=start.rows
  let phone=setNotes(setCheck(start,'Guide',other,true),'S0','phone');phone=edit(phone,{...r1,s:'On hand'},'Saved')
  let mac=setNotes(setCheck(start,'Guide',step,false),'S1','mac');mac=edit(mac,{...r2,n:'mac note'},'Saved')
  const d=merge(base,phone,mac)
  assert.deepEqual(Object.keys(recordFor(d,'Guide').done),['step-7'])
  assert.deepEqual([recordFor(d,'S0').notes,recordFor(d,'S1').notes,recordFor(d,'Guide').notes],['phone','mac','start'])
  assert.deepEqual([d.rows.find(x=>x.id===r1.id).s,d.rows.find(x=>x.id===r2.id).n],['On hand','mac note'])
  assert.equal(d.log.length,start.log.length+6)
})
test('the same note keeps both texts, the same record is never guessed', () => {
  const start=setNotes(sample(),'S0','start'), base=baseOf(start), r=start.rows[0]
  const both=recordFor(merge(base,setNotes(start,'S0','from phone'),setNotes(start,'S0','from mac')),'S0').notes
  assert.match(both,/from mac/);assert.match(both,/from phone/)
  assert.equal(merge(base,edit(start,{...r,n:'a'},'Saved'),edit(start,{...r,n:'b'},'Saved')),null)
  assert.equal(merge(undefined,start,start),null)
  const added=merge(base,edit(start,{...r,id:'new1',t:'P'},'Saved'),edit(start,{...r,id:'new2',t:'M'},'Saved'))
  assert.ok(['new1','new2'].every(id=>added.rows.some(x=>x.id===id)))
  const extra=edit(start,{...r,id:'gone',t:'G'},'Saved')
  const dropped=merge(baseOf(extra),removeRow(extra,{id:'gone'}),setNotes(extra,'S9','x'))
  assert.ok(!dropped.rows.some(x=>x.id==='gone'))
})
test('sync joins a conflicting save and sends the result against the newer revision', async () => {
  const start=sample(), real=globalThis.fetch, sent=[]
  const cloud={rev:7,data:setNotes(start,'S1','mac')}
  globalThis.fetch=async (url,o)=>{
    if(!o.method) return new Response(JSON.stringify(cloud))
    sent.push([o.headers['If-Match'],JSON.parse(o.body)])
    return o.headers['If-Match']==='7'?new Response('{"rev":8}'):new Response('{}',{status:409})
  }
  try{
    const state={dirty:true,rev:5,base:baseOf(start),data:setNotes(start,'S0','phone')}
    const r=await sync(state,'t')
    assert.deepEqual([r.rev,r.dirty,r.merged,sent.map(x=>x[0])],[8,false,true,['5','7']])
    assert.deepEqual([sent[1][1].checks.S0.notes,sent[1][1].checks.S1.notes],['phone','mac'])
    await assert.rejects(sync({...state,base:undefined},'t'),/changed the same record/)
  }finally{globalThis.fetch=real}
})

test('answer sources become links only when the place exists', () => {
  const data={docs:[master,guideDoc()]}
  const r=readAnswer('**42 Nm** [[Teardown §1]]. New screws. [[Teardown §1]] [[Teardown §99]] [[Session 1B]] [[Parts]] [[Made up]]',data)
  assert.equal(r.text,'**42 Nm**. New screws.')
  assert.deepEqual(r.sources.map(x=>x.label),['Teardown · section 1','Session 1B · Door','Parts'])
  assert.deepEqual([r.sources[0].doc,r.sources[0].section,r.sources[1].step,r.sources[2].view],['Teardown','1','Session 1B · Door','Parts'])
  assert.equal(r.missing,2)
  assert.deepEqual(readAnswer('Not in your guides.',data),{text:'Not in your guides.',sources:[],missing:0})
})

test('a waiting guide update is offered once and never as a downgrade', () => {
  const p={id:1,release:'r2',saved:'2026-12-23T10:00:00.000Z'}, log=(at,message='Updated documents · Guide')=>[{at,message}]
  assert.equal(packWaiting({release:'r1',log:log('2026-12-23T09:00:00.000Z')},p),true)
  assert.equal(packWaiting({release:'r2',log:[]},p),false)
  assert.equal(packWaiting({release:'r3',log:log('2026-12-23T11:00:00.000Z')},p),false)
  assert.equal(packWaiting({release:'r1',log:log('2026-12-23T11:00:00.000Z','Edited notes')},p),true)
  assert.equal(packWaiting({release:'r1',log:[]},null),false)
})

test('the Ask window reads one section and says what is on screen', () => {
  const text='# G\n\n## 1. One\n\na\n\n### Sub\n\nb\n\n## 10. Ten\n\nc'
  assert.equal(sectionText(text,'1'),'## 1. One\n\na\n\n### Sub\n\nb')
  assert.equal(sectionText(text,'10'),'## 10. Ten\n\nc')
  assert.equal(sectionText(text,'2'),'')
  assert.equal(withPlace('Torque?',null),'Torque?')
  assert.match(withPlace('Torque?',{label:'x',text:'Install plan, Session 1'}),/^\[On my screen now: Install plan, Session 1\..*\]\nTorque\?$/)
  assert.ok(withPlace('q'.repeat(1600),{text:'x'.repeat(900)}).length<=2000)
})

test('application selection keeps instructions and calculation together', () => {
  const product = { name: 'Cleaner', usedOn: 'Multiple surfaces', dilutions: [
    { context: 'Upholstery', ratio: '1%-2%' },
    { context: 'Wheel arches', ratio: '5%–10%', note: 'Rinse' }
  ] }
  assert.equal(recipeFor(product), null)
  assert.equal(recipeFor(product, 2), null)
  const wheels = recipeFor(product, 1)
  assert.equal(wheels.ctx, 'Wheel arches')
  assert.equal(wheels.note, 'Rinse')
  assert.equal(wheels.action, 'calculate')
  assert.equal(formatRatio(wheels.ratio), '5–10%')
  assert.deepEqual(calcProduct(parseRatio(wheels.ratio), 500),
    { lo: 25, hi: 50, waterLo: 450, waterHi: 475 })
  assert.equal(calcProduct(parseRatio(recipeFor(product, 0).ratio), 500).hi, 10)
})

test('ready and unrecognized directions stay out of the calculator', () => {
  for (const ratio of ['RTU', 'Direct', 'Neat to 100%', 'See label']) {
    const recipe = recipeFor({ dilutions: [{ ratio }] }, 0)
    assert.equal(recipe.action, ratio === 'See label' ? 'reference' : 'ready')
  }
  assert.equal(formatRatio('15ml:6L'), '15 mL:6 L')
})

import {guideCodes, stockIndex, sessionReadiness} from '../src/components/stockReferences.js'

test('guide links require explicit codes and a unique stock record',()=>{
  assert.deepEqual(guideCodes('S1, M6 and T25; screw M6; hole C7; a bolt in place'),[])
  assert.deepEqual(guideCodes('B · Bracket; C · Inserts','Parts').map(x=>x.code),['B','C'])
  assert.deepEqual(guideCodes('Tool T1 and rule (T10, T11), washer J').map(x=>x.code),['T1','T10','T11','J'])
  assert.deepEqual(guideCodes('K2','Code').map(x=>x.code),['K2'])
  assert.deepEqual(guideCodes('M4 insert (V Eight), screw V Eight, connector fuse V').map(x=>x.code),['V'])
  const row={k:'Parts',t:'B · Bracket'}
  assert.equal(stockIndex([row,{...row,t:'B · Another part'}]).get('B'),null)
})

test('session readiness counts records once, keeps unknowns visible and scopes issues',()=>{
  const rows=[
    {id:1,k:'Parts',t:'B · Bracket',s:'Print'},
    {id:2,k:'Tools',t:'T1 · Calipers',s:'On hand'},
    {id:3,k:'Issues',t:'Bench 1 · Alignment',s:'Open'},
    {id:4,k:'Issues',t:'Bench 10 · Alignment',s:'Open'},
    {id:5,k:'Issues',t:'Bench 1 · Closed',s:'Resolved'}
  ]
  const part={intro:'| Tools | Calipers (T1) |\n| Parts | B · Bracket; sleeve |',steps:[{text:'Use tool T1.'}]}
  const result=sessionReadiness({title:'Bench 1 · Fit',parts:[part,{...part,intro:''}]},rows)
  assert.equal(result.total,2)
  assert.deepEqual(result.groups.map(g=>g.label),['To print','On hand'])
  assert.deepEqual(result.review.map(r=>r.item),['sleeve'])
  assert.deepEqual(result.issues,[rows[2]])
  assert.equal(result.otherIssues,1)
})

import {deviceSummary, guideCoverage, audioStatus, checkShell, ensureWorker} from '../src/utils/deviceStatus.js'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

test('offline access requires app files, a saved plan and local guides, independent of connectivity',()=>{
  const full={online:false,shell:true,plan:true,guides:3,complete:true}
  assert.equal(deviceSummary(full).ready,true)
  assert.equal(deviceSummary(full).connection,'Offline')
  for (const changed of [{shell:false},{shell:null},{plan:false},{guides:0},{complete:false}]) {
    assert.equal(deviceSummary({...full,online:true,...changed}).ready,false)
  }
})

test('offline availability does not suppress unsent changes or sync failures',()=>{
  const full={online:true,shell:true,plan:true,guides:2}
  assert.equal(deviceSummary({...full,washPending:2,audioPending:true}).attention,'Pending · wash + audio')
  assert.equal(deviceSummary({...full,audioError:true}).attention,'Sync needs attention')
  assert.equal(deviceSummary({...full,washError:true}).attention,'Sync needs attention')
  assert.equal(deviceSummary(full).attention,'')
})

function testWorker() {
  const script='/g80-wash-plan-react/assets/app.js'
  const style='/g80-wash-plan-react/assets/style.css'
  const base='/g80-wash-plan-react/'
  const code=readFileSync(new URL('../public/sw.js',import.meta.url),'utf8')
    .replace('const ASSETS = []','const ASSETS = '+JSON.stringify([script,style]))
  const handlers={}, files=new Map()
  let fetches=0, puts=0, staleNetwork=false, networkFailure=false, claims=0
  const response=html=>({ok:true,text:async()=>html,clone:()=>response(html)})
  const cache={match:async path=>files.get(path),
    put:async (path,res)=>{puts++;files.set(path,res)}}
  const fill=()=>{
    for(const path of [base,base+'index.html',script,style])files.set(path,response(script))
  }
  fill()
  runInNewContext(code,{self:{addEventListener:(key,fn)=>{handlers[key]=fn},clients:{claim:async()=>{claims++}}},
    Request:class {constructor(url){this.url=url}},
    URL,encodeURIComponent,
    fetch:async req=>{fetches++;if(networkFailure)throw Error('offline')
      return response(staleNetwork?'old.js':script)},
    caches:{has:async()=>true,open:async()=>cache}})
  const check=async (path=script,type='garage-cache-check')=>{
    let result,work
    handlers.message({data:{type,script:path},
      ports:[{postMessage:msg=>{result=msg}}],waitUntil:pending=>{work=pending}})
    await work
    return result
  }
  return {script,style,base,files,response,check,handlers,
    stale:()=>{staleNetwork=true},offline:()=>{networkFailure=true},
    counts:()=>({fetches,puts}),claims:()=>claims}
}

test('the worker rejects missing cached files, previous builds and stale navigation HTML',async()=>{
  const w=testWorker()
  assert.equal((await w.check()).ready,true)
  assert.equal((await w.check('previous.js')).reason,'version')
  w.files.delete(w.style)
  assert.equal((await w.check()).reason,'missing')
  w.files.set(w.style,w.response(w.script))
  w.files.set(w.base,w.response('old.js'))
  assert.equal((await w.check()).reason,'stale')
  assert.deepEqual(w.counts(),{fetches:0,puts:0})
})

test('repair restores missing shell assets and mismatched pages without touching records',async()=>{
  const w=testWorker()
  w.files.delete(w.style)
  w.files.set(w.base,w.response('old.js'))
  assert.equal((await w.check(w.script,'garage-cache-repair')).ready,true)
  assert.deepEqual(w.counts(),{fetches:4,puts:4})
  assert.equal((await w.check()).ready,true)
})

test('repair refuses other builds and stale or unavailable network files',async()=>{
  const w=testWorker()
  assert.equal((await w.check('previous.js','garage-cache-repair')).reason,'version')
  assert.deepEqual(w.counts(),{fetches:0,puts:0})
  w.files.delete(w.style)
  w.stale()
  assert.equal((await w.check(w.script,'garage-cache-repair')).reason,'repair-failed')
  assert.equal(w.counts().puts,0)
  w.offline()
  assert.equal((await w.check(w.script,'garage-cache-repair')).ready,false)
  assert.equal(w.counts().puts,0)
})

test('navigation never overwrites the verified offline shell with another build',async()=>{
  const w=testWorker()
  w.stale()
  let result
  w.handlers.fetch({request:{method:'GET',mode:'navigate',url:'https://example.test'+w.base},
    respondWith:p=>{result=p}})
  await result
  assert.deepEqual(w.counts(),{fetches:1,puts:0})
  assert.equal((await w.check()).ready,true)
  w.offline()
  w.handlers.fetch({request:{method:'GET',mode:'navigate',url:'https://example.test'+w.base+'?x=1'},
    respondWith:p=>{result=p}})
  assert.equal(await (await result).text(),w.script)
})

test('offline coverage needs the install plan and every referenced guide',()=>{
  const plan={title:'Install plan',text:'Plan',sessions:[{parts:[{doc:'Door'}]}]}
  const guide={title:'Door',text:'Guide'}
  assert.equal(guideCoverage([guide]).complete,false)
  assert.equal(guideCoverage([plan]).complete,false)
  assert.equal(guideCoverage([plan,{...guide,text:' '}]).complete,false)
  assert.deepEqual(guideCoverage([plan,guide]),{guides:2,total:2,complete:true})
})

test('failed audio refresh takes precedence over the prior revision',()=>{
  assert.match(audioStatus({rev:32,failed:true}),/failed/)
  assert.equal(audioStatus({rev:32,failed:false}),'Synced · v32')
})

test('Torx sizes do not link unrelated inventory entries',()=>{
  assert.deepEqual(guideCodes('Torx driver (T25); Torx (T20, T30); (T25) Torx'),[])
  assert.deepEqual(guideCodes('Torx driver (T25); iron (T25)').map(x=>x.code),['T25'])
})

import * as store from '../src/utils/PlanStore.js'
const queueKey='gwp_plan_pending', cacheKey='gwp_plan_cache'
function device(t) {
  const data={washSteps:{},chemicals:[]}
  const db=new Map([[cacheKey,JSON.stringify({content:data,sha:'v1'})],['gwp_plan_token','test']])
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:k=>db.get(k)??null,setItem:(k,v)=>db.set(k,v),removeItem:k=>db.delete(k)
  }})
  t.after(()=>{if(original) Object.defineProperty(globalThis,'localStorage',original)
    else delete globalThis.localStorage})
  const net=t.mock.method(globalThis,'fetch',async()=>{throw new TypeError('offline')})
  return {net,db,data}
}
const response=body=>({ok:true,json:async()=>body})
const add=name=>store.addChemical({}, {name})

test('full or read-only storage never reports an offline edit queued',async t=>{
  device(t)
  for(const fail of [()=>{throw Error('full')},()=>{}]){
    localStorage.setItem=fail
    await assert.rejects(add('one'),/not saved/)
    assert.equal(store.getPendingOps(),0)
  }
})

test('queued edits keep their original version and survive a remote conflict',async t=>{
  const {net,db,data}=device(t)
  await Promise.all([add('one'),add('two')])
  const before=store.pendingBackup()
  assert.equal(before.sha,'v1')
  assert.equal(before.ops,2)
  assert.deepEqual(before.data.chemicals.map(c=>c.name),['one','two'])
  net.mock.resetCalls()
  net.mock.mockImplementation(async()=>response({data,updated_at:'v2'}))
  assert.equal(await store.flushPending(),false)
  assert.equal(store.washDeviceState().conflict,true)
  assert.equal(net.mock.calls.some(c=>c.arguments[1].method==='PUT'),false)
  assert.equal(await store.useServerCopy(before),false)
  assert.equal(await store.useServerCopy(store.pendingBackup()),true)
  assert.equal(db.has(queueKey),false)
})

test('an earlier upload cannot clear a replacement queue entry',async t=>{
  const {net,db,data}=device(t)
  await add('one')
  const next={...store.pendingBackup(),id:'new',ops:2}
  next.data.chemicals.push({name:'two'})
  let header
  net.mock.mockImplementation(async(_,opts)=>{
    if(!opts.method)return response({data,updated_at:'v1'})
    header=opts.headers['If-Match']
    db.set(queueKey,JSON.stringify(next))
    return response({updated_at:'v2'})
  })
  assert.equal(await store.flushPending(),false)
  assert.equal(header,'v1')
  assert.deepEqual(store.pendingBackup(),next)
})

test('a successful retry caches its new revision for the next offline edit',async t=>{
  const {net,db,data}=device(t)
  await add('one')
  net.mock.mockImplementation(async(_,opts)=>opts.method ? response({updated_at:'v2'}) : response({data,updated_at:'v1'}))
  assert.equal(await store.flushPending(),true)
  assert.equal(JSON.parse(db.get(cacheKey)).sha,'v2')
  assert.equal(store.getPendingOps(),0)
})

test('a race after reading the remote copy retains the queued edit on 412',async t=>{
  const {net,data}=device(t)
  await add('one')
  net.mock.mockImplementation(async(_,opts)=>opts.method ? {ok:false,status:412,json:async()=>({})} : response({data,updated_at:'v1'}))
  assert.equal(await store.flushPending(),false)
  assert.equal(store.pendingBackup().conflict,true)
})

test('an edit during a flush builds on the acknowledged revision',async t=>{
  const {net,data}=device(t)
  await add('one')
  let remote=data, version='v1', second
  const headers=[]
  net.mock.mockImplementation(async(_,opts)=>{
    if(!opts.method)return response({data:remote,updated_at:version})
    headers.push(opts.headers['If-Match'])
    if(!second)second=add('two')
    remote=JSON.parse(opts.body).data
    version=version==='v1'?'v2':'v3'
    return response({updated_at:version})
  })
  assert.equal(await store.flushPending(),true)
  assert.equal(await second,true)
  assert.deepEqual(headers,['v1','v2'])
  assert.deepEqual(remote.chemicals.map(x=>x.name),['one','two'])
})

test('legacy queue entries without a base cannot overwrite the cloud',async t=>{
  const {db,net,data}=device(t)
  db.set(queueKey,JSON.stringify({ops:1,data:{...data,chemicals:[{name:'old'}]}}))
  net.mock.mockImplementation(async()=>response({data,updated_at:'v2'}))
  assert.equal(await store.flushPending(),false)
  assert.equal(net.mock.calls.length,1)
  assert.equal(store.washDeviceState().conflict,true)
})


test('session dropdown includes guide-defined names and progress',()=>{
  assert.equal(sessionOptionLabel('Session 1 · Left front cabin',0,16),'Session 1 · Left front cabin · 0/16')
  assert.equal(sessionOptionLabel('Bench 2 · Finish the board and mount',9,9),'✓ Bench 2 · Finish the board and mount · 9/9')
  assert.equal(sessionOptionLabel('New guide session',1,4),'New guide session · 1/4')
})

test('online cache verification requests repair only for the matching incomplete build',async t=>{
  const previousNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator')
  const previousDocument=Object.getOwnPropertyDescriptor(globalThis,'document')
  const calls=[]
  let reason='missing'
  const worker={postMessage:({type},[port])=>{
    calls.push(type)
    port.postMessage(type==='garage-cache-repair'?{ready:true}:{ready:false,reason})
    port.close()
  }}
  const nav={onLine:true,serviceWorker:{controller:worker}}
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:nav})
  Object.defineProperty(globalThis,'document',{configurable:true,value:{querySelector:()=>({src:'https://example.test/g80-wash-plan-react/assets/app.js'})}})
  t.after(()=>{
    if(previousNavigator)Object.defineProperty(globalThis,'navigator',previousNavigator)
    else delete globalThis.navigator
    if(previousDocument)Object.defineProperty(globalThis,'document',previousDocument)
    else delete globalThis.document
  })
  assert.equal((await checkShell()).ready,true)
  assert.deepEqual(calls,['garage-cache-check','garage-cache-repair'])
  calls.length=0
  reason='version'
  assert.equal((await checkShell()).reason,'version')
  assert.deepEqual(calls,['garage-cache-check'])
  calls.length=0
  nav.onLine=false
  reason='missing'
  assert.equal((await checkShell()).reason,'missing')
  assert.deepEqual(calls,['garage-cache-check'])
  nav.serviceWorker.controller=null
  assert.equal((await checkShell()).reason,'uncontrolled')
})

function workerRegistration({controlled=false,active=true,claim=true,failure=false}={}) {
  const sw=new EventTarget(), reg=new EventTarget(), worker=new EventTarget()
  sw.controller=controlled?worker:null
  worker.state=active?'activated':'installing'
  reg.active=active?worker:null
  reg.installing=active?null:worker
  let options, url, claims=0, calls=0
  worker.postMessage=message=>{
    if(message.type!=='garage-claim')return
    claims++
    if(claim){sw.controller=worker;sw.dispatchEvent(new Event('controllerchange'))}
  }
  sw.register=async(u,o)=>{
    calls++;url=u;options=o
    if(failure)throw Object.assign(new Error('blocked'),{name:'SecurityError'})
    return reg
  }
  return {sw,reg,worker,counts:()=>({calls,claims,url,options})}
}
const builtSrc='https://example.test/g80-wash-plan-react/assets/app.js'
test('uncontrolled page registers the correct build scope and actively requests control',async()=>{
  const f=workerRegistration()
  const result=await ensureWorker(f.sw,builtSrc,true,30)
  assert.equal(result.worker,f.sw.controller)
  assert.deepEqual(f.counts(),{calls:1,claims:1,
    url:'https://example.test/g80-wash-plan-react/sw.js',
    options:{scope:'/g80-wash-plan-react/',updateViaCache:'none'}})
})
test('registration reports rejection and never treats an unclaimed worker as ready',async()=>{
  const rejected=workerRegistration({failure:true})
  assert.deepEqual(await ensureWorker(rejected.sw,builtSrc,true,10),
    {reason:'registration-failed',detail:'SecurityError'})
  const blocked=workerRegistration({claim:false})
  assert.deepEqual(await ensureWorker(blocked.sw,builtSrc,true,10),{reason:'uncontrolled'})
  assert.equal(blocked.sw.controller,null)
})
test('registration waits for activation and reports a discarded installing worker',async()=>{
  const f=workerRegistration({active:false})
  const work=ensureWorker(f.sw,builtSrc,true,100)
  await new Promise(resolve=>setTimeout(resolve,5))
  f.reg.active=f.worker;f.reg.installing=null;f.worker.state='activated'
  f.worker.dispatchEvent(new Event('statechange'))
  assert.equal((await work).worker,f.worker)
  const bad=workerRegistration({active:false})
  const installing=ensureWorker(bad.sw,builtSrc,true,100)
  await new Promise(resolve=>setTimeout(resolve,5))
  bad.reg.installing=null;bad.worker.state='redundant'
  bad.worker.dispatchEvent(new Event('statechange'))
  assert.deepEqual(await installing,{reason:'installation-failed'})
})
test('offline and development previews do not attempt registration',async()=>{
  const f=workerRegistration()
  assert.deepEqual(await ensureWorker(f.sw,builtSrc,false,10),{reason:'uncontrolled'})
  assert.deepEqual(await ensureWorker(f.sw,'http://localhost/src/main.jsx',true,10),{reason:'preview'})
  assert.equal(f.counts().calls,0)
})

test('active worker accepts a claim request only from its own build',async()=>{
  const w=testWorker()
  let work
  w.handlers.message({data:{type:'garage-claim',script:'old.js'},ports:[],waitUntil:p=>{work=p}})
  assert.equal(w.claims(),0)
  w.handlers.message({data:{type:'garage-claim',script:w.script},ports:[],waitUntil:p=>{work=p}})
  await work
  assert.equal(w.claims(),1)
})

import {garageRelease} from '../src/utils/release.js'
test('Garage release follows the configured series and deployment run number',()=>{
  assert.equal(garageRelease('26.2.0','81'),'26.2.81')
  assert.equal(garageRelease('27.0.0','1'),'27.0.1')
  assert.equal(garageRelease('26.2.0',undefined),'26.2.0-dev')
})

import { jobs, active, phase, profile, savePrint } from '../src/utils/printing.js'

test('print groups span inventory without counting gear, holds or unrelated reviews',()=>{
  const rows=sample().rows.map(row=>({...row,s:'Print'}))
  const hold={...rows.find(x=>x.k==='Tools'),s:'On hold'}
  const other={...hold,s:'Review'}
  assert.deepEqual(jobs([...rows,hold,other]).map(r=>r.k),['Parts','Tools','Tools'])
  assert.equal(jobs([...rows,hold]).filter(active).length,2)
  assert.equal(phase(hold),'On hold')
})

test('fit approval and reprinting preserve the original tool, specs, notes and history',()=>{
  let data=sample()
  const item={...data.rows.find(x=>x.k==='Tools'),n:'Check fit',q:'6',s:'Print',printJob:{Files:'plate.stl',Material:'PLA',Settings:'100%'}}
  let row=item
  for(const status of ['Printing','Fit check','On hand','Reprint']){
    row=savePrint({...savePrint(row),s:status})
    data=edit(data,row,'Changed')
    assert.equal(jobs(data.rows).length,1)
    assert.equal(phase(row),status==='On hand'?'Accepted':status)
    assert.equal(active(row),status!=='On hand')
    assert.equal(profile(row).Files,'plate.stl')
    assert.equal(row.n,item.n)
    assert.equal(row.q,'6')
  }
  assert.equal(data.log[0].before.s,'On hand')
  assert.equal(data.log.length,4)
  assert.equal(data.rows.length,sample().rows.length)
  assert.deepEqual(validate(JSON.parse(JSON.stringify(data))).rows,data.rows)
})

test('replacement sets stay visible and advance without changing the quantity',()=>{
  const row={k:'Tools',s:'Print',q:'6',printJob:{tracked:true,replacement:true}}
  assert.equal(phase(savePrint(row)),'Reprint')
  const started=savePrint({...row,s:'Printing'})
  assert.equal(phase(started),'Printing')
  assert.equal(phase(savePrint({...started,s:'Print'})),'Print')
  assert.equal(started.q,'6')
})

import { gzipSync } from 'node:zlib'
import { modelsIn, previews } from '../src/utils/printing.js'
import { readModel, sizeText } from '../src/utils/mesh.js'

test('print jobs find their part models by file name, with several views for design options',()=>{
  const models=modelsIn([{title:'Guide',figures:{board:'<svg/>','model-Plate x6':'a'}},{title:'Prints',figures:{'model-guard#Option 1':'b','model-guard#Option 2':'c'}},{title:'Plain'}])
  assert.deepEqual(Object.keys(models),['Plate x6','guard#Option 1','guard#Option 2'])
  const find=Files=>previews({k:'Parts',s:'Print',printJob:{Files}},models).map(x=>x.label||x.name)
  assert.deepEqual(find('Working/Drill bushings/plate X6.stl'),['Plate x6'])
  assert.deepEqual(find('ON HOLD/guard.zip\nPlate x6.3mf\nPlate x6.stl'),['Option 1','Option 2','Plate x6'])
  assert.deepEqual(find('Plate x60.stl'),[])
  assert.deepEqual(find(''),[])
})

test('part models are placed, measured and given crisp edges',async()=>{
  // A 10 mm cube, stored as column differences, placed twice.
  const points=[[0,0,0],[1,0,0],[0,1,0],[1,1,0],[0,0,1],[1,0,1],[0,1,1],[1,1,1]].map(p=>p.map(v=>v*1000))
  const faces=[[0,2,1],[1,2,3],[4,5,6],[5,7,6],[0,1,4],[1,5,4],[2,6,3],[3,6,7],[0,4,2],[2,4,6],[1,3,5],[3,7,5]]
  const columns=rows=>[0,1,2].flatMap(c=>rows.map((r,i)=>(r[c]-(i?rows[i-1][c]:0)+65536)%65536))
  const bytes=Buffer.concat([Buffer.from(new Uint32Array([8,12]).buffer),Buffer.from(new Float32Array([0,0,0,.01]).buffer),Buffer.from(new Uint16Array([...columns(points),...columns(faces)]).buffer)])
  const store=at=>JSON.stringify([{mesh:gzipSync(bytes).toString('base64'),at}])
  const model=await readModel(store([[0,0,0],[20,0,0]]))
  assert.equal(sizeText(model.size),'30 × 10 × 10 mm')
  assert.equal(model.spots.length,2*12*9)
  assert.equal(model.lines.length,2*12*6) // the diagonals inside flat faces are not drawn
  assert.deepEqual([...model.normals.slice(0,3)].map(Math.abs),[0,0,1])
  await assert.rejects(readModel(JSON.stringify([{mesh:gzipSync(bytes.subarray(0,60)).toString('base64'),at:[[0,0,0]]}])),/Unreadable/)
})

import * as air from '../src/utils/airbags.js'
import { merge as mergeData, baseOf as baseData } from '../src/utils/audio.js'

const airData = () => ({format:'garage-1',release:'r',docs:[],log:[],checks:{},rows:['Plan','Stages','Audio gear','Parts','Tools','Issues'].map(k=>({id:k,k,t:k,n:'',s:'',q:'',...(k==='Stages'&&{tasks:[],done:[]})}))})

test('only the front seats count as airbag connectors, and only where they are unplugged',()=>{
  const seat={title:'Left seat · Remove'}
  assert.equal(air.connectorAt(seat,{text:'Tilt the seat. Unlock and disconnect plug connection 2.'}),'Left seat')
  assert.equal(air.connectorAt(seat,{text:'Unplug it. **Airbag connector:** write it down.'}),'Left seat')
  assert.equal(air.connectorAt(seat,{text:'Lift the seat out.'}),null)
  assert.equal(air.connectorAt({title:'Left under-seat woofer · Remove and swap'},{text:'Unlock and disconnect plug connection 3.'}),null)
  assert.equal(air.connectorAt({title:'Left door card · Remove'},{text:'Unlock and disconnect plug connection.'}),null)
})
test('steps that switch the battery on ask for the check, and steps that switch it off do not',()=>{
  for (const text of ['Reconnect the battery negative. Check for 12 V.','**Stop:** check. Only then reconnect the battery so the seat can be moved.','Battery negative off. Fit the 100 A fuse, then reconnect.','Seat connectors are locked before the battery goes back on','Run the window fully up and down.']) assert.ok(air.batteryGoesOn({text}),text)
  for (const text of ['Battery connected: move the seat forward.','Battery negative still off. Fit the main fuse.','Disconnect the battery negative.']) assert.ok(!air.batteryGoesOn({text}),text)
  assert.ok(air.batteryGoesOff({text:'Disconnect the battery negative (AIR step).'}))
  assert.ok(air.batteryGoesOff({text:'Battery negative off and insulated.'}))
  assert.ok(!air.batteryGoesOff({text:'Battery negative still off. Fit the main fuse.'}))
})
test('a connector stays listed until it is checked, and the battery state follows',()=>{
  let d=air.logUnplugged(air.setBatteryOff(airData()),'Left seat','Session 1')
  assert.deepEqual(air.unplugged(d),[{name:'Left seat',where:'Session 1'}])
  assert.ok(air.batteryIsOff(d))
  assert.equal(air.logUnplugged(d,'Left seat','Session 2'),d)
  const two=air.logUnplugged(d,'Right seat','Session 2'), one=air.confirmConnected(two,['Left seat'])
  assert.deepEqual(air.unplugged(one).map(x=>x.name),['Right seat'])
  assert.ok(air.batteryIsOff(one),'battery stays off while another connector is unplugged')
  d=air.confirmConnected(one,['Right seat'])
  assert.deepEqual(air.unplugged(d),[]); assert.ok(!air.batteryIsOff(d))
})
test('a check on one device never clears a connector it had not seen',()=>{
  const start=air.logUnplugged(airData(),'Left seat','Session 1'), base=baseData(start)
  const phone=air.logUnplugged(start,'Right seat','Session 2'), mac=air.confirmConnected(start,['Left seat'])
  for (const joined of [mergeData(base,phone,mac),mergeData(base,mac,phone)]) assert.deepEqual(air.unplugged(joined).map(x=>x.name),['Right seat'])
})

test('the car map follows sessions by name, shows partial work and survives new sessions',()=>{
  const item = n => ({key:'k'+n,label:'Job '+n,mark:'m'+n})
  const plan = [
    {title:'Session 1 · Left front cabin',items:[item(1),item(2)]},
    {title:'Session 9Z · Strip and survey',items:[item(3)]},
    {title:'Session 5B · Drill, deaden and close',items:[item(4)]},
    {title:'Session 12 · Something new',items:[item(5)]},
  ]
  const fresh = carMap(plan,{done:{}})
  assert.equal(fresh.next.short,'Session 1')
  assert.equal(fresh.areas.leftFront.state,'todo')
  assert.equal(fresh.areas.bench.sessions[0].headline,'Something new is next')
  const part = carMap(plan,{done:{k1:'m1',k3:'m3'}})
  assert.equal(part.areas.leftFront.state,'started')
  assert.equal(part.next.job,'Job 2')
  assert.equal(part.areas.rear.state,'started')
  assert.equal(part.finished,1)
  const all = carMap(plan,{done:Object.fromEntries([1,2,3,4,5].map(n=>['k'+n,'m'+n]))})
  assert.equal(all.next,null)
  assert.equal(all.areas.rear.state,'done')
  assert.deepEqual(Object.keys(all.areas),Object.keys(areaNames))
})

test('a dwell timer follows the clock while the phone sleeps, then counts how far over it is',()=>{
  const t = startDwell(120,'Iron X','n08',1000)
  assert.equal(dwellNow(t,1000).remaining,120)
  const slept = dwellNow(t,1000+90500)
  assert.equal(slept.remaining,30)
  assert.equal(slept.done,false)
  const late = dwellNow(t,1000+200000)
  assert.deepEqual([late.remaining,late.done,late.over],[0,true,80])
  assert.equal(dwellNow(addTime(t,60,1000+200000),1000+200000).remaining,60)
  assert.equal(dwellNow(addTime(t,60,1000),1000).remaining,180)
  assert.deepEqual(readDwell(JSON.stringify(t),50000),t)
  assert.equal(readDwell(JSON.stringify(t),1000+120000+601000),null)
  assert.equal(readDwell('nonsense',0),null)
})

test('the system diagram reads from a guide, ignores broken data and joins the right boxes',()=>{
  const node = (id,side,row) => ({id,side,row,name:id,sub:'',facts:[['Fuse','1 A']]})
  const view = {title:'Test',nodes:[node('a','left',0),node('b','right',0),node('c','left',2),node('d','wide',3)],
    links:[{from:'a',to:'b'},{from:'a',to:'c'},{from:'b',to:'c',drop:true},{from:'c',to:'d'},{from:'c',to:'b'}]}
  const doc = map => [{title:'x',figures:{'system-map':typeof map==='string' ? map : JSON.stringify(map)}}]
  assert.equal(readSystem(doc({views:[view]})).views[0].nodes.length,4)
  assert.equal(readSystem([{title:'x'}]),null)
  assert.equal(readSystem(doc('{broken')),null)
  assert.equal(readSystem(doc({views:[{...view,links:[{from:'a',to:'missing'}]}]})),null)
  const {boxes,links,height} = layout(view,338)
  assert.equal(boxes.b.x,188)
  assert.equal(boxes.d.w,338)
  assert.equal(height,boxes.d.y+boxHeight(338))
  assert.equal(links[0].d,'M150 41H179')
  assert.equal(links[1].d,'M75 82V'+(boxes.c.y-9))
  assert.equal(links[2].d,'M188 41H75V'+(boxes.c.y-9))
})

test('photo sync never drops a photo the server has not seen, and follows deletes from another device',()=>{
  const p = (id,waiting,note='') => ({id,session:'Session 1 · Left',job:'',note,taken:'2026-12-2'+id.length,waiting})
  const local = [p('new','add'),p('kept'),p('noted','note','mine'),p('missing'),p('deleted'),p('deletedWhileWaiting','add'),p('bin','remove')]
  const cloud = {photos:[p('kept'),p('noted',undefined,'theirs'),p('other'),p('bin')],removed:['deleted','deletedWhileWaiting']}
  const r = compare(local,cloud), ids = x => x.map(y => y.id||y)
  assert.deepEqual(ids(r.send),['new'])
  assert.deepEqual(ids(r.notes),['noted'])
  assert.deepEqual(ids(r.save),['other'])
  assert.deepEqual(ids(r.remove),['bin'])
  assert.deepEqual(r.drop,['deleted','deletedWhileWaiting'])
  assert.deepEqual(ids(compare([p('kept')],{photos:[p('kept',undefined,'changed')],removed:[]}).save),['kept'])
})
test('photos group in plan order even if a session is renamed',()=>{
  const p = (id,session,taken) => ({id,session,taken})
  const g = bySession([p('c','','3'),p('b','Session 2 · Old name','2'),p('a','Session 1 · Left','1'),p('d','Session 1 · Left','0')],['Session 1 · Left','Session 2 · New name','Session 3 · X'])
  assert.deepEqual(g.map(x=>[x.title,x.photos.map(y=>y.id)]),[['Session 1 · Left',['d','a']],['Session 2 · New name',['b']],['Other photos',['c']]])
})

test('only changes that can alter the signal or power path ask for a path review',()=>{
  const row=(k,t,n,more)=>({id:'r',k,t,n,s:'On hand',q:'1',...more})
  const cable=row('Parts','Kolossus 1/0 AWG','Main feed to VFDB2'), fuse=row('Parts','VANL1 main fuse','250 A ANL'), gear=row('Audio gear','ARC Audio Nighthawk','Sub amp')
  assert.ok(changesPaths(cable,{...cable,t:'Kolossus 4 AWG'}))
  assert.ok(changesPaths(fuse,{...fuse,n:'200 A ANL'}))
  assert.ok(changesPaths(fuse,null))
  assert.ok(changesPaths(gear,{...gear,t:'Another amp'}))
  assert.ok(changesPaths(null,gear))
  assert.ok(changesPaths(row('Plan','Rear','HELIX line output'),row('Plan','Rear','KLAR-NET line output')))
  for(const [before,after] of [
    [cable,{...cable,n:cable.n+'. Bought locally.',q:'2'}],
    [gear,{...gear,s:'Installed'}],
    [null,row('Parts','M6 screw','McMaster')],
    [null,row('Parts','Conductor Pro mount · Rev A','Fit check',{s:'Print'})],
    [row('Parts','Bumper-edge trim','Mock-up'),null],
    [null,row('Parts','Front guard','All TPU 95A or an ASA wall')],
    [row('Parts','Front guard','Clear of the Nighthawk'),row('Parts','Front guard','Hold',{printJob:{tracked:true}})],
    [row('Tools','Nighthawk jig','PLA'),row('Tools','Nighthawk jig','V Eight too')]
  ]) assert.equal(changesPaths(before,after),false)
})
