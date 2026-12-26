<script setup>
import {onMounted,onUnmounted,ref,watch} from 'vue'
import {init,use} from 'echarts/core'
import {GridComponent,LegendComponent,TooltipComponent} from 'echarts/components'
import {LineChart} from 'echarts/charts'
import {CanvasRenderer} from 'echarts/renderers'
import {clock} from '../utils/labels'
use([GridComponent,TooltipComponent,LegendComponent,LineChart,CanvasRenderer])
const props=defineProps({rows:{type:Array,required:true},gap:{type:Number,default:15}})
const el=ref()
let chart,observer
function draw(){
  if(!chart)return
  const series=Object.entries(Object.groupBy(props.rows,r=>r.deviceId)).map(([name,list])=>{
    const data=[]
    let previous
    for(const row of list){
      const at=Date.parse(row.sampledAt)
      if(previous && at-previous>props.gap*1000)data.push([previous+1,null])
      data.push([at,row.quality==='VALID'?row.temperature:null])
      previous=at
    }
    return {name,type:'line',showSymbol:data.length<40,symbolSize:6,data,lineStyle:{width:2.5},areaStyle:{opacity:0.06}}
  })
  chart.setOption({
    animation:false,color:['#007c72','#3978be','#c87622','#af4d43'],
    legend:{bottom:0,icon:'roundRect',itemWidth:14,itemHeight:4},tooltip:{trigger:'axis',renderMode:'richText'},
    grid:{left:52,right:35,top:18,bottom:58},xAxis:{type:'time',axisLabel:{formatter:clock,hideOverlap:true}},
    yAxis:{type:'value',scale:true,axisLabel:{formatter:'{value}°'},splitLine:{lineStyle:{color:'#e6eeee'}}},series
  },true)
}
onMounted(()=>{chart=init(el.value);observer=new ResizeObserver(()=>chart.resize());observer.observe(el.value);draw()})
onUnmounted(()=>{observer?.disconnect();chart?.dispose()})
watch(()=>props.rows,draw)
</script>
<template>
  <div class="chart"><div ref="el" style="height:100%"/><div v-if="!rows.length" class="empty">此时段没有采样记录</div></div>
</template>
