<script setup>
defineOptions({name:'RegistryView'})
import {ref} from 'vue'
import {paths} from '../api'
import {can,state} from '../stores/workspace'
import {label,time} from '../utils/labels'
import ActionForm from '../components/ActionForm.vue'
const dialog=ref()
const text=['name','名称',''],min=['minTemp','最低温度 (℃)',2],max=['maxTemp','最高温度 (℃)',8]
function create(type) {
  const allowed=state.products.filter(p=>p.enabled)
  const templates={
    products:['新增产品',[text,[...min.slice(0,2),-50],[...max.slice(0,2),100]]],
    devices:['登记设备',[['deviceId','设备编号',''],['productId','已赋能产品',allowed[0]?.productId,allowed.map(p=>({id:p.productId,name:p.name}))],
      ['kind','接入类型','DIRECT',['DIRECT','GATEWAY','CHILD']],['gatewayId','上级网关（子设备必填，其余选填）','',state.devices.filter(d=>d.kind==='GATEWAY').map(d=>d.deviceId)],
      ['secret','设备密钥（至少 8 位）','','secret'],['validUntil','校准到期时间（ISO 8601，选填）','']]],
    assets:['新增资产',[text,['kind','资产类型','WAREHOUSE',['WAREHOUSE','TRUCK','CABINET','QUARANTINE']]]],
    policies:['发布策略',[text,min,max,['durationSec','持续超限 (秒)',600,'int'],['recoverSec','连续恢复 (秒)',300,'int'],['maxGapSec','最大采样间隔 (秒)',300,'int'],['coveragePct','覆盖率下限 (%)',95]]]
  }
  const [title,fields]=templates[type]
  dialog.value.show(title,paths[type],fields)
}
function bind(a) {
  const devices=state.devices.filter(d=>d.kind!=='GATEWAY'&&!state.assets.some(a=>a.bindings.some(b=>b.deviceId===d.deviceId))).map(d=>d.deviceId)
  dialog.value.show('绑定探头',paths.assets+'/bindings',[['deviceId','可用探头',devices[0],devices]],{assetId:a.assetId})
}
</script>
<template>
  <ActionForm ref="dialog"/>
  <template v-if="$route.name==='devices'">
    <section><div class="bar"><h2>温湿度产品</h2><el-button v-if="can('ADMIN')" type="primary" @click="create('products')">新增产品</el-button></div>
      <el-table :data="state.products"><el-table-column prop="name" label="产品名称"/><el-table-column label="量程 (℃)"><template #default="{row}">{{row.minTemp}} 至 {{row.maxTemp}}</template></el-table-column>
        <el-table-column prop="modelVersion" label="模型版次"/><el-table-column label="时序表"><template #default="{row}"><span v-if="row.enabled" class="badge">已赋能</span><button v-else-if="can('ADMIN')" @click="dialog.show('赋能产品',paths.products+'/empower/'+row.productId)">赋能产品</button></template></el-table-column>
      </el-table>
    </section>
    <section><div class="bar"><h2>设备档案</h2><el-button v-if="can('ADMIN')" type="primary" @click="create('devices')">登记设备</el-button></div>
      <el-table :data="state.devices"><el-table-column type="expand"><template #default="{row}"><pre>{{JSON.stringify(row.shadow,null,2)}}</pre></template></el-table-column>
        <el-table-column prop="deviceId" label="设备编号" min-width="140"/><el-table-column label="类型"><template #default="{row}">{{label(row.kind)}}</template></el-table-column>
        <el-table-column prop="gatewayId" label="上级网关"/><el-table-column label="产品"><template #default="{row}">{{state.products.find(p=>p.productId===row.productId)?.name}}</template></el-table-column>
        <el-table-column label="校准有效期" min-width="175"><template #default="{row}">{{time(row.validUntil)}}</template></el-table-column>
      </el-table>
    </section>
  </template>
  <section v-else-if="$route.name==='assets'">
    <div class="bar"><h2>资产与探头</h2><el-button v-if="can('OPERATOR')" type="primary" @click="create('assets')">新增资产</el-button></div>
    <el-table :data="state.assets"><el-table-column prop="name" label="资产名称"/><el-table-column label="类型"><template #default="{row}">{{label(row.kind)}}</template></el-table-column>
      <el-table-column label="必需探头" min-width="140"><template #default="{row}">{{row.bindings.map(b=>b.deviceId).join('、')||'未绑定'}}</template></el-table-column>
      <el-table-column v-if="can('OPERATOR')" label="操作"><template #default="{row}"><button @click="bind(row)">绑定探头</button></template></el-table-column>
    </el-table>
  </section>
  <section v-else>
    <div class="bar"><h2>已发布策略</h2><el-button v-if="can('QC')" type="primary" @click="create('policies')">发布策略</el-button></div>
    <el-table :data="state.policies"><el-table-column prop="name" label="名称" min-width="122"/><el-table-column label="温度 (℃)"><template #default="{row}">{{row.minTemp}} – {{row.maxTemp}}</template></el-table-column>
      <el-table-column prop="durationSec" label="超限 (秒)"/><el-table-column prop="recoverSec" label="恢复 (秒)"/><el-table-column prop="maxGapSec" label="间隔 (秒)"/><el-table-column prop="coveragePct" label="最低覆盖 (%)" min-width="120"/><el-table-column prop="policyVersion" label="版本"/>
    </el-table>
  </section>
</template>
