import { connectAsync } from 'mqtt'
import { randomUUID } from 'node:crypto'

export const api = process.env.API || 'http://127.0.0.1:8080/api/v1'
const secret = process.env.DEVICE_SECRET || 'probe-demo'
export function sample(deviceId, temperature=4.5, at=Date.now(), isBackfill=false) {
  return {
    deviceId, messageId:randomUUID(), schemaVersion:'1.0',
    ...(process.env.SUB_DEVICE ? { subDeviceId:process.env.SUB_DEVICE } : {}),
    sampledAt:new Date(at).toISOString(), isBackfill, sourceType:'SIMULATOR',
    measurements:{temperature, humidity:65.2, doorStatus:'CLOSED', batteryPct:90}
  }
}

export async function http(data, password=secret) {
  const res=await fetch(api+'/iot/telemetry',{
    method:'POST',body:JSON.stringify(data),
    headers:{'Content-Type':'application/json','X-Device-Id':(Array.isArray(data)?data[0]:data).deviceId,'X-Device-Secret':password}
  })
  const reply=await res.json()
  if(!res.ok) throw Object.assign(new Error(reply.msg),reply)
  return reply.data
}

export async function channel(device,protocol) {
  if(protocol==='http') return { send:data=>http(data), close:async()=>{} }
  if(protocol!=='mqtt') throw Error('Choose mqtt or http')
  const topic='/v1/devices/'+device+'/datas'
  const client=await connectAsync(process.env.MQTT_URL||'mqtt://127.0.0.1:11883',{
    protocolVersion:4,username:device,password:secret,reconnectPeriod:0,connectTimeout:8000
  })
  await client.subscribeAsync(topic+'Ack',{qos:1})
  function send(data) {
    return new Promise((resolve,reject)=>{
      function finish(err,result) {
        clearTimeout(timer)
        client.off('message',ack)
        if(err) reject(err)
        else resolve(result)
      }
      function ack(t,buf) {
        const reply=JSON.parse(buf.toString())
        if(reply.messageId===data.messageId) finish(reply.code===200?null:Error(JSON.stringify(reply)),reply)
      }
      const timer=setTimeout(()=>finish(Error('应用回执超时')),15000)
      client.on('message',ack)
      client.publish(topic,JSON.stringify(data),{qos:1},err=>{if(err)finish(err)})
    })
  }
  return {send,close:()=>client.endAsync(true)}
}
