import { pathToFileURL } from 'node:url'
import { http } from './client.js'

const START_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/
const RUN_ID = /^[A-Za-z0-9-]{1,61}$/
const DEVICE_ID = /^[A-Za-z0-9_-]{1,48}$/
const NORMAL_TEMPERATURE = 4.5
const HOT_TEMPERATURE = 10.2
const HUMIDITY = 65

const PROFILES = {
  quick: { stepMs: 1000, points: 12, hotFromMs: 2000, hotToMs: 10000 },
  standard: { stepMs: 30000, points: 80, hotFromMs: 600000, hotToMs: 1500000 },
}

function parseStartTime(value) {
  if (typeof value !== 'string' || !START_TIME.test(value)) {
    throw new Error('startTime 必须是带时区的 ISO 时间，例如 2026-12-06T01:00:00Z')
  }
  const ms = Date.parse(value)
  if (!Number.isFinite(ms)) throw new Error('startTime 不是有效时间')
  return ms
}

function getProfile(profile) {
  const config = PROFILES[profile]
  if (!config) throw new Error(`未知模拟模式: ${profile}，可选 quick 或 standard`)
  return config
}

export function buildReplay({ deviceId, startTime, runId, profile } = {}) {
  const config = getProfile(profile)
  if (typeof deviceId !== 'string' || !DEVICE_ID.test(deviceId)) {
    throw new Error('deviceId 必须是 1-48 位英文字母、数字、下划线或连字符')
  }
  if (typeof runId !== 'string' || !RUN_ID.test(runId)) {
    throw new Error('runId 必须是 1-61 位英文字母、数字或连字符')
  }
  const startMs = parseStartTime(startTime)

  const points = []
  for (let i = 0; i < config.points; i++) {
    const offset = i * config.stepMs
    const hot = offset >= config.hotFromMs && offset < config.hotToMs
    points.push({
      messageId: `${runId}-${i}`,
      deviceId,
      schemaVersion: '1.0',
      sampledAt: new Date(startMs + offset).toISOString(),
      isBackfill: true,
      sourceType: 'SIMULATOR',
      measurements: {
        temperature: hot ? HOT_TEMPERATURE : NORMAL_TEMPERATURE,
        humidity: HUMIDITY,
      },
    })
  }

  const originals = new Map(points.map((message) => [message.messageId, message]))

  // 任务单写“第 2 与第 3 条”。这里按发送列表位置理解：交换下标 1、2。
  const second = points[1]
  points[1] = points[2]
  points[2] = second

  const messages = [...points]
  for (let i = 0; i < 5; i++) {
    messages.push(structuredClone(originals.get(`${runId}-${i}`)))
  }
  return messages
}

function summarizeReplay(messages) {
  const seen = new Map()
  for (const message of messages) {
    if (!seen.has(message.messageId)) seen.set(message.messageId, message)
  }
  const points = [...seen.values()]
  return {
    total: messages.length,
    unique: points.length,
    duplicates: messages.length - points.length,
    hot: points.filter((message) => message.measurements.temperature === HOT_TEMPERATURE).length,
  }
}

export function summarizeReceipts(messages, receipts) {
  if (!Array.isArray(receipts) || receipts.length !== messages.length) {
    const received = Array.isArray(receipts) ? receipts.length : 0
    throw new Error(`回执数量与发送数量不一致：发送 ${messages.length} 条，收到 ${received} 条`)
  }
  let accepted = 0
  let duplicated = 0
  let rejected = 0
  const failedIds = []

  for (let i = 0; i < messages.length; i++) {
    const receipt = receipts[i]
    if (receipt && receipt.code === 200) {
      if (receipt.duplicate === true) duplicated += 1
      else accepted += 1
    } else {
      rejected += 1
      failedIds.push(receipt?.messageId || messages[i].messageId)
    }
  }
  return { accepted, duplicated, rejected, failedIds }
}

function usage() {
  console.log('用法: node simulator/replay.js <quick|standard> <deviceId> <startTime> <runId> [--send]')
  console.log('示例: node simulator/replay.js quick truck-01 2026-12-06T01:00:00Z demo01')
  console.log('startTime 必须带时区；不加 --send 不会发起网络请求。')
}

async function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) {
    usage()
    return
  }

  const send = argv.includes('--send')
  const args = argv.filter((arg) => arg !== '--send')
  if (args.length !== 4) {
    usage()
    throw new Error('参数数量不正确')
  }

  const [profile, deviceId, startTime, runId] = args
  const config = getProfile(profile)
  const startMs = parseStartTime(startTime)
  const windowEndMs = startMs + config.points * config.stepMs

  if (windowEndMs > Date.now()) {
    throw new Error(`拒绝生成尚未发生的采样窗口：窗口结束 ${new Date(windowEndMs).toISOString()} 晚于当前时间`)
  }

  const messages = buildReplay({ deviceId, startTime, runId, profile })
  const stats = summarizeReplay(messages)

  if (!send) {
    console.log(`设备编号: ${deviceId}`)
    console.log(`模拟模式: ${profile}`)
    console.log(`runId: ${runId}`)
    console.log(`时间窗口: ${new Date(startMs).toISOString()} ~ ${new Date(windowEndMs).toISOString()}`)
    console.log(`报文总数量: ${stats.total}`)
    console.log(`唯一采样数量: ${stats.unique}`)
    console.log(`重复报文数量: ${stats.duplicates}`)
    console.log(`高温采样点: ${stats.hot}`)
    console.log('未发送（加 --send 才会提交到本机接口）')
    console.log('样例:')
    console.log(JSON.stringify(messages.slice(0, 3), null, 2))
    return
  }

  let receipts
  try {
    receipts = await http(messages)
  } catch (error) {
    const extra = error?.errorCode ? ` ${error.errorCode}` : ''
    const code = error?.code ? `（${error.code}${extra}）` : ''
    throw new Error(`发送失败${code}: ${error?.message || error}`)
  }

  const result = summarizeReceipts(messages, receipts)

  console.log(`设备编号: ${deviceId}`)
  console.log(`模拟模式: ${profile}`)
  console.log(`发送总数量: ${stats.total}`)
  console.log(`唯一采样数量: ${stats.unique}`)
  console.log(`高温采样点: ${stats.hot}`)
  console.log(`新接收数量: ${result.accepted}`)
  console.log(`重复消息数量: ${result.duplicated}`)
  console.log(`拒绝消息数量: ${result.rejected}`)
  console.log(`失败消息编号: ${result.failedIds.length ? result.failedIds.join(', ') : '无'}`)

  if (result.rejected > 0) process.exitCode = 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(`错误: ${error?.message || error}`)
    process.exitCode = 1
  })
}