export const routes=[["Product","GET","iot/product","产品列表","",""],
["Product","POST","iot/product","新建温湿度产品","name minTemp maxTemp","ADMIN"],
["Product","POST","iot/product/empower/{productId}","赋能产品","","ADMIN"],
["Device","GET","iot/device","设备列表与影子","",""],
["Device","POST","iot/device","登记设备","deviceId productId kind secret gatewayId? validUntil?","ADMIN"],
["Device","GET","iot/shadow/{deviceId}","设备影子","",""],
["Telemetry","POST","tdengine/telemetry/range","历史采样","deviceId startTime endTime",""],
["Asset","GET","coldchain/assets","资产及绑定列表","",""],
["Asset","POST","coldchain/assets","登记资产","name kind","OPERATOR"],
["Asset","POST","coldchain/assets/bindings","绑定探头","assetId deviceId startTime?","OPERATOR"],
["Policy","GET","coldchain/policies","策略列表","",""],
["Policy","POST","coldchain/policies","发布策略","name minTemp maxTemp durationSec recoverSec maxGapSec coveragePct","QC"],
["Batch","GET","coldchain/batches","批次列表","",""],
["Batch","POST","coldchain/batches","创建批次","name quantity policyId","OPERATOR"],
["Batch","GET","coldchain/batches/{id}","批次及阶段","",""],
["Transport","POST","coldchain/batches/{id}/handoffs","入库或装车","version action assetId? quantity temperature seal sender? receiver?","OPERATOR"],
["Transport","GET","coldchain/trips","运输记录","",""],
["Transport","POST","coldchain/trips","创建运输任务","version batchId assetId driver","OPERATOR"],
["Transport","POST","coldchain/trips/{id}/events","发车或到店","version action","OPERATOR"],
["Receipt","POST","coldchain/batches/{id}/receipts","门店验收","version quantity temperature seal assetId","OPERATOR"],
["Receipt","POST","coldchain/batches/{id}/receipts/review","质控复核","version decision note assetId","QC"],
["Receipt","POST","coldchain/batches/{id}/complete","出柜归档","version","OPERATOR"],
["Alert","GET","alerts","告警及处置记录","",""],
["Alert","POST","alerts/{id}/actions","告警处置","action note temperature?","OPERATOR QC"],
["Report","GET","trace/{traceCode}","批次追溯","",""],
["Report","POST","reports/generate","生成报告","batchId","OPERATOR QC"],
["Report","GET","reports/{reportId}/download","下载报告","",""],
["System","GET","system/audit","操作日志","","QC"],
["System","GET","system/failures","消费异常","","ADMIN"],
["System","POST","system/failures/{id}/replay","重放失败消息","","ADMIN"],
["System","GET","system/health","中间件状态","",""],
["Auth","POST","auth/login","登录","tenantId username password",""],
["Auth","DELETE","auth/logout","退出","",""],
["Auth","GET","auth/me","当前用户","",""],
["Ingest","POST","iot/telemetry","设备上报","messageId deviceId subDeviceId? schemaVersion sampledAt isBackfill sourceType measurements",""]]
export const fields={
  "name": [
    "名称",
    "鲜奶"
  ],
  "tenantId": [
    "租户代码",
    "demo"
  ],
  "username": [
    "登录账号",
    "admin"
  ],
  "password": [
    "账号密码",
    "ColdDemo24!"
  ],
  "token": [
    "8 小时有效的 Bearer 令牌",
    "session-example"
  ],
  "role": [
    "账号角色",
    "ADMIN",
    [
      "ADMIN",
      "QC",
      "OPERATOR",
      "VIEWER"
    ]
  ],
  "productId": [
    "产品标识",
    "p1"
  ],
  "deviceId": [
    "直连探头或网关唯一编号",
    "truck-01"
  ],
  "gatewayId": [
    "子设备的上级网关，CHILD 必填",
    "gateway-01"
  ],
  "subDeviceId": [
    "网关代报时必填的子设备编号",
    "probe-01"
  ],
  "probeId": [
    "归一化探头编号",
    "truck-01"
  ],
  "secret": [
    "设备凭据，至少 8 字符、最多 72 字节",
    "probe-demo"
  ],
  "validUntil": [
    "计量有效期上界",
    "2027-12-30T00:00:00Z"
  ],
  "kind": [
    "设备类型",
    "DIRECT",
    [
      "DIRECT",
      "GATEWAY",
      "CHILD"
    ]
  ],
  "startTime": [
    "区间左端，绑定省略则取当前时间",
    "2026-12-06T01:00:00Z"
  ],
  "endTime": [
    "区间右端，不含该时刻",
    "2026-12-06T02:00:00Z"
  ],
  "assetId": [
    "目标资产，入库选库区、运输选车厢、签收选冷柜、拒收选隔离区",
    "warehouse"
  ],
  "policyId": [
    "不可变策略标识",
    "demo-fast"
  ],
  "minTemp": [
    "温度下限，℃",
    2
  ],
  "maxTemp": [
    "温度上限，℃",
    8
  ],
  "durationSec": [
    "连续超限门槛，秒",
    6
  ],
  "recoverSec": [
    "恢复门槛，秒",
    4
  ],
  "maxGapSec": [
    "最长有效采样间隔，秒",
    8
  ],
  "coveragePct": [
    "最低有效覆盖率，百分比",
    60
  ],
  "quantity": [
    "整批箱数，交接需一致",
    20
  ],
  "version": [
    "当前批次版本，从 0 开始",
    0
  ],
  "batchId": [
    "批次标识",
    "batch-a"
  ],
  "temperature": [
    "实测温度，℃，RETEST 必填",
    4.5
  ],
  "humidity": [
    "相对湿度，% RH",
    65.2
  ],
  "doorStatus": [
    "门磁状态",
    "CLOSED",
    [
      "OPEN",
      "CLOSED"
    ]
  ],
  "batteryPct": [
    "电量，%",
    90
  ],
  "seal": [
    "封签状态",
    "INTACT",
    [
      "INTACT",
      "BROKEN"
    ]
  ],
  "sender": [
    "装车时必填的交货人",
    "张三"
  ],
  "receiver": [
    "装车时必填的接货人，须不同于交货人",
    "李四"
  ],
  "decision": [
    "复核结果",
    "APPROVE",
    [
      "APPROVE",
      "REJECT"
    ]
  ],
  "action": [
    "状态变化操作",
    "INBOUND",
    [
      "INBOUND",
      "LOAD"
    ]
  ],
  "note": [
    "质控意见或处置记录",
    "已核对温度记录"
  ],
  "driver": [
    "司机姓名",
    "陈师傅"
  ],
  "messageId": [
    "设备内唯一编号，1 至 64 位",
    "msg-001"
  ],
  "schemaVersion": [
    "消息模型版本",
    "1.0",
    [
      "1.0"
    ]
  ],
  "sampledAt": [
    "设备原始采样时间",
    "2026-12-06T01:10:00.000Z"
  ],
  "isBackfill": [
    "是否离线补传",
    false
  ],
  "sourceType": [
    "数据来源",
    "SIMULATOR",
    [
      "SIMULATOR",
      "DEVICE"
    ]
  ],
  "measurements": [
    "测量属性",
    {
      "temperature": 4.5,
      "humidity": 65.2,
      "doorStatus": "CLOSED",
      "batteryPct": 90
    }
  ]
}
