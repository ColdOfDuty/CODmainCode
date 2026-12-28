import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { buildReplay, summarizeReceipts } from './replay.js'

const start = '2026-12-06T01:00:00Z'
const base = { deviceId: 'truck-01', startTime: start, runId: 'demo01' }
const replayPath = join(dirname(fileURLToPath(import.meta.url)), 'replay.js')

function uniqueMessages(messages) {
  const seen = new Set()
  const result = []
  for (const message of messages) {
    if (seen.has(message.messageId)) continue
    seen.add(message.messageId)
    result.push(message)
  }
  return result
}

function messagesById(messages) {
  return new Map(uniqueMessages(messages).map((message) => [message.messageId, message]))
}

test('SIM-T01 quick 生成 17 条，12 条唯一', () => {
  const messages = buildReplay({ ...base, profile: 'quick' })
  assert.equal(messages.length, 17)
  assert.equal(new Set(messages.map((message) => message.messageId)).size, 12)
})

test('SIM-T02 standard 生成 85 条，80 条唯一', () => {
  const messages = buildReplay({ ...base, profile: 'standard' })
  assert.equal(messages.length, 85)
  assert.equal(new Set(messages.map((message) => message.messageId)).size, 80)
  assert.equal(messagesById(messages).get('demo01-79').sampledAt, '2026-12-06T01:39:30.000Z')
})

test('SIM-T03 高温区间左闭右开，quick 8 点、standard 30 点', () => {
  const quick = messagesById(buildReplay({ ...base, profile: 'quick' }))
  assert.equal(quick.get('demo01-1').measurements.temperature, 4.5)
  assert.equal(quick.get('demo01-2').measurements.temperature, 10.2)
  assert.equal(quick.get('demo01-9').measurements.temperature, 10.2)
  assert.equal(quick.get('demo01-10').measurements.temperature, 4.5)
  assert.equal([...quick.values()].filter((message) => message.measurements.temperature === 10.2).length, 8)

  const standard = messagesById(buildReplay({ ...base, profile: 'standard' }))
  assert.equal(standard.get('demo01-19').measurements.temperature, 4.5)
  assert.equal(standard.get('demo01-20').measurements.temperature, 10.2)
  assert.equal(standard.get('demo01-49').measurements.temperature, 10.2)
  assert.equal(standard.get('demo01-50').measurements.temperature, 4.5)
  assert.equal([...standard.values()].filter((message) => message.measurements.temperature === 10.2).length, 30)
})

test('SIM-T04 末尾五条是原序号 0-4 的完整副本', () => {
  const messages = buildReplay({ ...base, profile: 'quick' })
  const copies = messages.slice(-5)
  assert.deepEqual(copies.map((message) => message.messageId), ['demo01-0', 'demo01-1', 'demo01-2', 'demo01-3', 'demo01-4'])
  for (let i = 0; i < 5; i++) {
    const original = messages.find((message) => message.messageId === `demo01-${i}`)
    assert.deepEqual(copies[i], original)
    assert.notStrictEqual(copies[i], original)
  }
})

test('SIM-T05 乱序改变了发送顺序，但不改变采样时间', () => {
  const messages = buildReplay({ ...base, profile: 'quick' })
  assert.deepEqual(messages.slice(0, 4).map((message) => message.messageId), ['demo01-0', 'demo01-2', 'demo01-1', 'demo01-3'])
  assert.equal(messages[1].sampledAt, '2026-12-06T01:00:02.000Z')
  assert.equal(messages[2].sampledAt, '2026-12-06T01:00:01.000Z')

  const points = messagesById(messages)
  for (let i = 0; i < 12; i++) {
    assert.equal(points.get(`demo01-${i}`).sampledAt, new Date(Date.parse(start) + i * 1000).toISOString())
  }
})

test('SIM-T06 相同参数重复执行结果完全一致', () => {
  const first = buildReplay({ ...base, profile: 'quick' })
  const second = buildReplay({ ...base, profile: 'quick' })
  assert.deepEqual(first, second)
  assert.equal(JSON.stringify(first), JSON.stringify(second))

  const other = buildReplay({ ...base, runId: 'demo02', profile: 'quick' })
  assert.ok(other.every((message) => message.messageId.startsWith('demo02-')))
})

