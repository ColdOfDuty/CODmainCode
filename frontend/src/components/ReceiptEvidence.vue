<script setup>
import {computed, onBeforeUnmount, ref, shallowRef} from 'vue'
import {get} from '../api'
import {asset} from '../stores/workspace'
import {label, time} from '../utils/labels'

const target = ref()
const trace = shallowRef()
const loading = ref(false)
const loadError = ref('')
let sequence = 0

const batch = computed(() => trace.value?.batch)
// The API orders the handoffs by creation time, oldest first.
const receipt = computed(() => {
  const events = trace.value?.timeline
  return Array.isArray(events) && events.findLast(event =>
    event?.action === 'WAIT_REVIEW' && (event.batchId == null || event.batchId === batch.value.batchId))
})
const details = computed(() => receipt.value?.details)
const recorded = value => value && Number.isFinite(Date.parse(value)) ? time(value) : '未记录'
const measure = (value, unit) => Number.isFinite(value) ? value + ' ' + unit : '未记录'
const percent = value => Number.isFinite(value) ? value + '%' : '未记录'

// Only the signed receipt describes why the goods were held. Later telemetry can change.
const risks = computed(() => {
  const codes = details.value?.risks
  if (!Array.isArray(codes)) return
  return codes.map(code => {
    if (typeof code !== 'string' || !code.trim()) return '风险代码缺失'
    const text = label(code)
    return typeof text === 'string' && text !== code ? text : '未知风险（' + code + '）'
  })
})
const threshold = computed(() => trace.value?.policy?.coveragePct)
const coverage = computed(() => {
  const stages = trace.value?.stages
  if (!Array.isArray(stages)) return []
  return stages.map(stage => {
    const value = stage?.stats?.coveragePct
    return {
      id: stage?.stageId, kind: label(stage?.kind), name: asset(stage?.assetId), value,
      low: Number.isFinite(value) && Number.isFinite(threshold.value) && value < threshold.value
    }
  })
})

function alertState(alert) {
  if (alert.status === 'CLOSED') return '已关闭'
  if (alert.live !== 1 && alert.live !== true) return '状态未记录'
  return alert.recoveredAt ? '已恢复，未关闭' : '活动中'
}
const alerts = computed(() => {
  const list = trace.value?.alerts
  if (!Array.isArray(list)) return
  return list.map(alert => ({
    ...alert, state: alertState(alert ?? {}),
    seconds: Number.isFinite(alert?.overMs) ? alert.overMs / 1000 : null
  }))
})

function show({batchId, traceCode}) {
  target.value = {batchId, traceCode}
  load()
}

function close() {
  sequence++
  target.value = trace.value = undefined
  loading.value = false
  loadError.value = ''
}
onBeforeUnmount(close)

async function load() {
  const turn = ++sequence
  const {batchId, traceCode} = target.value
  trace.value = undefined
  loading.value = true
  loadError.value = ''
  try {
    const result = await get('/trace/' + encodeURIComponent(traceCode))
    if (turn !== sequence) return
    if (!batchId || !traceCode || result?.batch?.batchId !== batchId || result.batch.traceCode !== traceCode) {
      loadError.value = '追溯信息与所选批次不符，请重新加载。'
      return
    }
    trace.value = result
  } catch {
    if (turn === sequence) loadError.value = '复核依据加载失败，请重试。'
  } finally {
    if (turn === sequence) loading.value = false
  }
}
defineExpose({show})
</script>

