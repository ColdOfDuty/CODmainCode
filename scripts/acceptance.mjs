import assert from 'node:assert/strict'
import {setTimeout as wait} from 'node:timers/promises'
import {createHash, randomUUID} from 'node:crypto'
import {api,sample,http,channel} from '../simulator/client.js'
let token
async function call(path,body,key=randomUUID(),auth=token) {
  const res=await fetch(api+path,{method:body?'POST':'GET',body:JSON.stringify(body),
    headers:{Authorization:'Bearer '+auth,'Content-Type':'application/json','Idempotency-Key':key}})
  if(res.ok && path.endsWith('/download')) return Buffer.from(await res.arrayBuffer())
  const reply=await res.json()
  assert.equal(reply.code,res.status)
  if(!res.ok) throw Object.assign(Error(path+' '+reply.msg),reply)
  return reply.data
}
async function until(fn,desc) {
  for(let i=0;i<60;i++) {
    const v=await fn()
    if(v)return v
    await wait(300)
  }
  throw Error('等待超时 '+desc)
}
const login=async(tenantId='demo',username='admin')=>(await call('/auth/login',{tenantId,username,password:'ColdDemo24!'})).token
token=await login()
const other=await login('other'),viewer=await login('demo','viewer')
const health=await call('/system/health')
assert.ok(Object.values(health).every(Boolean),JSON.stringify(health))
console.log('中间件',health)
const batches='/coldchain/batches'
const entry={name:'鲜奶联调 '+new Date().toLocaleTimeString(),quantity:20,policyId:'demo-fast'}
await assert.rejects(call(batches,entry,undefined,viewer),{code:403})
const device='store-01'
const broker=await channel(device,'mqtt')
const probe=sample(device)
try {
  const result=await broker.send(probe)
  assert.equal((await broker.send(probe)).eventId,result.eventId)
} finally {await broker.close()}
await assert.rejects(http({...probe,measurements:{...probe.measurements,temperature:5}}),{code:409})
const shadow=()=>call('/iot/shadow/'+device)
await until(async()=>(await shadow()).messageId===probe.messageId,'MQTT 影子')
const packet=Array.from({length:50},(_,i)=>sample(device,i<3?999:5,Date.now()-60000,true))
const results=await http(packet)
assert.equal(results.filter(r=>r.code===200).length,47)
const query=()=>call('/tdengine/telemetry/range',{deviceId:device,startTime:new Date(Date.now()-120000).toISOString(),endTime:new Date().toISOString()})
await until(async()=>(await query()).filter(r=>packet.some(p=>p.messageId===r.messageId)).length===47,'同毫秒多报文')
assert.equal((await shadow()).messageId,probe.messageId)
assert.equal((await http(sample(device,4,Date.now()+600000))).quality,'CLOCK_DRIFT')
console.log('MQTT 回执、去重、冲突、50 条批量 47 入库、影子保护通过')
const read=async b=>call('/trace/'+b.traceCode)
const inspection={quantity:20,temperature:4.5,seal:'INTACT'}
async function flow(mode) {
  let b=await call(batches,entry)
  const path=batches+'/'+b.batchId
  const move=async (url,data)=>b=await call(url,{...data,version:b.version})
  const hand=path+'/handoffs'
  const key=randomUUID(),inbound={...inspection,action:'INBOUND',assetId:'warehouse',version:0}
  b=await call(hand,inbound,key)
  assert.deepEqual(await call(hand,inbound,key),b)
  await assert.rejects(call(hand,{...inbound,temperature:5},key),{code:409})
  const trip=await call('/coldchain/trips',{driver:'陈师傅',assetId:'truck',batchId:b.batchId,version:b.version})
  async function span(d,values,interval) {
    for(const temp of values) {
      const s=sample(d,temp)
      await http(s)
      await until(async()=>(await call('/iot/shadow/'+d)).messageId===s.messageId,d)
      if(values.length>1) await wait(interval)
    }
  }
  if(mode!=='reject') await span('warehouse-01',[4,4,5,4,5],400)
  const load={...inspection,action:'LOAD',sender:'库管',receiver:'司机',version:b.version}
  const concurrent=await Promise.allSettled([call(hand,load),call(hand,load)])
  assert.equal(concurrent.filter(r=>r.status==='fulfilled').length,1,JSON.stringify(concurrent))
  assert.equal(concurrent.find(r=>r.reason).reason.code,409)
  b=concurrent.find(r=>r.value).value
  const events='/coldchain/trips/'+trip.tripId+'/events'
  await move(events,{action:'DEPART'})
  const started=Date.now()
  if(mode==='normal') await span('truck-01',[4,4,4,5,5],450)
  if(mode==='hot') {
    await span('truck-01',[10,10,11,11,10],1400)
    await span('truck-01',[5,5,4,4],1300)
    await until(async()=>(await read(b)).alerts[0]?.recoveredAt,'持续超限与恢复')
  }
  await move(events,{action:'ARRIVE'})
  await move(path+'/receipts',{...inspection,assetId:'store',seal:mode==='reject'?'BROKEN':'INTACT'})
  if(mode!=='normal') {
    assert.equal(b.status,'WAIT_REVIEW')
    await assert.rejects(call(path+'/complete',{version:b.version}),{code:409})
    if(mode==='hot') {
      const alerts=(await read(b)).alerts
      assert.equal(alerts.length,1)
      assert.ok(b.risks.includes('OPEN_ALERT'))
      const actions='/alerts/'+alerts[0].alertId+'/actions'
      for(const action of ['ACK','HANDLE','RETEST','CLOSE']) await call(actions,{action,note:'联调确认',temperature:5})
      assert.equal((await read(b)).alerts[0].status,'CLOSED')
    }
    await move(path+'/receipts/review',{decision:mode==='reject'?'REJECT':'APPROVE',note:'复核证据已查验',assetId:mode==='reject'?'hold':'store'})
    if(mode==='reject') {
      assert.equal(b.status,'REJECTED')
      assert.equal((await read(b)).stages.at(-1).kind,'QUARANTINE')
      console.log('拒收留置通过',b.traceCode)
      return
    }
  }
  assert.equal(b.status,'IN_CABINET',JSON.stringify(b))
  await move(path+'/complete',{})
  const report=await call('/reports/generate',{batchId:b.batchId})
  const download='/reports/'+report.reportId+'/download'
  const pdf=await call(download)
  assert.equal(pdf.toString('ascii',0,4),'%PDF')
  assert.equal(createHash('sha256').update(pdf).digest('hex'),report.sha256)
  for(const url of [download,path,'/trace/'+b.traceCode,'/iot/shadow/'+device]) await assert.rejects(call(url,undefined,undefined,other),{code:404})
  const signed=(await read(b)).timeline
  const late=sample('truck-01',5,started+100,true)
  await http(late)
  await http(late)
  const revised=await until(async()=>{const r=await read(b);return r.reports.length>=2?r:null},'报告修订')
  assert.deepEqual(revised.timeline,signed)
  assert.equal(revised.reports[0].revision,2)
  if(mode==='hot'){
    await wait(1200)
    const final=await read(b)
    assert.deepEqual(final.alerts.map(a=>a.status),['CLOSED'],'补传不可重开同一已闭环告警')
  }
  assert.deepEqual(await call(download),pdf)
  console.log(mode,'并发交接、签收、出柜、报告修订、租户隔离通过',b.traceCode)
}
for(const mode of (process.argv.length>2?process.argv.slice(2):['normal','hot','reject'])) await flow(mode)
console.log('PASS')
