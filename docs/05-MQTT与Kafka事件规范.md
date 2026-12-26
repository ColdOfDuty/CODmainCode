# 05 · MQTT、Kafka 和 WebSocket

## 同一份传感器报文

[完整示例](../contracts/mqtt/telemetry.json) 的 sampledAt 用实际采样时间替换。重发使用相同字段与时间。直连 deviceId 即探头，代理上报填网关 deviceId 和已登记的 subDeviceId。来源必须是 SIMULATOR 或 DEVICE。温湿度必须是 JSON 数字，不能传字符串。

```json
{
  "messageId": "msg-001",
  "deviceId": "truck-01",
  "schemaVersion": "1.0",
  "sampledAt": "2026-12-06T01:10:00.000Z",
  "isBackfill": false,
  "sourceType": "SIMULATOR",
  "measurements": {
    "temperature": 4.5,
    "humidity": 65.2,
    "doorStatus": "CLOSED",
    "batteryPct": 90
  }
}
```

HTTP POST /api/v1/iot/telemetry 使用 X-Device-Id 和 X-Device-Secret。单条或同一设备 1–200 条，数组结果与输入顺序一致。单条校验失败直接返回 HTTP 错误，数组按项报告。时间超前超过五分钟标 CLOCK_DRIFT，不影响当前读数。

MQTT 3.1.1 使用 tcp://127.0.0.1:11883、clean session、QoS 1、非保留消息。用户名是设备编号，密码为设备密钥。先订阅 `/v1/devices/{deviceId}/datasAck`，再向 `/v1/devices/{deviceId}/datas` 发布单条 JSON。网关逐连接调用内部 POST /api/v1/iot/connect 校验凭证，在 BifroMQ 前限制主题、遗嘱、QoS 和保留标志。BifroMQ 不直接映射宿主机端口。桥接账号与设备账号分离。越权连接直接断开。开发模式未开 TLS，不能将示例端口和默认密钥用于公网。

[成功回执](../contracts/mqtt/ack.json) 含 messageId、eventId、code、quality、duplicate。PUBACK 代表协议投递，datasAck.code=200 表示 Kafka 已确认接收。此时历史查询可能短暂读不到数据。业务失败回执含 messageId、code 和 errorCode。超时可用原报文重发，禁止重用同一编号修改温度或补传标记。

## Kafka

每个主题首版 3 分区，单副本。信封必填 eventId、eventType、schemaVersion、tenantId、requestId、occurredAt、payload。除 payload 为对象外均为字符串，eventType 等于完整主题，版本为 1.0，时间 UTC。点击主题查看完整 JSON。

| 主题 | 分区键 | 生产与消费 | payload |
|---|---|---|---|
| [cod.iot.telemetry.accepted](../contracts/events/cod.iot.telemetry.accepted.json) | probeId | IngestService → cod-storage | 标准上报加 probeId、productId、receivedAt、quality |
| [cod.iot.telemetry.stored](../contracts/events/cod.iot.telemetry.stored.json) | probeId | TelemetryService → cod-rule、cod-revision、cod-websocket | 落盘后同一规范载荷 |
| [cod.cc.batch.stage.changed](../contracts/events/cod.cc.batch.stage.changed.json) | batchId | BatchService → cod-websocket | 新批次状态与版本 |
| [cod.alert.lifecycle.changed](../contracts/events/cod.alert.lifecycle.changed.json) | batchId | AlertService → cod-websocket | 告警 ID、阶段、峰值、累计时长、恢复时间及状态 |
| [cod.trace.report.revised](../contracts/events/cod.trace.report.revised.json) | batchId | ReportService → cod-websocket | reportId、batchId、revision、createdAt、sha256 |

阶段和告警的追溯直接查同一应用的业务记录，不另建重复的 Kafka 投影。accepted 由接入同步等待确认，其他主题走事务发件箱。发布进程每 200 ms 扫描至多 100 条，成功后置 sent。进程异常可能造成再次投递，存储、规则与修订组以 consumer 和 eventId 去重。Kafka 与 MySQL 非同一原子事务，重试按设备消息键与时序复合主键收敛。失败间隔 1 秒，重试 3 次，之后登记 sys_failure。管理员查 /system/failures，在系统信息页重放，实际动作是将原事件重新加入 outbox，已成功消费的组会跳过。未处理异常堆积需要先修复依赖。

## WebSocket

页面连接同源 `/ws/v1/monitor`，第一帧发 `{"token":"登录返回值"}`。可以另带 deviceId 或 batchId 之一，不带则收本租户事件。认证通过返回 READY，非法订阅关闭码 1008。详见 [请求和推送](../contracts/examples/websocket.json)。

type 取 TELEMETRY_UPDATED、STAGE_CHANGED、REVIEW_REQUIRED、ALERT_CHANGED、REPORT_REVISED。eventId 对应 Kafka 信封，timestamp 来自 occurredAt，data 等于 payload，温度位于 data.measurements.temperature。Vue 收到事件会合并刷新，断线后 2.5 秒重连，HTTP 重新拉取最新影子和业务列表，并有 12 秒轮询兜底。
