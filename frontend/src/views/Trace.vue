<script setup>
defineOptions({name:'TraceView'})
import {computed,ref,watch} from 'vue'
import {useRoute} from 'vue-router'
import {get,download} from '../api'
import {label,time} from '../utils/labels'
import {state,can,asset} from '../stores/workspace'
import ActionForm from '../components/ActionForm.vue'
import TemperatureChart from '../components/TemperatureChart.vue'
const code=ref(useRoute().query.code||''),data=ref(),dialog=ref()
const samples=computed(()=>data.value?.stages.flatMap(s=>s.samples)||[])
let seq=0
async function load(){
  if(!code.value)return
  const turn=++seq
  if(data.value?.batch.traceCode!==code.value)data.value=null
  const response=await get('/trace/'+encodeURIComponent(code.value))
  if(seq===turn)data.value=response
}
watch(()=>state.serial,()=>{
  if(!code.value)code.value=state.batches[0]?.traceCode
  if(!data.value || data.value.batch.traceCode===code.value)load()
},{immediate:true})
</script>
<template>
  <ActionForm ref="dialog" @done="load"/>
  <section>
    <div class="bar"><h2>全程追溯</h2>
      <el-select v-model="code" class="wide" aria-label="追溯码" filterable allow-create placeholder="输入追溯码或选择批次" @change="load">
        <el-option v-for="b in state.batches" :key="b.traceCode" :label="b.name+' · '+b.traceCode" :value="b.traceCode"/>
      </el-select>
      <el-button v-if="data&&(can('QC')||can('OPERATOR'))" type="primary" @click="dialog.show('生成报告','/reports/generate',[],{batchId:data.batch.batchId})">生成报告</el-button>
    </div>
    <el-empty v-if="!data" description="请选择批次"/>
    <template v-else>
      <p>{{data.batch.name}} · {{data.batch.quantity}} 箱 · {{label(data.batch.status)}} · {{data.policy.name}} {{data.policy.minTemp}} 至 {{data.policy.maxTemp}} ℃</p>
      <TemperatureChart :rows="samples" :gap="data.policy.maxGapSec"/>
      <div class="scroll"><table><thead><tr><th>阶段资产</th><th>起始时间</th><th>结束时间</th><th>覆盖率</th><th>超限</th><th>缺测</th></tr></thead>
        <tbody><tr v-for="s in data.stages" :key="s.stageId"><td>{{asset(s.assetId)}}</td><td>{{time(s.startTime)}}</td><td>{{time(s.endTime)}}</td><td>{{s.stats.coveragePct}}%</td><td>{{s.stats.overMs/1000}} 秒</td><td>{{s.stats.missingMs/1000}} 秒</td></tr></tbody>
      </table></div>
    </template>
  </section>
  <div v-if="data" class="split">
    <section><h2>交接时间轴</h2>
      <div class="line">{{time(data.batch.createdAt)}} · 建档</div>
      <details v-for="h in data.timeline" :key="h.id" class="line"><summary>{{time(h.createdAt)}} · {{label(h.action)}} · {{h.actor}}</summary>
        <p v-if="h.details.risks?.length" class="danger">{{h.details.risks.map(label).join('、')}}</p>
        <pre>{{JSON.stringify(h.details,null,2)}}</pre>
      </details>
    </section>
    <section><h2>报告版次</h2><div v-for="r in data.reports" :key="r.reportId" class="line">
      <button @click="download(r.reportId)">下载 PDF · Rev.{{r.revision}}</button>
      <p>{{time(r.createdAt)}}</p><p class="code">SHA-256 · {{r.sha256}}</p>
    </div><p v-if="!data.reports.length">尚未生成报告</p></section>
  </div>
</template>