test('SIM-T07 非法时间参数明确报错，带偏移的时间会转成 UTC', () => {
  for (const startTime of ['', 'not-a-time', '2026-12-06T01:00:00']) {
    assert.throws(() => buildReplay({ ...base, startTime, profile: 'quick' }), /startTime|时间/)
  }

  const messages = buildReplay({ ...base, startTime: '2026-12-06T09:00:00+08:00', runId: 'tz01', profile: 'quick' })
  assert.equal(messages[0].sampledAt, '2026-12-06T01:00:00.000Z')
})

test('SIM-T08 未知模拟模式明确报错', () => {
  assert.throws(() => buildReplay({ ...base, profile: 'unknown' }), /未知模拟模式/)
})

test('公共字段、消息编号和模拟补传标记正确', () => {
  for (const profile of ['quick', 'standard']) {
    const messages = buildReplay({ ...base, profile })
    for (const message of messages) {
      assert.equal(message.deviceId, 'truck-01')
      assert.equal(message.schemaVersion, '1.0')
      assert.equal(message.isBackfill, true)
      assert.equal(message.sourceType, 'SIMULATOR')
      assert.equal(message.measurements.humidity, 65)
      assert.match(message.messageId, /^[A-Za-z0-9_.:-]{1,64}$/)
      assert.ok(message.sampledAt.endsWith('Z'))
      assert.equal('subDeviceId' in message, false)
      assert.ok([4.5, 10.2].includes(message.measurements.temperature))
    }
  }
})

test('SUB_DEVICE 环境变量不会混入直连样例', () => {
  const old = process.env.SUB_DEVICE
  process.env.SUB_DEVICE = 'probe-01'
  try {
    const messages = buildReplay({ ...base, profile: 'quick' })
    assert.ok(messages.every((message) => !('subDeviceId' in message)))
  } finally {
    if (old === undefined) delete process.env.SUB_DEVICE
    else process.env.SUB_DEVICE = old
  }
})

test('回执分类：首次新接收、重复、拒绝与失败编号', () => {
  const messages = buildReplay({ ...base, profile: 'quick' })

  const firstReceipts = messages.map((message, index) => ({
    messageId: message.messageId,
    code: 200,
    duplicate: index >= 12,
  }))
  assert.deepEqual(summarizeReceipts(messages, firstReceipts), {
    accepted: 12,
    duplicated: 5,
    rejected: 0,
    failedIds: [],
  })

  const replayReceipts = messages.map((message) => ({
    messageId: message.messageId,
    code: 200,
    duplicate: true,
  }))
  assert.deepEqual(summarizeReceipts(messages, replayReceipts), {
    accepted: 0,
    duplicated: 17,
    rejected: 0,
    failedIds: [],
  })

  const failed = firstReceipts.map((receipt) => ({ ...receipt }))
  failed[2] = {
    messageId: messages[2].messageId,
    code: 409,
    errorCode: 'MESSAGE_CONFLICT',
    msg: '消息编号重复且内容不同',
  }
  assert.deepEqual(summarizeReceipts(messages, failed), {
    accepted: 11,
    duplicated: 5,
    rejected: 1,
    failedIds: [messages[2].messageId],
  })

  assert.throws(() => summarizeReceipts(messages, firstReceipts.slice(0, -1)), /回执数量/)
})

test('SIM-T09 默认离线运行，不发起网络请求', () => {
  const past = new Date(Date.now() - 60 * 60 * 1000).toISOString()
  const output = execFileSync(process.execPath, [replayPath, 'quick', 'truck-01', past, 'offline01'], {
    encoding: 'utf8',
    env: {
      ...process.env,
      API: 'http://127.0.0.1:1/api/v1',
      SUB_DEVICE: 'should-not-appear',
    },
  })

  assert.match(output, /报文总数量: 17/)
  assert.match(output, /唯一采样数量: 12/)
  assert.match(output, /重复报文数量: 5/)
  assert.match(output, /高温采样点: 8/)
  assert.match(output, /未发送/)
  assert.doesNotMatch(output, /subDeviceId/)
})

test('未来采样窗口被拒绝', () => {
  assert.throws(
    () => execFileSync(process.execPath, [replayPath, 'quick', 'truck-01', '2099-01-01T00:00:00Z', 'future01'], { encoding: 'utf8' }),
    (error) => error.status === 1 && /尚未发生/.test(String(error.stderr)),
  )
})

test('命令行未知模式返回非零退出码', () => {
  assert.throws(
    () => execFileSync(process.execPath, [replayPath, 'bogus', 'truck-01', '2020-01-01T00:00:00Z', 'bad01'], { encoding: 'utf8' }),
    (error) => error.status === 1 && /未知模拟模式/.test(String(error.stderr)),
  )
})