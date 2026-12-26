<script setup>
defineOptions({name:'OperationsView'})
import {ref,computed} from 'vue'
import {useRoute} from 'vue-router'
import ActionForm from '../components/ActionForm.vue'
import {paths} from '../api'
import {state,can,asset} from '../stores/workspace'
import {label,time} from '../utils/labels'
const dialog=ref(),route=useRoute(),search=ref('')
const rows=computed(()=>state.batches.filter(b=>{
  const visible={trips:['IN_WAREHOUSE','LOADED','IN_TRANSIT','ARRIVED'],receipt:['ARRIVED','WAIT_REVIEW','REJECTED','IN_CABINET','COMPLETED']}[route.name]
  return (!visible||visible.includes(b.status))&&(b.name+b.traceCode).includes(search.value)
}))
const trip=b=>state.trips.find(t=>t.batchId===b.batchId)
const pick=kind=>{
  const options=state.assets.filter(a=>a.kind===kind && a.bindings.length).map(a=>({id:a.assetId,name:a.name}))
  return ['assetId',label(kind),options[0]?.id,options]
}
function create(){
  dialog.value.show('创建批次',paths.batches,[['name','货品名称',''],['quantity','数量（箱）',20,'int'],
    ['policyId','温控策略',state.policies[0]?.policyId,state.policies.map(p=>({id:p.policyId,name:p.name}))]])
}
function processBatch(b,decision){
  const base=paths.batches+'/'+b.batchId
  const fixed={version:b.version}
  const inspect=[['quantity','交接数量（箱）',b.quantity,'int'],['temperature','实测温度 (℃)',4.5],['seal','封签状态','INTACT',['INTACT','BROKEN']]]
  const show=(title,url,fields,extra)=>dialog.value.show(title,url,fields,{...fixed,...extra})
  switch(b.status) {
    case 'CREATED':return show('冷库入库',base+'/handoffs',[pick('WAREHOUSE'),...inspect],{action:'INBOUND'})
    case 'IN_WAREHOUSE':
      if(!trip(b)) return show('创建运输任务',paths.trips,[pick('TRUCK'),['driver','司机','']],{batchId:b.batchId})
      return show('装车交接',base+'/handoffs',[...inspect,['sender','交货人',''],['receiver','接货人','']],{action:'LOAD'})
    case 'LOADED':case 'IN_TRANSIT':{
      const depart=b.status==='LOADED'
      return show(depart?'确认发车':'确认到店',paths.trips+'/'+trip(b).tripId+'/events',[],{action:depart?'DEPART':'ARRIVE'})
    }
    case 'ARRIVED': return show('门店验收',base+'/receipts',[...inspect,pick('CABINET')])
    case 'WAIT_REVIEW': return show(label(decision),base+'/receipts/review',[pick(decision==='APPROVE'?'CABINET':'QUARANTINE'),['note','质控意见','']],{decision})
    case 'IN_CABINET': return show('出柜归档',base+'/complete',[])
  }
}
const next=b=>({CREATED:'入库',IN_WAREHOUSE:trip(b)?'装车交接':'创建运输任务',LOADED:'发车',IN_TRANSIT:'到店',ARRIVED:'门店验收',IN_CABINET:'出柜'}[b.status])
</script>
<template>
  <ActionForm ref="dialog"/>
  <section>
    <div class="bar"><h2>{{route.name==='receipt'?'到店批次':route.name==='trips'?'待运与在途批次':'货品批次'}} · {{rows.length}}</h2>
      <el-input v-model="search" clearable placeholder="搜索货品或追溯码" aria-label="搜索货品或追溯码"/>
      <el-button v-if="route.name==='batches' && can('OPERATOR')" type="primary" @click="create">创建批次</el-button>
    </div>
    <el-table :data="rows" row-key="batchId" empty-text="没有符合条件的批次">
      <el-table-column label="货品 / 追溯码" min-width="230"><template #default="{row}"><strong>{{row.name}}</strong><p class="code">{{row.traceCode}}</p></template></el-table-column>
      <el-table-column label="数量" width="90"><template #default="{row}">{{row.quantity}} 箱</template></el-table-column>
      <el-table-column label="状态" width="130"><template #default="{row}"><span class="badge" :class="{warn:['REJECTED','WAIT_REVIEW'].includes(row.status)}">{{label(row.status)}}</span></template></el-table-column>
      <el-table-column v-if="route.name==='trips'" label="司机 / 车辆" min-width="140"><template #default="{row}">{{trip(row)?.driver||'—'}} {{asset(trip(row)?.assetId)}}</template></el-table-column>
      <el-table-column v-else label="建档时间" min-width="165"><template #default="{row}">{{time(row.createdAt)}}</template></el-table-column>
      <el-table-column label="操作" min-width="210"><template #default="{row}">
        <div class="actions">
          <button v-if="next(row)&&can('OPERATOR')" @click="processBatch(row)">{{next(row)}}</button>
          <template v-if="row.status==='WAIT_REVIEW' && can('QC')">
            <button @click="processBatch(row,'APPROVE')">批准签收</button>
            <button class="danger" @click="processBatch(row,'REJECT')">拒收</button>
          </template>
          <router-link :to="{name:'trace',query:{code:row.traceCode}}">追溯</router-link>
        </div>
      </template></el-table-column>
    </el-table>
  </section>
  <section v-if="route.name==='trips'"><h2>运输记录</h2>
    <el-table :data="state.trips"><el-table-column label="批次" min-width="180"><template #default="{row}">{{state.batches.find(b=>b.batchId===row.batchId)?.name}}</template></el-table-column>
      <el-table-column label="车厢"><template #default="{row}">{{asset(row.assetId)}}</template></el-table-column><el-table-column prop="driver" label="司机"/>
      <el-table-column label="状态"><template #default="{row}">{{label(row.status)}}</template></el-table-column>
      <el-table-column label="时间记录" min-width="210"><template #default="{row}"><div v-for="ev in row.events" :key="ev.id">{{ev.action==='DEPART'?'发车':'到店'}} · {{time(ev.createdAt)}}</div></template></el-table-column>
    </el-table>
  </section>
</template>
