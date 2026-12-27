<script setup>
import {computed, onBeforeUnmount, ref, shallowRef} from 'vue'
import {get} from '../api'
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
  <el-drawer :model-value="!!target" title="门店复核依据" size="min(640px, 100vw)" class="evidence"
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
        <h3>原始验收记录</h3>
        <template v-if="receipt">
          <p>验收人 {{ receipt.actor || '未记录' }} · 验收时间 {{ recorded(receipt.createdAt) }}</p>
          <dl>
            <div><dt>验收数量</dt><dd>{{ measure(details?.quantity, '箱') }}</dd></div>
            <div><dt>实测温度</dt><dd>{{ measure(details?.temperature, '℃') }}</dd></div>
            <div><dt>封签状态</dt><dd>{{ label(details?.seal) || '未记录' }}</dd></div>
          </dl>
        </template>
        <p v-else class="danger">未找到该批次的待复核验收记录。</p>
      </div>
      <div v-if="batch.status !== 'WAIT_REVIEW'" class="block" role="status">批次状态已变化，无需复核。</div>
      <div v-else-if="!details || !Number.isSafeInteger(batch.version) || batch.version < 0" class="block" role="alert">
        <p class="danger">验收记录或批次版本不完整，暂时无法复核。</p>
        <el-button @click="load">重新加载</el-button>
      </div>
    </template>
  </el-drawer>
</template>

<style scoped>
.evidence { color: var(--ink); overflow-wrap: anywhere; }
.evidence :deep(.el-drawer__header) { padding: 10px 20px; margin: 0; height: auto; color: var(--ink); }
.heading { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; }
.heading strong { margin-left: auto; }
.field { display: inline-block; width: 5em; }
.block { margin-top: 18px; border-top: 1px solid var(--line); padding-top: 16px; }
h3 { font-size: 15px; margin: 0; }
dl { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin: 14px 0 0; }
dt { color: var(--muted); font-size: 13px; }
dd { margin: 4px 0 0; font-size: 18px; font-weight: 600; }
</style>
