import { sample, channel } from './client.js'
import { setTimeout as wait } from 'node:timers/promises'
import { appendFile,readFile,writeFile } from 'node:fs/promises'

const [mode='normal',protocol='mqtt',target='all',limit]=process.argv.slice(2)
const devices=target==='all'?['warehouse-01','truck-01','store-01','hold-01']:[target]
const count=Number(limit || (mode==='normal'?Infinity:mode==='once'?1:12))
const delay=Number(process.env.INTERVAL || 1000)
if(!['normal','once','spike','high','recovery','offline','backfill','duplicate','unordered'].includes(mode)) throw Error('未知模拟场景')
async function simulate(device) {
  if(!/^[A-Za-z0-9_-]+$/.test(device)) throw Error('设备 ID 无效')
  const spool=new URL('./'+device+'.jsonl',import.meta.url)
  const client=mode==='offline'?null:await channel(device,protocol)
  const send=async data=>{
    const result=await client.send(data)
    console.log(device,data.sampledAt,data.measurements.temperature,result.duplicate?'重复':'已接收',result.eventId)
  }
  try {
    if(mode==='backfill') {
      const rows=(await readFile(spool,'utf8')).split('\n').filter(Boolean)
      for(const row of rows) await send(JSON.parse(row))
      await writeFile(spool,'')
      return
    }
    if(mode==='duplicate') {
      const data=sample(device)
      await send(data)
      return await send(data)
    }
    if(mode==='unordered') {
      await send(sample(device))
      return await send(sample(device,6,Date.now()-60000))
    }
    for(let i=0;i<count;i++) {
      const hot=mode==='high'||(mode==='spike' && i<3)
      const temp=hot?10.2:Number((4.5+Math.sin(Date.now()/3500)*0.8).toFixed(2))
      const data=sample(device,temp,Date.now(),mode==='offline')
      if(client) await send(data)
      else await appendFile(spool,JSON.stringify(data)+'\n')
      if(i+1<count) await wait(delay)
    }
  } finally { await client?.close() }
}
await Promise.all(devices.map(simulate))
