import {test} from 'node:test'
import assert from 'node:assert/strict'
import {sample} from './client.js'
test('补报保留原时刻，独立采样使用不同编号',()=>{
  const at=Date.parse('2026-12-06T12:00:00+08:00')
  const a=sample('truck-01',9.5,at,true)
  assert.equal(a.sampledAt,'2026-12-06T04:00:00.000Z')
  assert.equal(a.measurements.temperature,9.5)
  assert.equal(a.sourceType,'SIMULATOR')
  assert.equal(a.isBackfill,true)
  assert.notEqual(a.messageId,sample('truck-01',9.5,at,true).messageId)
})
