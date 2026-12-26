import {reactive} from 'vue'
import {get,paths} from '../api'
export const state=reactive({user:null,live:false,serial:0,products:[],devices:[],assets:[],policies:[],batches:[],trips:[],alerts:[]})
export const can=role=>state.user?.role==='ADMIN'||state.user?.role===role
let pending
export async function refresh() {
  if(!state.user)return
  if(pending)return pending
  const user=state.user
  pending=Promise.all(Object.entries(paths).map(async ([key,url])=>{
    const data=await get(url)
    if(user===state.user)state[key]=data
  })).then(()=>state.serial++).finally(()=>pending=null)
  return pending
}
export const batch=id=>state.batches.find(b=>b.batchId===id)
export const asset=id=>state.assets.find(a=>a.assetId===id)?.name||id
