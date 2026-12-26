import axios from 'axios'
import {ElMessage} from 'element-plus'
export const session=()=>sessionStorage.getItem('cod')
const http=axios.create({baseURL:'/api/v1',timeout:25000})
http.interceptors.request.use(req=>{
  if(session()) req.headers.Authorization='Bearer '+session()
  if(req.method==='post') req.headers['Idempotency-Key'] ||= crypto.randomUUID()
  return req
})
http.interceptors.response.use(r=>r.config.responseType==='blob'?r.data:r.data.data,e=>{
  if(e.response?.status===401 && session()) {
    sessionStorage.removeItem('cod')
    location.reload()
  }
  ElMessage.error(e.response?.data?.msg || '无法完成请求，请检查后端连接')
  return Promise.reject(e)
})
const requests=new Set()
function track(promise){
  requests.add(promise)
  return promise.finally(()=>requests.delete(promise))
}
export const get=path=>track(http.get(path))
export const post=(path,body={},key)=>track(http.post(path,body,{headers:{'Idempotency-Key':key}}))
export async function logout(){
  while(requests.size) await Promise.allSettled([...requests])
  return http.delete('/auth/logout')
}
export const paths={products:'/iot/product',devices:'/iot/device',assets:'/coldchain/assets',
  policies:'/coldchain/policies',batches:'/coldchain/batches',trips:'/coldchain/trips',alerts:'/alerts'}
export async function download(id) {
  const data=await track(http.get('/reports/'+id+'/download',{responseType:'blob'}))
  const a=document.createElement('a')
  a.href=URL.createObjectURL(data)
  a.download='ColdOfDuty-'+id+'.pdf'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
