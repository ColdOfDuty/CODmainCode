<script setup>
import {computed, onBeforeUnmount, ref, shallowRef, watch} from 'vue'
import {get, paths, post} from '../api'
import {asset, batch as listedBatch, can, refresh, state} from '../stores/workspace'
import {clock, label, time} from '../utils/labels'

const target = ref()
const trace = shallowRef()
const loading = ref(false)
const loadError = ref('')
const listError = ref(false)
const outcome = ref('')
const conflict = ref('')
// Keep known-stale revisions locked even if the drawer is closed and reopened.
const staleVersions = new Map()
const changedMessage = '批次状态或版本已变化，原裁决已失效，请重新查看复核依据。'
const updatedAt = ref(0)
const updating = ref(false)
const monitorError = ref('')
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
    Number.isFinite(info.temperature) && ['INTACT', 'BROKEN'].includes(info.seal) && Array.isArray(info.risks)
})
const listed = computed(() => target.value && listedBatch(target.value.batchId))
const current = computed(() => {
  if (batch.value?.status !== 'WAIT_REVIEW') return false
  const row = listed.value
  const stale = staleVersions.get(batch.value.batchId)
  return row?.status === 'WAIT_REVIEW' && row.traceCode === batch.value.traceCode &&
    !(row.version > batch.value.version) && (stale == null || batch.value.version > stale)
})
const kind = computed(() => ({APPROVE: 'CABINET', REJECT: 'QUARANTINE'})[decision.value])
function hasProbe(a) {
  return Array.isArray(a.bindings) && a.bindings.some(binding =>
    binding?.deviceId && (binding.live === 1 || binding.live === true) && binding.endTime == null &&
    (binding.assetId == null || binding.assetId === a.assetId))
}
const destinations = computed(() => state.assets.filter(a => a?.kind === kind.value && a?.assetId && hasProbe(a)))
const destination = computed(() => destinations.value.find(a => a.assetId === assetId.value))
const canSubmit = computed(() => can('QC') && !saving.value && !loading.value && !outcome.value &&
  !listError.value && !conflict.value && !updating.value && !monitorError.value &&
  complete.value && current.value && kind.value && destination.value && note.value.trim().length > 0)

function resetDraft() {
  decision.value = assetId.value = note.value = submitError.value = ''
  attempt = undefined
}
watch([() => state.user, () => state.user?.role], resetDraft)
watch(decision, () => {
  assetId.value = note.value = submitError.value = ''
  attempt = undefined
})
watch(destination, option => {
  if (!option) assetId.value = ''
})
// The shared workspace also refreshes in response to WebSocket messages and polling.
watch(current, (valid, wasValid) => {
  if (wasValid && !valid && batch.value && !saving.value && !outcome.value) invalidate()
})

function show({batchId, traceCode}) {
  if (saving.value) return
  outcome.value = ''
  conflict.value = staleVersions.has(batchId) ? changedMessage : ''
  target.value = {batchId, traceCode}
  load(!!conflict.value)
}

function close() {
  sequence++
  resetDraft()
  target.value = trace.value = undefined
  loading.value = updating.value = listError.value = false
  loadError.value = outcome.value = conflict.value = monitorError.value = ''
}
onBeforeUnmount(close)

// The API interceptor already shows the server's message and handles 401.
// Use inline recovery instructions here, never a second toast.
function errorHint(error, writing = false) {
  switch (error.response?.status) {
    case 400: return writing ? '提交参数有误，请检查去向和质控意见。' : '查询参数有误，请核对追溯码。'
    case 401: return ''
    case 403: return '当前账号没有操作权限，请联系管理员。'
    case 404: return '批次不存在或不可访问，请刷新列表。'
    case 409: return '批次状态或版本已变化，请重新查看。'
    case 503: return '服务暂时不可用，请稍后重试。'
    default: return writing ? '未能确认裁决结果，请核对后重试。' : '复核依据加载失败，请检查连接。'
  }
}

function invalidate(error) {
  const code = error?.response?.data?.data?.errorCode
  // A probe may have been unbound without advancing the batch version.
  if (batch.value?.status === 'WAIT_REVIEW' && !['NO_PROBE', 'KEY_CONFLICT'].includes(code)) {
    staleVersions.set(batch.value.batchId, batch.value.version)
  }
  conflict.value = code === 'NO_PROBE' ? '资产绑定已变化，请重新查看依据并选择去向。' : changedMessage
  return load(true)
}

function matchesSelection(result) {
  const {batchId, traceCode} = target.value
  return batchId && traceCode && result?.batch?.batchId === batchId && result.batch.traceCode === traceCode
}

async function load(syncList = false) {
  const turn = ++sequence
  const {batchId, traceCode} = target.value
  resetDraft()
  trace.value = undefined
  loading.value = true
  updating.value = false
  loadError.value = monitorError.value = ''
  listError.value = false
  const [detail, list] = await Promise.allSettled([
    get('/trace/' + encodeURIComponent(traceCode)),
    syncList ? refresh() : undefined
  ])
  if (turn !== sequence) return
  listError.value = list.status === 'rejected'
  const result = detail.value
  if (detail.status === 'rejected') {
    if (!syncList && detail.reason.response?.status === 409) return invalidate(detail.reason)
    loadError.value = (outcome.value ? '详情刷新失败。' : '') + errorHint(detail.reason)
  } else if (!matchesSelection(result)) {
    loadError.value = '追溯信息与所选批次不符，请重新加载。'
  } else if (outcome.value && result.batch.version <= staleVersions.get(batchId)) {
    loadError.value = '裁决已提交，详情尚未更新，请重新加载。'
  } else {
    // refresh() may have joined a poll that started before the write.
    if (syncList && !listError.value && listed.value?.version < result.batch.version) {
      const [retry] = await Promise.allSettled([refresh()])
      if (turn !== sequence) return
      listError.value = retry.status === 'rejected' || listed.value?.version < result.batch.version
    }
    trace.value = result
    updatedAt.value = Date.now()
    if (!syncList && !current.value) return invalidate()
  }
  loading.value = false
}

