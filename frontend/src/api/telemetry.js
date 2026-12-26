import {post} from './index'
export function history(deviceId,minutes=30) {
  return post('/tdengine/telemetry/range',{deviceId,startTime:new Date(Date.now()-minutes*60000).toISOString(),endTime:new Date().toISOString()})
}
