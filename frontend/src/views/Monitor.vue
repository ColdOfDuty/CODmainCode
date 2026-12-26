<script setup>
defineOptions({name:'MonitorView'})
import {computed,ref,watch} from 'vue'
import {RadioTower,Truck,ShieldAlert,ClipboardCheck} from '@lucide/vue'
import {state} from '../stores/workspace'
import {history} from '../api/telemetry'
import {time,label} from '../utils/labels'
import TemperatureChart from '../components/TemperatureChart.vue'
const minutes=ref(30),device=ref(''),rows=ref([])
const probes=computed(()=>state.devices.filter(d=>d.kind!=='GATEWAY'))
const metrics=computed(()=>[
  ['在线探头',probes.value.filter(d=>d.shadow.online).length+' / '+probes.value.length,RadioTower,'devices'],
  ['在途批次',state.batches.filter(b=>b.status==='IN_TRANSIT').length,Truck,'trips'],
  ['未关闭告警',state.alerts.filter(a=>a.live).length,ShieldAlert,'alerts'],
  ['待质控复核',state.batches.filter(b=>b.status==='WAIT_REVIEW').length,ClipboardCheck,'receipt']
])
let generation=0
watch([device,minutes,()=>state.serial],async()=>{
  if(!probes.value.length)return
  if(!device.value){device.value=probes.value.find(d=>d.deviceId==='truck-01')?.deviceId||probes.value[0].deviceId;return}
  const serial=++generation
  const data=await history(device.value,minutes.value)
  if(generation===serial)rows.value=data
},{immediate:true})
</script>
<template>
  <div class="metrics">
    <router-link v-for="[title,value,icon,path] in metrics" :key="path" :to="'/'+path">
      <component :is="icon"/><span>{{title}}</span><strong>{{value}}</strong>
    </router-link>
  </div>
  <div class="split">
    <section>
      <div class="bar"><h2>温度趋势</h2>
        <el-select v-model="device" aria-label="探头"><el-option v-for="d in probes" :key="d.deviceId" :value="d.deviceId"/></el-select>
        <el-select v-model="minutes" aria-label="时间范围"><el-option v-for="m in [5,30,60,1440]" :key="m" :value="m" :label="m===1440?'近一天':'近 '+m+' 分钟'"/></el-select>
      </div>
      <TemperatureChart :rows="rows"/>
    </section>
    <section>
      <div class="bar"><h2>近期告警</h2><router-link to="/alerts">全部记录 →</router-link></div>
      <div v-for="a in state.alerts.slice(0,3)" :key="a.alertId" class="alertline">
        <span class="badge" :class="{warn:a.live}">{{label(a.status)}}</span>
        <strong>{{state.batches.find(b=>b.batchId===a.batchId)?.name}} · {{a.peak}} ℃</strong>
        <p>{{time(a.triggeredAt)}}</p>
      </div>
      <el-empty v-if="!state.alerts.length" description="暂无温控告警" :image-size="72"/>
    </section>
  </div>
  <section>
    <div class="bar"><h2>探头读数</h2><router-link to="/devices">设备档案 →</router-link></div>
    <div class="scroll probe-grid"><table>
      <thead><tr><th>探头编号</th><th>所属资产</th><th>状态</th><th>温度</th><th>相对湿度</th><th>采样时间</th><th>来源</th></tr></thead>
      <tbody><tr v-for="d in probes" :key="d.deviceId">
        <td><button @click="device=d.deviceId">{{d.deviceId}}</button></td>
        <td>{{state.assets.find(a=>a.bindings.some(b=>b.deviceId===d.deviceId))?.name||'未绑定'}}</td>
        <td><span class="badge" :class="{off:!d.shadow.online}">{{d.shadow.online?'在线':'缺测'}}</span></td>
        <td>{{d.shadow.measurements?.temperature??'—'}} ℃</td><td>{{d.shadow.measurements?.humidity??'—'}} %</td>
        <td>{{time(d.shadow.sampledAt)}}</td><td>{{d.shadow.sourceType==='SIMULATOR'?'模拟器':d.shadow.sourceType||'—'}}</td>
      </tr></tbody>
    </table></div>
    <el-empty v-if="!probes.length" description="请先登记设备"/>
  </section>
</template>
