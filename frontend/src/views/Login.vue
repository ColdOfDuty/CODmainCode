<script setup>
defineOptions({name:'LoginView'})
import {reactive,ref} from 'vue'
import {Snowflake,ArrowRight} from '@lucide/vue'
import {useRouter} from 'vue-router'
import {post} from '../api'
import {state,refresh} from '../stores/workspace'
const router=useRouter(), busy=ref(false)
const form=reactive({tenantId:'demo',username:'admin',password:''})
async function login(){
  if(busy.value)return
  busy.value=true
  try{
    const {token,user}=await post('/auth/login',form)
    sessionStorage.setItem('cod',token)
    state.user=user
    await router.replace('/monitor')
    await refresh()
  }finally{busy.value=false}
}
</script>
<template>
  <div class="login">
    <div class="ice">
      <div class="logo"><Snowflake/>ColdOfDuty</div>
      <div><div class="eyebrow">COLD CHAIN &nbsp; / &nbsp; OPERATIONS</div><h1>智慧冷链<br>监控与追溯平台</h1></div>
      <svg viewBox="0 0 640 260" aria-hidden="true">
        <g v-for="i in 22" :key="i" :transform="'translate(0 '+i*6+')'" fill="none" stroke="currentColor" :opacity="1-i/28">
          <path :d="'M-5 100 Q130 '+(i*6-70)+' 275 70 T650 '+(i*3+10)"/>
        </g>
      </svg>
      <span>仓储 &nbsp; / &nbsp; 运输 &nbsp; / &nbsp; 门店</span>
    </div>
    <form @submit.prevent="login">
      <h2>登录工作台</h2>
      <label>租户<el-select v-model="form.tenantId"><el-option label="冷链演示 · demo" value="demo"/><el-option label="隔离验证 · other" value="other"/></el-select></label>
      <label>账号<el-input v-model.trim="form.username" autocomplete="username" required/></label>
      <label>密码<el-input v-model="form.password" type="password" autocomplete="current-password" show-password required/></label>
      <el-button type="primary" native-type="submit" :loading="busy">登录 <ArrowRight/></el-button>
      <p>本地演示账号与权限见项目 README。</p>
    </form>
  </div>
</template>
