import {parse} from 'yaml'
import {readFile} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {connectAsync} from '../../simulator/node_modules/mqtt/build/index.js'
import {api,http,sample} from '../../simulator/client.js'
import assert from 'node:assert/strict'
import {setTimeout as wait} from 'node:timers/promises'

const origin=new URL(api).origin
const source=await readFile(new URL('../../contracts/openapi.yaml',import.meta.url),'utf8')
const served=await (await fetch(origin+'/contracts/openapi.yaml')).text()
assert.equal(served.replaceAll('\r',''),source.replaceAll('\r',''))
const contract=parse(source)
const auto=await (await fetch(origin+'/v3/api-docs')).json()
const ops=(spec,prefix='')=>Object.entries(spec.paths).flatMap(([path,verbs])=>Object.keys(verbs).map(v=>v+' '+prefix+path)).sort()
assert.deepEqual(ops(contract,'/api/v1'),ops(auto))
console.log('OpenAPI 路径、方法与打包内容一致',ops(auto).length)
let token
async function call(path,body) {
  const res=await fetch(api+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json','Idempotency-Key':randomUUID(),Authorization:'Bearer '+token},body:JSON.stringify(body)})
  const json=await res.json()
  assert.equal(json.code,200,path+' '+json.msg)
  return json.data
}
const login=tenantId=>call('/auth/login',{tenantId,username:'admin',password:'ColdDemo24!'})
token=(await login('demo')).token
const suffix=randomUUID().slice(0,8)
const product=await call('/iot/product',{name:'探头校验 '+suffix,minTemp:-20,maxTemp:60})
const empowered=await call('/iot/product/empower/'+product.productId,{})
assert.match(empowered.tableName,/cod.m_/)
const gatewayId='gw-'+suffix,deviceId='child-'+suffix
const config={productId:product.productId,secret:'test-device-secret'}
await call('/iot/device',{...config,deviceId:gatewayId,kind:'GATEWAY'})
await call('/iot/device',{...config,deviceId,kind:'CHILD',gatewayId})
const asset=await call('/coldchain/assets',{name:'验证库区 '+suffix,kind:'WAREHOUSE'})
await call('/coldchain/assets/bindings',{assetId:asset.assetId,deviceId})
const data={...sample(gatewayId),subDeviceId:deviceId}
await http(data,config.secret)
await assert.rejects(http({...data,subDeviceId:'truck-01'},config.secret),{code:403})
await wait(1000)
assert.equal((await call('/iot/shadow/'+deviceId)).messageId,data.messageId)
console.log('产品赋能、网关、子设备、资产、静态拓扑通过')
const other=(await login('other')).token
const close=await new Promise((resolve,reject)=>{
  const socket=new WebSocket(origin.replace('http','ws')+'/ws/v1/monitor')
  const timer=setTimeout(()=>{socket.close();reject(Error('没有拒绝越权订阅'))},5000)
  socket.onopen=()=>socket.send(JSON.stringify({token:other,deviceId}))
  socket.onclose=e=>{clearTimeout(timer);resolve(e.code)}
})
assert.equal(close,1008)
const client=await connectAsync('mqtt://127.0.0.1:11883',{username:gatewayId,password:config.secret,reconnectPeriod:0,protocolVersion:4})
await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('没有拒绝越权主题')),5000)
  client.on('close',()=>{clearTimeout(timer);resolve()})
  client.subscribe('/v1/devices/truck-01/datasAck',{qos:1},()=>{})
})
await client.endAsync(true)
console.log('WebSocket 跨租户拒绝、MQTT 主题隔离通过')
