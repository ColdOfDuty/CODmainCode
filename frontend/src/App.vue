<script setup>
import {nextTick,onMounted,ref} from 'vue'
import {useRouter} from 'vue-router'
import {Snowflake,RefreshCw,LogOut,Menu} from '@lucide/vue'
import {get,logout,session} from './api'
import {label} from './utils/labels'
import {state,refresh} from './stores/workspace'
import {menu} from './router'
import {useMonitor} from './composables/monitor'
const drawer=ref(false),router=useRouter()
useMonitor()
onMounted(async()=>{if(session()){state.user=await get('/auth/me');await refresh()}})
async function exit(){
  state.user=null
  await nextTick()
  try { await logout() } finally {
    sessionStorage.removeItem('cod')
    await router.replace('/login')
    location.reload()
  }
}
</script>
<template>
  <router-view v-if="!state.user && $route.path==='/login'" />
  <div v-if="state.user" class="shell">
    <div v-if="drawer" class="veil" @click="drawer=false"/>
    <aside :class="{open:drawer}">
      <div class="logo"><Snowflake/> ColdOfDuty</div>
      <template v-for="([name,title,icon],i) in menu" :key="name">
        <small v-if="[0,6,9].includes(i)">{{i===0?'冷链业务':i===6?'基础档案':'平台管理'}}</small>
        <router-link :to="'/'+name" @click="drawer=false"><component :is="icon"/>{{title}}<b v-if="name==='alerts' && state.alerts.some(a=>a.live)">{{state.alerts.filter(a=>a.live).length}}</b></router-link>
      </template>
    </aside>
    <div class="workspace">
      <header>
        <button class="burger" aria-label="菜单" @click="drawer=true"><Menu/></button>
        <h1>{{$route.meta.title}}</h1>
        <span class="live" :class="{on:state.live}">{{state.live?'实时连接':'连接中'}}</span>
        <button aria-label="刷新数据" title="刷新数据" @click="refresh"><RefreshCw/></button>
        <span class="account">{{state.user.username}} · {{label(state.user.role)}}</span>
        <button aria-label="退出登录" title="退出登录" @click="exit"><LogOut/></button>
      </header>
      <main><router-view :key="$route.path"/></main>
    </div>
  </div>
</template>
