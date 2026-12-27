<script setup>
import {computed, onBeforeUnmount, ref, shallowRef, watch} from 'vue'
import {get, paths, post} from '../api'
import {asset, batch as listedBatch, can, refresh, state} from '../stores/workspace'
import {label, time} from '../utils/labels'

const target = ref()
const trace = shallowRef()
const loading = ref(false)
const loadError = ref('')
const listError = ref(false)
const outcome = ref('')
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

const decision = ref('')
const assetId = ref('')
const note = ref('')
const saving = ref(false)
const submitError = ref('')
let attempt

const complete = computed(() => {
  const info = details.value
  return Number.isSafeInteger(batch.value?.version) && batch.value.version >= 0 &&
    receipt.value?.actor && Number.isFinite(Date.parse(receipt.value.createdAt)) &&
    Number.isInteger(info?.quantity) && info.quantity === batch.value.quantity &&
    Number.isFinite(info.temperature) && info.seal && Array.isArray(info.risks)
})
const current = computed(() => {
  if (batch.value?.status !== 'WAIT_REVIEW') return false
  const row = listedBatch(batch.value.batchId)
  return row?.status === 'WAIT_REVIEW' && row.traceCode === batch.value.traceCode &&
    !(row.version > batch.value.version)
})
const kind = computed(() => ({APPROVE: 'CABINET', REJECT: 'QUARANTINE'})[decision.value])
const destinations = computed(() => state.assets.filter(a =>
  a.kind === kind.value && a.assetId && Array.isArray(a.bindings) &&
  a.bindings.some(b => b?.deviceId && (b.live === 1 || b.live === true) && b.endTime == null &&
    (b.assetId == null || b.assetId === a.assetId))))
const destination = computed(() => destinations.value.find(a => a.assetId === assetId.value))
const canSubmit = computed(() => can('QC') && !saving.value && !loading.value && !outcome.value &&
  complete.value && current.value && kind.value && destination.value && note.value.trim().length > 0)

function resetDraft() {
  decision.value = assetId.value = note.value = submitError.value = ''
  attempt = undefined
}
watch([() => state.user, () => state.user?.role], resetDraft)
watch(decision, () => {
  assetId.value = submitError.value = ''
  attempt = undefined
})
watch(destination, option => {
  if (!option) assetId.value = ''
})

function show({batchId, traceCode}) {
  if (saving.value) return
  outcome.value = ''
  target.value = {batchId, traceCode}
  load()
}

function close() {
  sequence++
  resetDraft()
  target.value = trace.value = undefined
  loading.value = false
  listError.value = false
  loadError.value = outcome.value = ''
}
onBeforeUnmount(close)

async function load(syncList = false) {
  const turn = ++sequence
  const {batchId, traceCode} = target.value
  resetDraft()
  trace.value = undefined
  loading.value = true
  loadError.value = ''
  listError.value = false
  const [detail, list] = await Promise.allSettled([
    get('/trace/' + encodeURIComponent(traceCode)),
    syncList ? refresh() : undefined
  ])
  if (turn !== sequence) return
  loading.value = false
  listError.value = list.status === 'rejected'
  const result = detail.value
  if (detail.status === 'rejected') {
    loadError.value = outcome.value ? '详情刷新失败，请重新加载。' : '复核依据加载失败，请重试。'
  } else if (!batchId || !traceCode || result?.batch?.batchId !== batchId || result.batch.traceCode !== traceCode) {
    loadError.value = '追溯信息与所选批次不符，请重新加载。'
  } else {
    trace.value = result
  }
}

