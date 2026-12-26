// Run after npm ci in frontend. Regenerate the HTTP, MQTT and Kafka contracts together.
import {writeFile,mkdir} from 'node:fs/promises'
import {stringify} from '../frontend/node_modules/yaml/dist/index.js'
import {routes,fields} from './catalog.mjs'
async function write(path,value) {
  const url=new URL(path,import.meta.url)
  await mkdir(new URL('.',url),{recursive:true})
  await writeFile(url,path.endsWith('.yaml')?stringify(value,{lineWidth:110,aliasDuplicateObjects:false}):JSON.stringify(value,null,2)+'\n')
}
const integers='version quantity durationSec recoverSec maxGapSec batteryPct'.split(' ')
const datetime=['startTime','endTime','sampledAt','validUntil','occurredAt','createdAt','receivedAt','triggeredAt','recoveredAt']
function prop(k,mod) {
  let [description,example,values]=fields[k]
  if(k==='kind'&&mod==='Asset'){description='资产类型';example='WAREHOUSE';values=['WAREHOUSE','TRUCK','CABINET','QUARANTINE']}
  if(k==='action'&&mod==='Alert'){example='ACK';values=['ACK','HANDLE','RETEST','CLOSE']}
  if(k==='action'&&mod==='TransportEvent'){example='DEPART';values=['DEPART','ARRIVE']}
  if(k==='assetId'&&mod==='TransportEvent')example='truck'
  if(k==='assetId'&&mod==='Receipt')example='store'
  if(k==='assetId'&&mod==='Transport')description+='，INBOUND 时必填'
  const type=integers.includes(k)?'integer':typeof example
  return {type,description,example,...(values?{enum:values}:{}),...(datetime.includes(k)?{format:'date-time'}:{}),
    ...(k==='measurements'?shape('temperature humidity doorStatus? batteryPct?'):{}),
    ...(['batteryPct','humidity','coveragePct'].includes(k)?{minimum:0,maximum:100}:{}),
    ...(type==='integer'&&k!=='batteryPct'?{minimum:k==='version'?0:1}:{})}
}
function shape(keys,mod) {
  const parts=keys.split(' ').filter(Boolean)
  const required=parts.filter(k=>!k.endsWith('?'))
  return {type:'object',...(required.length?{required}:{}),properties:Object.fromEntries(parts.map(s=>{
    const key=s.replace('?','')
    return [key,prop(key,mod)]
  }))}
}
const t='2026-12-06T01:10:00.000Z'
const sample={messageId:'msg-001',deviceId:'truck-01',sampledAt:t,schemaVersion:'1.0',isBackfill:false,sourceType:'SIMULATOR',measurements:fields.measurements[1]}
const payload={...sample,probeId:'truck-01',productId:'p1',quality:'VALID',receivedAt:t}
const actor={tenantId:'demo',username:'admin',role:'ADMIN'}
const product={tenantId:'demo',productId:'p1',name:'温湿度探头',minTemp:-50,maxTemp:100,modelVersion:1,enabled:1}
const shadow={...payload,online:true}
const device={tenantId:'demo',deviceId:'truck-01',kind:'DIRECT',productId:'p1',gatewayId:null,validUntil:fields.validUntil[1],shadow}
const policy={tenantId:'demo',name:'快速演示',policyId:'demo-fast',minTemp:2,maxTemp:8,durationSec:6,recoverSec:4,maxGapSec:8,coveragePct:60,policyVersion:1}
const batch={batchId:'batch-a',tenantId:'demo',policyId:'demo-fast',name:'鲜奶',quantity:20,version:0,status:'CREATED',traceCode:'COD-batch-a',createdAt:t}
const trip={tripId:'trip-a',tenantId:'demo',batchId:'batch-a',assetId:'truck',driver:'陈师傅',status:'READY'}
const binding={assetId:'warehouse',deviceId:'warehouse-01',startTime:t,endTime:null,live:1}
const asset={tenantId:'demo',name:'一号冷库',assetId:'warehouse',kind:'WAREHOUSE'}
const alert={alertId:'alert-a',batchId:'batch-a',stageId:'stage-a',tenantId:'demo',ruleName:'TEMPERATURE',severity:'SEVERE',status:'OPEN',triggeredAt:t,recoveredAt:null,peak:11,overMs:6100,live:1}
const report={reportId:'report-a',batchId:'batch-a',revision:1,createdAt:t,sha256:'a'.repeat(64)}
const accepted={code:200,eventId:'event-a',messageId:'msg-001',quality:'VALID',duplicate:false}
const rows=[{deviceId:'truck-01',sampledAt:t,messageId:'msg-001',receivedAt:t,quality:'VALID',isBackfill:false,sourceType:'SIMULATOR',...sample.measurements}]
const stats={totalMs:8000,validMs:7000,missingMs:1000,overMs:0,coveragePct:87.5,minTemp:4,maxTemp:5,triggered:null,recovered:null}
const stage={stageId:'stage-a',batchId:'batch-a',kind:'TRUCK',assetId:'truck',startTime:t,endTime:null,live:1,probes:['truck-01']}
const record={id:'handoff-a',actor:'admin',action:'LOADED',createdAt:t,batchId:'batch-a',details:{quantity:20,temperature:4,seal:'INTACT',sender:'张三',receiver:'李四'}}
const detail={batch:{...batch,version:2,status:'LOADED'},stages:[stage],timeline:[record]}
const trace={...detail,stages:[{...stage,samples:rows,stats}],policy,alerts:[{...alert,actions:[]}],reports:[report]}
const responses=[
  [product],product,{...product,tableName:'cod.m_p1_v1'},[device],{...device,shadow:undefined},shadow,rows,
  [{...asset,bindings:[binding]}],asset,binding,[policy],policy,[batch],batch,detail,
  {...batch,status:'IN_WAREHOUSE',version:1},[{...trip,events:[{id:'ev-a',tripId:'trip-a',action:'DEPART',createdAt:t}]}],trip,
  {...batch,status:'IN_TRANSIT',version:3},{...batch,status:'WAIT_REVIEW',version:5,risks:['OPEN_ALERT']},
  {...batch,status:'IN_CABINET',version:6},{...batch,status:'COMPLETED',version:7},
  [{...alert,actions:[{id:'op-a',alertId:'alert-a',action:'ACK',actor:'admin',note:'已核对',temperature:null,createdAt:t}]}],{...alert,status:'ACKED'},
  trace,report,null,[{id:'1',tenantId:'demo',actor:'admin',requestId:'r1',operation:'POST /api/v1/auth/login',status:200,createdAt:t}],
  [{id:'failure-a',topic:'cod.iot.telemetry.accepted',routeKey:'truck-01',reason:'TDengine error',createdAt:t,replayed:0}],
  {queued:true},{mysql:true,kafka:true,tdengine:true,bifromq:true,redis:true},{user:actor,token:'session-example'},{loggedOut:true},actor,accepted
]
const meanings={revision:'报告版次',sha256:'PDF 字节摘要',id:'记录标识',alertId:'告警标识',stageId:'监测阶段标识',tripId:'运输任务标识',reportId:'报告标识',traceCode:'唯一追溯码',status:'当前状态或 HTTP 状态码',live:'活动记录为 1，结束后为空',quality:'VALID、UNCALIBRATED 或 CLOCK_DRIFT',online:'15 秒内有有效实时采样',triggered:'达到超限门槛时间，Unix 毫秒或空',recovered:'达到恢复门槛时间，Unix 毫秒或空',enabled:'1 已赋能，0 未赋能',duplicate:'是否命中去重记录',actions:'处置流水',risks:'验收风险代码',receivedAt:'接入时间',createdAt:'记录时间',actor:'操作人',requestId:'请求标识',eventId:'事件标识',peak:'最高温度 ℃',policyVersion:'策略版本',modelVersion:'模型版本',replayed:'已重放标记',stats:'有效区间统计',details:'交接提交时的原始证据',data:'业务结果',code:'HTTP 或逐条状态码',msg:'提示信息'}
function inferred(x,k='') {
  const description=meanings[k]||fields[k]?.[0]||(k.endsWith('Ms')?'时长，毫秒':k)
  if(Array.isArray(x)) return {type:'array',items:x.length?inferred(x[0]):{},description}
  if(x===null)return {type:['live','triggered','recovered','temperature'].includes(k)?'number':'string',nullable:true,description}
  if(typeof x==='object')return {type:'object',properties:Object.fromEntries(Object.entries(x).filter(([,v])=>v!==undefined).map(([key,v])=>[key,inferred(v,key)])),description}
  return {type:typeof x,description,...(datetime.includes(k)?{format:'date-time'}:{}),...(['live','triggered','recovered','endTime','recoveredAt','minTemp','maxTemp','temperature','gatewayId'].includes(k)?{nullable:true}:{})}
}
const doc={openapi:'3.0.3',info:{title:'ColdOfDuty 智慧冷链平台',version:'1.1.0',description:'登录后使用 Authorize 输入 token。写操作须带 Idempotency-Key，重试沿用原值。标识符均用字符串，时间输入带时区，输出 UTC。'},servers:[{url:'/api/v1'}],paths:{},
  components:{securitySchemes:{bearer:{type:'http',scheme:'bearer'},device:{type:'apiKey',in:'header',name:'X-Device-Id'},secret:{type:'apiKey',in:'header',name:'X-Device-Secret'}},schemas:{}}}