<template>
  <div class="evidence">
    <el-drawer :model-value="!!target" title="门店复核依据" size="min(640px, 100vw)" header-class="receipt-header"
      destroy-on-close @close="close">
      <div v-if="loading" role="status">
        <p>正在加载复核依据…</p>
        <el-skeleton :rows="5" animated/>
      </div>
      <div v-else-if="loadError" role="alert">
        <p class="danger">{{ loadError }}</p>
        <el-button @click="load">重新加载</el-button>
      </div>
      <template v-else-if="batch">
        <div class="heading">
          <h2>{{ batch.name }}</h2>
          <span class="badge" :class="{warn: ['WAIT_REVIEW', 'REJECTED'].includes(batch.status)}">{{ label(batch.status) }}</span>
          <strong>{{ measure(batch.quantity, '箱') }}</strong>
        </div>
        <p><span class="field">批次编号</span><span class="code">{{ batch.batchId }}</span></p>
        <p><span class="field">追溯码</span><span class="code">{{ batch.traceCode }}</span></p>

        <div class="block">
          <h3>验收时的风险</h3>
          <template v-if="receipt">
            <p>验收人 {{ receipt.actor || '未记录' }} · 验收时间 {{ recorded(receipt.createdAt) }}</p>
            <dl>
              <div><dt>验收数量</dt><dd>{{ measure(details?.quantity, '箱') }}</dd></div>
              <div><dt>实测温度</dt><dd>{{ measure(details?.temperature, '℃') }}</dd></div>
              <div><dt>封签状态</dt><dd>{{ label(details?.seal) || '未记录' }}</dd></div>
            </dl>
            <div v-if="risks?.length" class="risks">
              <span v-for="(risk, i) in risks" :key="i" class="badge warn">{{ risk }}</span>
            </div>
            <p v-else>{{ risks ? '验收记录中无风险项' : '验收风险未记录' }}</p>
          </template>
          <p v-else class="danger">未找到该批次的待复核验收记录。</p>
        </div>

        <div class="block">
          <div class="heading">
            <h3>当前监测状态</h3>
            <span>策略最低覆盖率 {{ percent(threshold) }}</span>
          </div>
          <div v-for="(stage, i) in coverage" :key="stage.id ?? i" class="coverage" :class="{danger: stage.low}">
            <span>{{ stage.kind || '阶段未记录' }} <small>{{ stage.name }}</small></span>
            <div class="track" aria-hidden="true">
              <span v-if="Number.isFinite(stage.value)" :style="{width: percent(stage.value)}"/>
              <i v-if="Number.isFinite(threshold)" :style="{left: percent(threshold)}"/>
            </div>
            <strong>{{ percent(stage.value) }}</strong>
            <span v-if="stage.low">低于门槛</span>
          </div>
          <p v-if="!coverage.length">阶段覆盖率未记录</p>
          <p v-if="!alerts">告警数据未记录</p>
          <p v-else-if="!alerts.length">暂无告警</p>
          <div v-for="(alert, i) in alerts" :key="alert.alertId ?? i" class="alert">
            <div class="heading">
              <strong>温控告警</strong>
              <span class="badge" :class="{warn: alert.state !== '已关闭'}">{{ alert.state }}</span>
              <span v-if="alert.status !== 'CLOSED'">{{ label(alert.status) || '处理状态未记录' }}</span>
            </div>
            <div class="readings">
              <span>触发时间 {{ recorded(alert.triggeredAt) }}</span>
              <span>恢复时间 {{ recorded(alert.recoveredAt) }}</span>
              <span>最高温度 {{ measure(alert.peak, '℃') }}</span>
              <span>累计超限 {{ measure(alert.seconds, '秒') }}</span>
            </div>
          </div>
        </div>
        <div v-if="batch.status !== 'WAIT_REVIEW'" class="block" role="status">批次状态已变化，无需复核。</div>
        <div v-else-if="!details || !Number.isSafeInteger(batch.version) || batch.version < 0" class="block" role="alert">
          <p class="danger">验收记录或批次版本不完整，暂时无法复核。</p>
          <el-button @click="load">重新加载</el-button>
        </div>
      </template>
    </el-drawer>
  </div>
</template>

<style scoped>
.evidence { display: contents; color: var(--ink); overflow-wrap: anywhere; }
.evidence :deep(.receipt-header) { padding: 10px 20px; margin: 0; height: auto; color: var(--ink); }
.heading { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; }
.heading h2 ~ strong { margin-left: auto; }
.field { display: inline-block; width: 5em; }
.block { margin-top: 18px; border-top: 1px solid var(--line); padding-top: 16px; }
h3 { font-size: 15px; margin: 0; }
dl { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin: 14px 0 0; }
dt { color: var(--muted); font-size: 13px; }
dd { margin: 4px 0 0; font-size: 18px; font-weight: 600; }
.risks { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
h3 + span { color: var(--muted); font-size: 13px; margin-left: auto; }
.coverage { display: grid; align-items: center; grid-template-columns: 30% 1fr 4em 4em; gap: 10px; margin: 12px 0; font-size: 13px; }
.coverage small { color: var(--muted); font-size: 12px; }
.coverage strong { text-align: right; }
.track { height: 7px; position: relative; background: #e9eff1; border-radius: 4px; }
.track span { display: block; height: 100%; border-radius: inherit; background: var(--teal); max-width: 100%; }
.danger .track span { background: #cf6d35; }
.track i { position: absolute; top: -3px; height: 13px; border-left: 2px solid var(--muted); }
.alert { background: #f5f8f9; border-radius: 8px; padding: 12px; margin-top: 12px; font-size: 13px; }
.readings { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(230px, 100%), 1fr)); gap: 6px; margin-top: 8px; }
@media (max-width: 480px) {
  .coverage { grid-template-columns: 1fr auto auto; gap: 6px; }
  .coverage .track { grid-column: 1 / -1; grid-row: 2; margin-bottom: 6px; }
  dd { font-size: 16px; }
}
</style>