// ActionForm only exposes show/done. Keep its key-per-payload rule while handling
// validation and the result of the write separately from subsequent reads.
async function submit() {
  if (!canSubmit.value) return
  const {batchId, version} = batch.value
  const body = {version, decision: decision.value, assetId: assetId.value, note: note.value.trim()}
  const payload = JSON.stringify(body)
  if (attempt?.payload !== payload) attempt = {payload, key: crypto.randomUUID()}
  const turn = sequence
  const name = destination.value.name
  const expected = body.decision === 'APPROVE' ? 'IN_CABINET' : 'REJECTED'
  saving.value = true
  submitError.value = ''
  try {
    const result = await post(paths.batches + '/' + encodeURIComponent(batchId) + '/receipts/review', body, attempt.key)
    if (turn !== sequence) return
    outcome.value = result?.batchId === batchId && result.status === expected
      ? label(body.decision) + '成功 · 去向 ' + name + '（' + body.assetId + '）'
      : '返回结果与本次裁决不符，请核查最新状态，勿重复提交。'
  } catch {
    if (turn === sequence) submitError.value = '未能确认裁决结果，请核对后重试。'
    return
  } finally {
    saving.value = false
  }
  await load(true)
}
defineExpose({show})
</script>

<template>
  <div class="evidence">
    <el-drawer :model-value="!!target" title="门店复核依据" size="min(640px, 100vw)" header-class="receipt-header"
      :show-close="!saving" :close-on-press-escape="!saving" :close-on-click-modal="!decision"
      destroy-on-close @close="close">
      <p v-if="outcome" role="status" class="outcome">{{ outcome }}</p>
      <div v-if="listError" role="alert">
        <p class="danger">工作台数据刷新失败，请重新加载。</p>
        <el-button v-if="!loadError" @click="load(true)">重新加载</el-button>
      </div>
      <div v-if="loading" role="status">
        <p>正在加载复核依据…</p>
        <el-skeleton :rows="5" animated/>
      </div>
      <div v-else-if="loadError" role="alert">
        <p class="danger">{{ loadError }}</p>
        <el-button @click="load(true)">重新加载</el-button>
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
        <div v-if="!outcome && !listError" class="block">
          <p v-if="!current" role="status">批次状态或版本已变化，请重新查看。</p>
          <template v-else-if="!complete">
            <p class="danger" role="alert">验收记录或批次版本不完整，暂时无法复核。</p>
            <el-button @click="load(true)">重新加载</el-button>
          </template>
          <p v-else-if="!can('QC')">仅质控员和管理员可提交裁决。</p>
          <form v-else @submit.prevent="submit">
            <div class="heading">
              <h3>质控裁决</h3>
              <el-radio-group v-model="decision" aria-label="复核结论" :disabled="saving">
                <el-radio-button value="APPROVE">批准签收</el-radio-button>
                <el-radio-button value="REJECT">拒收留置</el-radio-button>
              </el-radio-group>
            </div>
            <template v-if="kind">
              <label v-if="destinations.length">{{ label(kind) }}
                <el-select v-model="assetId" :aria-label="label(kind)" :disabled="saving" placeholder="请选择已绑定探头的去向">
                  <el-option v-for="option in destinations" :key="option.assetId" :value="option.assetId"
                    :label="option.name + ' · ' + option.assetId"/>
                </el-select>
              </label>
              <p v-else class="danger" role="alert">暂无已绑定探头的{{ label(kind) }}，请先完成绑定。</p>
              <label>质控意见
                <el-input v-model="note" aria-label="质控意见" type="textarea" :rows="2" maxlength="80" show-word-limit
                  placeholder="请填写裁决依据" :disabled="saving" required/>
              </label>
              <p v-if="submitError" class="danger" role="alert">{{ submitError }}</p>
              <div class="actions">
                <el-button :disabled="saving" @click="close">取消</el-button>
                <el-button native-type="submit" :type="decision === 'APPROVE' ? 'primary' : 'danger'"
                  :loading="saving" :disabled="!canSubmit">确认{{ label(decision) }}</el-button>
              </div>
            </template>
          </form>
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
.outcome { background: #edf5f7; padding: 10px 12px; color: var(--ink); border-radius: 8px; margin: 0 0 12px; }
form { gap: 12px; }
form .actions { margin-top: 0; }
form label { min-width: 0; }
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
