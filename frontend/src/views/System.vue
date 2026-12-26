<script setup>
defineOptions({name:'SystemView'})
import {onMounted,ref} from 'vue'
import {get} from '../api'
import {can,state} from '../stores/workspace'
import {time,label} from '../utils/labels'
import ActionForm from '../components/ActionForm.vue'
const health=ref({}),audit=ref([]),failures=ref([]),dialog=ref()
async function load(){
  const [status,log,failed]=await Promise.all([get('/system/health'),
    can('QC')?get('/system/audit'):[],can('ADMIN')?get('/system/failures'):[]])
  health.value=status
  audit.value=log
  failures.value=failed
}
onMounted(load)
</script>
<template>
  <ActionForm ref="dialog" @done="load"/>
  <section><div class="bar"><h2>{{state.user.tenantId}} / {{state.user.username}} · {{label(state.user.role)}}</h2><button @click="load">检查连接</button><a href="/swagger-ui/index.html" target="_blank" rel="noopener">接口文档 ↗</a></div>
    <div class="actions"><span v-for="(ok,name) in health" :key="name" class="badge" :class="{warn:!ok}">{{name}} · {{ok?'正常':'不可用'}}</span></div>
  </section>
  <section v-if="can('ADMIN')"><h2>消费失败记录 · {{failures.length}}</h2>
    <div v-for="r in failures" :key="r.id" class="line">{{r.topic}} · {{r.reason}} <button v-if="!r.replayed" @click="dialog.show('重放消息','/system/failures/'+r.id+'/replay')">重放</button><span v-else>已排队</span></div>
  </section>
  <section v-if="can('QC')"><h2>最近操作</h2>
    <el-table :data="audit"><el-table-column label="时间" min-width="180"><template #default="{row}">{{time(row.createdAt)}}</template></el-table-column><el-table-column prop="actor" label="操作人"/><el-table-column prop="operation" label="接口" min-width="270"/><el-table-column prop="status" label="状态码"/></el-table>
  </section>
</template>
