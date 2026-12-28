# 弱网补传回放模拟器（simulator/replay.js）

对应任务：SIM-01～SIM-04；需求 REQ-IOT-008、REQ-ALM-007、CC-TC-06。

## 1. 用途

生成可重复的历史遥测数据，复现“设备断网，货物签收后才收到历史超温报文”的场景。支持：

- quick / standard 两种时间规模
- 连续超温后恢复
- 重复报文（同一 messageId 内容完全一致）
- 乱序发送（只改发送顺序，不改采样时间）

脚本负责数据生成、显式发送和回执统计；告警判定、报告修订由后端及组长验证。

## 2. 环境要求

- Node.js 22.x（本轮使用 22.14.0 验证），npm 随 Node 安装
- Windows PowerShell，命令在仓库根目录执行
- 离线生成和测试不需要后端
- `--send` 需要本机后端运行、设备已登记且设备密钥配置正确
- 模拟器使用设备上报认证，不涉及用户登录令牌

## 3. 依赖安装

```powershell
npm.cmd --prefix simulator ci
npm.cmd --prefix simulator test
```

`npm ci` 使用 `simulator/package-lock.json` 安装依赖，不新增依赖；`npm test` 调用 `node --test`。

## 4. 参数

```powershell
node simulator/replay.js <profile> <deviceId> <startTime> <runId> [--send]
```

| 参数 | 必填 | 含义 |
|---|---|---|
| profile | 是 | `quick` 或 `standard` |
| deviceId | 是 | 已登记的直连设备，例如 `truck-01`；1～48 位字母、数字、下划线或连字符 |
| startTime | 是 | 带时区的 ISO 时间，如 `2026-12-06T01:00:00Z` 或 `2026-12-06T09:00:00+08:00`；报文统一输出 UTC |
| runId | 是 | 本批次唯一编号，1～61 位字母、数字或连字符；`messageId` 格式为 `runId-序号`，总长度不超过 64 |
| --send | 否 | 不传时只生成并打印统计；传入时一次性 POST 整个数组 |

当前时间窗口结束时间如果晚于当前时间，命令会拒绝生成，避免发送尚未发生的采样数据。`startTime` 不是发送时刻，`sampledAt` 始终是采样时刻。

## 5. 生成规则

| 模式 | 采样间隔 | 唯一采样点 | 高温区间（左闭右开） | 高温唯一点 | 重复副本 | 发送总数 | 时间窗口 | 末点 |
|---|---:|---:|---|---:|---:|---:|---:|---:|
| quick | 1 秒 | 12（序号 0–11） | 第 2～10 秒 | 8 | 5 | 17 | 12 秒 | 第 11 秒 |
| standard | 30 秒 | 80（序号 0–79） | 第 10～25 分钟 | 30 | 5 | 85 | 40 分钟 | 第 39 分 30 秒 |

- 正常温度 4.5℃，超温 10.2℃，湿度固定 65。
- 报文公共字段：`schemaVersion: "1.0"`、`isBackfill: true`、`sourceType: "SIMULATOR"`。
- 所有报文都使用相同的 `deviceId`，`messageId` 为 `runId-序号`。
- 生成唯一采样点后，交换发送列表第 2、3 个元素（下标 1、2，即 `messageId` 后缀 `-1`、`-2`）。因此前四条发送顺序为 `runId-0、runId-2、runId-1、runId-3`。
- 最后复制原始序号 0～4 的五条完整报文追加到末尾；副本的 `messageId`、`sampledAt`、温度、`isBackfill` 等字段与原件一致。
- 报文不包含 `subDeviceId`；即使环境中设置了 `SUB_DEVICE` 也不会混入。
- standard 的最后 30 秒没有采样点；覆盖率由后端按相邻点计算，不能把该 30 秒算成有效覆盖。

单条报文示例：

