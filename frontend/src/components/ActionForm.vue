<script setup>
import {ref} from 'vue'
import {post} from '../api'
import {refresh} from '../stores/workspace'
import {ElMessage} from 'element-plus'
import {label} from '../utils/labels'
const open=ref(false),busy=ref(false),form=ref({}),action=ref({})
const emit=defineEmits(['done'])
let key,last
function show(title,path,fields=[],fixed={}){
  action.value={title,path,fields}
  form.value={...fixed,...Object.fromEntries(fields.map(([k,,v])=>[k,v]))}
  key=crypto.randomUUID()
  last=null
  open.value=true
}
async function save(){
  if(busy.value)return
  busy.value=true
  const body=Object.fromEntries(Object.entries(form.value).filter(([,v])=>v!=='' && v!=null))
  if(last && last!==JSON.stringify(body)) key=crypto.randomUUID()
  last=JSON.stringify(body)
  try{
    const result=await post(action.value.path,body,key)
    open.value=false
    if(result.risks?.length)ElMessage.warning('转入质控复核 · '+result.risks.map(label).join('、'))
    else ElMessage.success(action.value.title+'成功')
    await refresh()
    emit('done',result)
  }finally{busy.value=false}
}
defineExpose({show})
</script>
<template>
  <el-dialog v-model="open" :title="action.title" width="min(460px,92vw)" :close-on-click-modal="false">
    <form @submit.prevent="save">
      <label v-for="[keyName,title,value,options] in action.fields" :key="keyName">{{title}}
        <el-select v-if="Array.isArray(options)" v-model="form[keyName]" :aria-label="title" placeholder="请选择">
          <el-option v-for="opt in options" :key="opt.id??opt" :value="opt.id??opt" :label="opt.name??label(opt)"/>
        </el-select>
        <el-input-number v-else-if="typeof value==='number'" v-model="form[keyName]" :precision="options==='int'?0:2" :aria-label="title" controls-position="right"/>
        <el-input v-else v-model.trim="form[keyName]" :aria-label="title" :type="options==='secret'?'password':'text'" maxlength="80" :required="!title.includes('选填')"/>
      </label>
      <p v-if="!action.fields?.length">确认执行“{{action.title}}”？</p>
      <div class="actions"><el-button @click="open=false">取消</el-button><el-button type="primary" native-type="submit" :loading="busy">确认提交</el-button></div>
    </form>
  </el-dialog>
</template>