const errors={400:['INVALID_INPUT','请求参数或报文格式错误'],401:['UNAUTHORIZED','缺少有效身份'],403:['FORBIDDEN','无权操作'],404:['NOT_FOUND','不存在或不可访问'],409:['BATCH_VERSION_CONFLICT','版本、状态、消息编号或幂等键冲突'],503:['UNAVAILABLE','依赖服务不可用，使用原键重试']}
for(const [code,[errorCode,msg]] of Object.entries(errors)){
  const example={code:Number(code),msg,requestId:'req-002',data:{errorCode}}
  doc.components.responses??={}
  doc.components.responses['Error'+code]={description:msg,content:{'application/json':{schema:inferred(example),example}}}
}
const examples=[]
for(const [i,[mod,verb,path,label,keys,roles]] of routes.entries()){
  const ingest=mod==='Ingest',login=path==='auth/login',write=roles&&verb==='POST'
  const parameters=Array.from(path.matchAll(/\{(\w+)\}/g),([,name])=>({in:'path',required:true,name,schema:{type:'string'},example:({traceCode:'COD-batch-a',reportId:'report-a',deviceId:'truck-01',productId:'p1'})[name]||'batch-a'}))
  if(write)parameters.push({in:'header',required:true,name:'Idempotency-Key',schema:{type:'string',maxLength:100},example:'cod-write-'+i})
  const data=responses[i],example={code:200,msg:'success',requestId:'req-001',data}
  const schema=inferred(example)
  if(ingest)schema.properties.data={oneOf:[inferred(accepted),{type:'array',items:{type:'object',properties:{...inferred(accepted).properties,errorCode:{type:'string'},msg:{type:'string'}}}}]}
  const content=data===null?{'application/pdf':{schema:{type:'string',format:'binary'}}}:{'application/json':{schema,example}}
  const op={tags:[mod],summary:label,operationId:mod+i,parameters,security:login?[]:ingest?[{device:[],secret:[]}]:[{bearer:[]}],
    description:(login?'公开':ingest?'设备双请求头，单条或 1–200 条数组。批量请查看每一项 code。':roles?'权限 ADMIN '+roles.replace('ADMIN',''):'任意登录用户')+(path.endsWith('/actions')?'。CLOSE 仅 QC 或 ADMIN。':''),
    responses:{200:{description:label+'成功',content},...Object.fromEntries(Object.keys(errors).map(c=>[c,{$ref:'#/components/responses/Error'+c}]))}}
  const req=shape(keys,path.includes('trips')?'TransportEvent':mod)
  const body=Object.fromEntries(Object.entries(req.properties).filter(([k])=>req.required?.includes(k)||k==='assetId').map(([k,f])=>[k,f.example]))
  if(i===17)body.version=1
  if(i===18)body.version=2
  if(i===19)body.version=4
  if(i===20)body.version=5
  if(i===21)body.version=6
  if(keys) op.requestBody={required:true,content:{'application/json':{schema:ingest?{oneOf:[req,{type:'array',minItems:1,maxItems:200,items:req}]}:req,example:body}}}
  doc.paths['/'+path]??={}
  doc.paths['/'+path][verb.toLowerCase()]=op
  const headers=login?{}:ingest?{'X-Device-Id':'truck-01','X-Device-Secret':'probe-demo'}:{Authorization:'Bearer <token>'}
  if(write)headers['Idempotency-Key']='cod-write-'+i
  examples.push({label,method:verb,url:'/api/v1/'+parameters.reduce((p,s)=>p.replace('{'+s.name+'}',s.example),path),headers,...(keys?{body}:{}),result:data===null?'application/pdf':example})
}
await write('openapi.yaml',doc)
await write('examples/http.json',examples)
await write('mqtt/telemetry.json',sample)
await write('mqtt/ack.json',accepted)
const envelope={eventId:'event-a',schemaVersion:'1.0',tenantId:'demo',requestId:'req-001',occurredAt:t}
for(const [eventType,p] of Object.entries({'cod.iot.telemetry.accepted':payload,'cod.iot.telemetry.stored':payload,'cod.cc.batch.stage.changed':detail.batch,'cod.alert.lifecycle.changed':alert,'cod.trace.report.revised':{...report,revision:2}})){
  const event={...envelope,eventType,payload:p}
  await write('events/'+eventType+'.json',event)
}
await write('examples/websocket.json',{subscribe:{token:'<token>',deviceId:'truck-01'},reply:{type:'TELEMETRY_UPDATED',eventId:'event-a',timestamp:t,data:payload}})
console.log(routes.length,'operations',Object.keys(doc.paths).length,'paths')
