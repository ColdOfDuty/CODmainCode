import {createRouter,createWebHashHistory} from 'vue-router'
import {Activity,RadioTower,Warehouse,SlidersHorizontal,Boxes,Truck,BellRing,Store,FileClock,Settings2} from '@lucide/vue'
import {session} from '../api'
const views={
  Login:()=>import('../views/Login.vue'),
  Monitor:()=>import('../views/Monitor.vue'),
  Operations:()=>import('../views/Operations.vue'),
  Alerts:()=>import('../views/Alerts.vue'),
  Trace:()=>import('../views/Trace.vue'),
  Registry:()=>import('../views/Registry.vue'),
  System:()=>import('../views/System.vue'),
}
export const menu=[
  ['monitor','实时监控',Activity,'Monitor'],['batches','批次管理',Boxes,'Operations'],['trips','运输交接',Truck,'Operations'],
  ['alerts','告警中心',BellRing,'Alerts'],['receipt','门店验收',Store,'Operations'],['trace','追溯报告',FileClock,'Trace'],
  ['devices','产品与设备',RadioTower,'Registry'],['assets','冷链资产',Warehouse,'Registry'],['policies','温控策略',SlidersHorizontal,'Registry'],
  ['system','系统信息',Settings2,'System']
]
export const router=createRouter({history:createWebHashHistory(),routes:[
  ...menu.map(([name,title,,view])=>({path:'/'+name,name,meta:{title},component:views[view]})),
  {path:'/login',component:views.Login},{path:'/:pathMatch(.*)*',redirect:'/monitor'}
]})
router.beforeEach(to=>!session()&&to.path!=='/login'?'/login':session()&&to.path==='/login'?'/monitor':true)