```json
{
  "messageId": "demo01-0",
  "deviceId": "truck-01",
  "schemaVersion": "1.0",
  "sampledAt": "2026-12-06T01:00:00.000Z",
  "isBackfill": true,
  "sourceType": "SIMULATOR",
  "measurements": {
    "temperature": 4.5,
    "humidity": 65
  }
}
```

## 6. quick 模式

```powershell
node simulator/replay.js quick truck-01 2026-12-06T01:00:00Z demo01
```

预期统计：报文总数量 17、唯一采样数量 12、重复报文数量 5、高温采样点 8。不加 `--send` 时只打印统计和样例，不访问网络。

## 7. standard 模式

```powershell
node simulator/replay.js standard truck-01 2026-12-06T01:00:00Z demo02
```

预期统计：报文总数量 85、唯一采样数量 80、重复报文数量 5、高温采样点 30。窗口为 40 分钟，末点 `2026-12-06T01:39:30.000Z`。

## 8. --send 实发

```powershell
node simulator/replay.js quick truck-01 <T> <新runId> --send
```

- `<T>` 必须是组长给出的在途阶段内时间，且整个采样窗口已经结束。
- 首次使用新 `runId` 发送 quick：预期新接收 12、重复 5、拒绝 0。
- 首次使用新 `runId` 发送 standard：预期新接收 80、重复 5、拒绝 0。
- 同一命令（同一 `runId`、同样参数）再次发送：全部被识别为重复（quick 17 条、standard 85 条）。
- 发送后逐条检查回执；有拒绝时退出码非 0 并打印失败消息编号；网络错误时打印发送失败信息并以非 0 退出。
- 控制台只打印统计、样例和报文编号，不打印设备密钥、`X-Device-Secret` 或任何 token。
- 后端地址由 `API` 环境变量配置，默认 `http://127.0.0.1:8080/api/v1`；设备密钥通过 `DEVICE_SECRET` 环境变量提供。

## 9. runId 重复使用规则

- 同一 `runId` + 同样参数：每次生成完全相同的数组，可用于整批重放测试。
- 不同批次、不同设备、不同时间或不同模式：使用新的 `runId`，避免与已有 `messageId` 冲突。
- 同一 `runId` 但修改了内容：后端可能对变更的消息返回 `409 MESSAGE_CONFLICT`，不能拿旧编号发送新内容。
- 需要再次验证“首次发送”效果时，也要换新 `runId`。

## 10. 如何选择真实运输阶段时间

1. 向组长获取在途阶段的 `T`，或从批次追溯/批次详情中读取在途阶段的开始、结束时间。
2. quick 的窗口是 12 秒，standard 的窗口是 40 分钟；整个窗口必须落在在途阶段内，且窗口结束时间不晚于当前时间。
3. 确认 `truck-01` 在该阶段有有效探头绑定，采样时间处于探头校准有效期内。
4. 标准模式需要至少 40 分钟的在途阶段；阶段不够长时使用 quick，或改选更早的批次。
5. 不要用“当前发送时刻”代替 `T`；发送时刻不会写入 `sampledAt`。

## 11. 正常输出示例

实际运行 quick（未加 `--send`）：

```text
PS D:\InternetSystem\CODmainCode> node simulator/replay.js quick truck-01 2026-12-06T01:00:00Z demo01
设备编号: truck-01
模拟模式: quick
runId: demo01
时间窗口: 2026-12-06T01:00:00.000Z ~ 2026-12-06T01:00:12.000Z
报文总数量: 17
唯一采样数量: 12
重复报文数量: 5
高温采样点: 8
未发送（加 --send 才会提交到本机接口）
样例:
[
  {
    "messageId": "demo01-0",
    "deviceId": "truck-01",
    "schemaVersion": "1.0",
    "sampledAt": "2026-12-06T01:00:00.000Z",
    "isBackfill": true,
    "sourceType": "SIMULATOR",
    "measurements": {
      "temperature": 4.5,
      "humidity": 65
    }
  },
  {
    "messageId": "demo01-2",
    "deviceId": "truck-01",
    "schemaVersion": "1.0",
    "sampledAt": "2026-12-06T01:00:02.000Z",
    "isBackfill": true,
    "sourceType": "SIMULATOR",
    "measurements": {
      "temperature": 10.2,
      "humidity": 65
    }
  },
  {
    "messageId": "demo01-1",
    "deviceId": "truck-01",
    "schemaVersion": "1.0",
    "sampledAt": "2026-12-06T01:00:01.000Z",
    "isBackfill": true,
    "sourceType": "SIMULATOR",
    "measurements": {
      "temperature": 4.5,
      "humidity": 65
    }
  }
]
```

