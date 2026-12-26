export const labels={
  CREATED:'已建档',IN_WAREHOUSE:'冷库在库',LOADED:'装车完成',IN_TRANSIT:'运输中',ARRIVED:'已到店',
  WAIT_REVIEW:'待质控复核',IN_CABINET:'已入柜',REJECTED:'拒收留置',COMPLETED:'已出柜',
  WAREHOUSE:'库区',TRUCK:'车厢',CABINET:'门店冷柜',QUARANTINE:'隔离区',
  ADMIN:'管理员',OPERATOR:'操作员',QC:'质控员',VIEWER:'观察员',
  OPEN:'待确认',ACKED:'待处置',HANDLED:'待复测',RETESTED:'待关闭',CLOSED:'已关闭',
  ACK:'确认告警',HANDLE:'记录处置',RETEST:'提交复测',CLOSE:'质控关闭',RECOVERED_EVENT:'温度已恢复',EXCEEDED_AGAIN:'再次超限',
  READY:'待装车',DIRECT:'直连设备',GATEWAY:'网关',CHILD:'子设备',INTACT:'完好',BROKEN:'破损',
  APPROVE:'批准签收',REJECT:'拒收留置',OPEN_ALERT:'严重告警未关闭',BROKEN_SEAL:'封签破损',TEMPERATURE:'温度超标',
  LOW_COVERAGE_WAREHOUSE:'冷库覆盖不足',LOW_COVERAGE_TRUCK:'运输覆盖不足'
}
export const label=k=>labels[k]||k
export const time=v=>v?new Date(v).toLocaleString('zh-CN',{hour12:false}):'—'
export const clock=v=>new Date(v).toLocaleTimeString('zh-CN',{hour12:false})
