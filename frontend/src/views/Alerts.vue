<script setup>
defineOptions({name:'AlertsView'})
import {ref} from 'vue'
import ActionForm from '../components/ActionForm.vue'
import {batch,can,state} from '../stores/workspace'
import {label,time} from '../utils/labels'
const dialog=ref()
const action=a=>({OPEN:'ACK',ACKED:'HANDLE',HANDLED:'RETEST',RETESTED:'CLOSE'}[a.status])
function act(a) {
  const op=action(a)
  const fields=[['note','处置说明','']]
  if(op==='RETEST')fields.push(['temperature','复测温度 (℃)',4.5])
  dialog.value.show(label(op),'/alerts/'+a.alertId+'/actions',fields,{action:op})
}
</script>
<template>
  <ActionForm ref="dialog"/>
  <section>
    <div class="bar"><h2>温控告警</h2><span>未关闭 {{state.alerts.filter(a=>a.live).length}} 条</span></div>
    <el-table :data="state.alerts" row-key="alertId">
      <el-table-column type="expand"><template #default="{row}">
        <div v-for="entry in row.actions" :key="entry.id" class="line">{{time(entry.createdAt)}} · {{label(entry.action)}} · {{entry.actor}} · {{entry.note}} {{entry.temperature!=null?entry.temperature+' ℃':''}}</div>
        <p v-if="!row.actions.length">暂无处置记录</p>
      </template></el-table-column>
      <el-table-column label="货品" min-width="150"><template #default="{row}"><router-link :to="{name:'trace',query:{code:batch(row.batchId)?.traceCode}}">{{batch(row.batchId)?.name}}</router-link></template></el-table-column>
      <el-table-column label="触发时间" min-width="175"><template #default="{row}">{{time(row.triggeredAt)}}</template></el-table-column>
      <el-table-column label="最高温度 / 超限时长" min-width="165"><template #default="{row}">{{row.peak}} ℃ · {{(row.overMs/1000).toFixed(1)}} 秒</template></el-table-column>
      <el-table-column label="恢复时间" min-width="175"><template #default="{row}">{{time(row.recoveredAt)}}</template></el-table-column>
      <el-table-column label="状态" width="95"><template #default="{row}"><span class="badge" :class="{warn:row.live}">{{label(row.status)}}</span></template></el-table-column>
      <el-table-column label="操作" width="108"><template #default="{row}"><button v-if="row.live && (can('QC') || (can('OPERATOR')&&action(row)!=='CLOSE'))" @click="act(row)">{{label(action(row))}}</button></template></el-table-column>
    </el-table>
  </section>
</template>