// Reuse the workspace refresh cadence. A change in alert lifecycle takes precedence
// over the periodic update. Never replace the signed receipt or the draft version.
watch(() => state.alerts, (next, previous) => {
  if (!current.value || monitorError.value || listError.value || conflict.value || outcome.value) return
  const signature = list => JSON.stringify(list.filter(a => a.batchId === batch.value.batchId)
    .map(a => [a.alertId, a.live, a.status, a.recoveredAt]))
  if (Date.now() - updatedAt.value >= 10000 || signature(next) !== signature(previous)) updateMonitoring()
})

async function updateMonitoring() {
  if (saving.value || updating.value || loading.value) return
  const turn = sequence
  updating.value = true
  try {
    const latest = await get('/trace/' + encodeURIComponent(target.value.traceCode))
    if (turn !== sequence) return
    if (!matchesSelection(latest)) {
      monitorError.value = '追溯信息与所选批次不符，请重新刷新监测。'
      return
    }
    if (latest.batch.version !== batch.value.version || latest.batch.status !== 'WAIT_REVIEW') return invalidate()
    const {policy, stages, alerts} = latest
    trace.value = {...trace.value, policy, stages, alerts}
    updatedAt.value = Date.now()
    monitorError.value = ''
  } catch (error) {
    if (turn !== sequence) return
    if (error.response?.status === 409) return invalidate(error)
    monitorError.value = '监测刷新失败。' + errorHint(error)
  } finally {
    if (turn === sequence) updating.value = false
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
    if (result?.batchId === batchId && result.status === expected &&
      Number.isSafeInteger(result.version) && result.version > version) {
      staleVersions.set(batchId, version)
      outcome.value = label(body.decision) + '成功 · 去向 ' + name + '（' + body.assetId + '）'
    } else {
      outcome.value = '返回结果与本次裁决不符，请核查最新状态，勿重复提交。'
    }
  } catch (error) {
    if (turn !== sequence) return
    const status = error.response?.status
    if (status === 401) return
    if (status === 409 || !current.value) return invalidate(status === 409 ? error : undefined)
    if (status === 403 || status === 404) {
      resetDraft()
      outcome.value = errorHint(error)
    } else {
      submitError.value = errorHint(error, true)
    }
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
      :show-close="!saving" :close-on-press-escape="!saving" :close-on-click-modal="!saving && !decision"
      destroy-on-close @close="close">
      <p v-if="outcome" role="status" class="outcome">{{ outcome }}</p>
      <p v-if="conflict" role="alert" class="outcome danger">{{ conflict }}</p>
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
            <el-button v-if="current && !conflict && !outcome && !listError" link type="primary" :loading="updating"
              :disabled="saving" @click="updateMonitoring">刷新监测</el-button>
          </div>
          <p>更新于 {{ clock(updatedAt) }} · 本地时间</p>
          <p v-if="monitorError" class="danger" role="alert">{{ monitorError }}</p>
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
          <p v-if="batch.status !== 'WAIT_REVIEW'" role="status">当前批次已不在待复核状态。</p>
          <template v-else-if="!current">
            <p class="danger" role="alert">尚未取得一致的最新批次信息，暂时无法复核。</p>
            <el-button @click="load(true)">重新加载</el-button>
          </template>
          <template v-else-if="!complete">
            <p class="danger" role="alert">验收记录或批次版本不完整，暂时无法复核。</p>
            <el-button @click="load(true)">重新加载</el-button>
          </template>
          <p v-else-if="!can('QC')">仅质控员和管理员可提交裁决。</p>
          <el-button v-else-if="conflict" @click="conflict = ''">已重新核对依据，开始新裁决</el-button>
          <form v-else @submit.prevent="submit">
            <div class="heading">
              <h3>质控裁决</h3>
              <el-radio-group v-model="decision" aria-label="复核结论" :disabled="saving">
                <el-radio-button value="APPROVE">批准签收</el-radio-button>
                <el-radio-button value="REJECT" class="reject-choice">拒收留置</el-radio-button>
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
                  :class="{'reject-submit': decision === 'REJECT'}" :loading="saving" :disabled="!canSubmit">确认{{ label(decision) }}</el-button>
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
.evidence :deep(.receipt-header button) { align-items: center; justify-content: center; height: 32px; }
.reject-choice {
  --el-radio-button-checked-bg-color: #a83e21;
  --el-radio-button-checked-border-color: #a83e21;
}
.reject-submit {
  --el-button-bg-color: #a83e21;
  --el-button-border-color: #a83e21;
  --el-button-hover-bg-color: #8b341c;
  --el-button-hover-border-color: #8b341c;
}
.heading { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; }
.heading h2 ~ strong { margin-left: auto; }
.outcome { background: #edf5f7; padding: 10px 12px; color: var(--ink); border-radius: 8px; margin: 0 0 12px; }
.outcome.danger { background: #ffefe3; color: #9c430f; }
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
