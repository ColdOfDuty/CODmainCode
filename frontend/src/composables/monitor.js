import {onUnmounted,watch} from 'vue'
import {state,refresh} from '../stores/workspace'
import {session} from '../api'
import {ElNotification} from 'element-plus'
export function useMonitor() {
  let socket,reconnect,debounce,poll
  function connect() {
    if(!state.user)return
    socket=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/ws/v1/monitor')
    socket.onopen=()=>socket.send(JSON.stringify({token:session()}))
    socket.onmessage=e=>{
      const message=JSON.parse(e.data)
      if(message.type==='READY')state.live=true
      if(['REVIEW_REQUIRED','REPORT_REVISED'].includes(message.type))
        ElNotification({title:message.type==='REVIEW_REQUIRED'?'有新批次等待复核':'追溯报告已修订',message:message.data.batchId})
      debounce ||= setTimeout(()=>{debounce=null;refresh()},300)
    }
    socket.onclose=()=>{state.live=false;reconnect=setTimeout(connect,2500)}
  }
  function stop() {
    clearTimeout(reconnect);clearTimeout(debounce);clearInterval(poll)
    debounce=null
    if(socket){socket.onclose=null;socket.close()}
    state.live=false
  }
  watch(()=>state.user,user=>{
    stop()
    if(user){connect();poll=setInterval(refresh,12000)}
  },{immediate:true})
  onUnmounted(stop)
}