standard 的实际统计：

```text
PS D:\InternetSystem\CODmainCode> node simulator/replay.js standard truck-01 2026-12-06T01:00:00Z demo02
设备编号: truck-01
模拟模式: standard
runId: demo02
时间窗口: 2026-12-06T01:00:00.000Z ~ 2026-12-06T01:40:00.000Z
报文总数量: 85
唯一采样数量: 80
重复报文数量: 5
高温采样点: 30
未发送（加 --send 才会提交到本机接口）
样例:
（与 quick 结构相同，略）
```

## 12. 异常输出示例

缺时区：

```text
PS> node simulator/replay.js quick truck-01 2026-12-06T01:00:00 demo03
错误: startTime 必须是带时区的 ISO 时间，例如 2026-12-06T01:00:00Z
```

未来窗口：

```text
PS> node simulator/replay.js quick truck-01 2099-01-01T00:00:00Z future01
错误: 拒绝生成尚未发生的采样窗口：窗口结束 2099-01-01T00:00:12.000Z 晚于当前时间
```

未知模式：

```text
PS> node simulator/replay.js bogus truck-01 2026-12-06T01:00:00Z bad01
错误: 未知模拟模式: bogus，可选 quick 或 standard
```

以上均返回退出码 1。后端未启动时执行 `--send` 会打印发送失败信息并返回退出码 1；具体后端拒绝原因和失败编号由回执逐条统计。

## 13. 常见问题

| 现象 | 处理 |
|---|---|
| `node` / `npm.cmd` 不是命令 | 安装 Node.js 22，重开 PowerShell 后运行 `node -v`、`npm.cmd -v` |
| `Cannot find package 'mqtt'` | 在仓库根目录执行 `npm.cmd --prefix simulator ci` |
| `fetch failed` / 连接失败 | 后端未启动，或 `API` 地址不是本机接口 |
| 401 / 设备身份错误 | 检查 `deviceId` 是否登记、`DEVICE_SECRET` 是否正确；不要打印密钥 |
| 409 `MESSAGE_CONFLICT` | 同一 `runId` 被用于不同内容；换新 `runId` |
| 未来窗口错误 | 使用历史 `T`，保证整个窗口已经结束 |
| 首次发送全部重复 | 该 `runId` 已发送过；换新 `runId` 才能验证首次接收 |
| 高温点数与 17 条里的 10.2℃ 数量不一致 | 统计按唯一 `messageId` 计算；重复副本会再带 3 条 10.2℃（quick） |

## 14. 自动化测试

```powershell
npm.cmd --prefix simulator test
```

当前结果：`tests 15`、`pass 15`、`fail 0`。

测试覆盖：quick/standard 规模、高温边界、五条副本、乱序不改时间、相同输入可重现、非法时间、未知模式、公共字段、`SUB_DEVICE`、回执分类、默认离线不请求网络、未来窗口拒绝、命令行未知模式退出码。测试输出中出现的 `错误:` 行是负向用例的预期输出，不是失败。

## 15. 交付状态

- 离线生成和自动化测试：已通过（15/15）。
- 实际发送：**待验证**。尚未启动后端，也未取得组长给出的在途阶段 `T`。拿到 `T` 后按第 8 节执行并补充实发结果，不能把本节写成“已实发”。