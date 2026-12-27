// Run against Vite with node frontend/tests/receipt-review.mjs.
// WEB and BROWSER follow browser.mjs. RECEIPT_SHOTS optionally points outside the repo.
import {after, test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {chromium} from 'playwright-core'

const web = process.env.WEB || 'http://127.0.0.1:5173/'
const fixture = JSON.parse(await readFile(new URL('./fixtures/receipt-review.json', import.meta.url), 'utf8'))
const browser = await chromium.launch({channel: process.env.BROWSER || 'chrome', headless: true})
after(() => browser.close())

const button = (root, name) => root.getByRole('button', {name, exact: true})
const row = (page, name) => page.getByRole('row').filter({hasText: name})
const entry = (page, name = '鲜奶') => button(row(page, name), '查看复核依据')
const panel = page => page.getByRole('dialog', {name: '门店复核依据'})
const note = page => panel(page).getByRole('textbox', {name: '质控意见'})
const confirm = page => panel(page).getByRole('button', {name: /^确认(批准签收|拒收留置)$/})
const choices = page => panel(page).getByRole('radiogroup', {name: '复核结论'})
const pathA = '/coldchain/batches/batch-a/receipts/review'
const listPath = '/coldchain/batches'
const traceA = '/trace/COD-batch-a'
const traceB = '/trace/' + encodeURIComponent('COD-酸奶+B%')
const failure = (status, errorCode) => ({status, data: {errorCode}})
const approve = {decision: 'APPROVE', assetId: 'cab-02', note: '已核对温控记录，批准签收', version: 5}
const reject = {decision: 'REJECT', assetId: 'iso-03', note: '封签破损，拒收并隔离', version: 5}

function samples() {
  // The shape follows contracts/examples/http.json (批次追溯).
  const {assets, ...a} = structuredClone(fixture)
  const b = structuredClone(a)
  Object.assign(b.batch, {batchId: 'batch-b', name: '酸奶', traceCode: 'COD-酸奶+B%', version: 7})
  b.timeline = [{...b.timeline.at(-1), batchId: 'batch-b', actor: 'operator-b',
    details: {quantity: 20, temperature: 4, seal: 'INTACT', risks: ['LOW_COVERAGE_TRUCK']}}]
  b.stages = [{...b.stages[1], batchId: 'batch-b', stats: {coveragePct: 0}}]
  b.alerts = []
  return {a, b, assets, extra: [], posts: [], reads: [], errors: []}
}

// Only HTTP and the monitor socket are substituted. Do not pass unexpected writes through.
async function api(route, mock, role) {
  const req = route.request()
  const path = new URL(req.url()).pathname.slice('/api/v1'.length)
  const writing = req.method() === 'POST'
  if (writing) mock.posts.push({path, body: req.postDataJSON(), key: req.headers()['idempotency-key']})
  else mock.reads.push(path)
  const response = await mock.intercept?.(path)
  if (response) {
    if (response.abort) return route.abort('connectionfailed')
    const {status, data} = response
    return route.fulfill({status, json: {code: status, msg: 'HTTP ' + status, data}})
  }
  const {a, b} = mock
  let data
  if (writing && path === pathA) {
    const body = req.postDataJSON()
    a.batch.version++
    a.batch.status = body.decision === 'APPROVE' ? 'IN_CABINET' : 'REJECTED'
    a.timeline.push({action: a.batch.status, actor: role.toLowerCase(), details: body})
    data = a.batch
  } else if (req.method() === 'GET') {
    const routes = {
      '/auth/me': {tenantId: 'demo', username: role.toLowerCase(), role},
      '/iot/product': [], '/iot/device': [], '/coldchain/policies': [a.policy],
      '/coldchain/assets': mock.assets, '/coldchain/trips': [], '/alerts': a.alerts || [],
      [listPath]: [a.batch, b.batch, ...mock.extra], [traceA]: a, [traceB]: b
    }
    data = routes[path]
  }
  assert.notEqual(data, undefined, 'Unexpected API call: ' + req.method() + ' ' + path)
  await route.fulfill({json: {code: 200, msg: 'success', data}})
}

function scenario(name, role, check, prepare) {
  test(name, {timeout: 30000}, async t => {
    const mock = samples()
    prepare?.(mock)
    const page = await browser.newPage({viewport: {width: 1440, height: 1040}, timezoneId: 'Asia/Shanghai', serviceWorkers: 'block'})
    t.after(() => page.close())
    page.setDefaultTimeout(8000)
    page.on('pageerror', error => mock.errors.push(error.message))
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('initialized')) {
        sessionStorage.setItem('cod', 'receipt-test')
        sessionStorage.setItem('initialized', '1')
      }
    })
    await page.routeWebSocket('**/ws/v1/monitor', ws => {
      mock.notify = () => ws.send(JSON.stringify({type: 'STAGE_CHANGED'}))
      ws.onMessage(() => ws.send(JSON.stringify({type: 'READY'})))
    })
    await page.route('**/api/v1/**', route => api(route, mock, role).catch(error => {
      mock.errors.push(error.message)
      return route.abort()
    }))
    await page.goto(new URL('#/receipt', web).href)
    await entry(page).waitFor()
    await page.waitForLoadState('networkidle')
    mock.reads.length = 0
    await check(page, mock)
    assert.deepEqual(mock.errors, [])
  })
}

async function open(page, name = '鲜奶') {
  await entry(page, name).click()
  await panel(page).getByRole('heading', {name, exact: true}).waitFor()
}
async function close(page) {
  await page.keyboard.press('Escape')
  await panel(page).waitFor({state: 'hidden'})
}
async function choose(page, body = approve) {
  const yes = body.decision === 'APPROVE'
  await panel(page).getByText(yes ? '批准签收' : '拒收留置', {exact: true}).click()
  assert.ok(await confirm(page).isDisabled())
  await panel(page).getByText('请选择已绑定探头的去向').click()
  const options = page.getByRole('option')
  await options.first().waitFor()
  assert.deepEqual(await options.allTextContents(), [yes ? '二号冷柜 · cab-02' : '三号隔离区 · iso-03'])
  await options.first().click()
}
async function fill(page, body = approve) {
  await choose(page, body)
  await note(page).fill('  ' + body.note + '  ')
}
function verifyPost(mock, expected, index = 0) {
  const sent = mock.posts[index]
  assert.equal(sent.path, pathA)
  assert.deepEqual(sent.body, expected)
  assert.match(sent.key, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i)
}
function refreshed(mock) {
  assert.ok(mock.reads.filter(path => path === traceA).length >= 2)
  assert.ok(mock.reads.includes(listPath))
}
async function shot(page, file) {
  if (process.env.RECEIPT_SHOTS) await page.screenshot({path: join(process.env.RECEIPT_SHOTS, file + '.png'), animations: 'disabled'})
}
async function finalStatus(page, status) {
  await row(page, '鲜奶').getByText(status, {exact: true}).waitFor()
  await panel(page).getByText(status, {exact: true}).waitFor()
  assert.equal(await entry(page).count(), 0)
  assert.equal(await choices(page).count(), 0)
}

for (const role of ['OPERATOR', 'VIEWER']) {
  scenario('WEB-T01 ' + role + ' 查阅证据，两处列表均无直接裁决入口', role, async (page, mock) => {
    for (const title of ['门店验收', '批次管理']) {
      await page.getByRole('link', {name: title, exact: true}).click()
      await open(page)
      const text = await panel(page).innerText()
      for (const field of ['COD-batch-a', '20 箱', '待质控复核', 'operator', '10:00:00', '9.5 ℃', '破损']) {
        assert.ok(text.includes(field), field)
      }
      assert.equal(await choices(page).count(), 0)
      assert.equal(await confirm(page).count(), 0)
      await close(page)
      assert.equal(await row(page, '鲜奶').getByRole('button').count(), 1)
    }
    assert.equal(mock.posts.length, 0)
  })
}

for (const [title, role, body, status, dest] of [
  ['WEB-T01 ADMIN 可裁决', 'ADMIN', approve, '已入柜', '二号冷柜'],
  ['WEB-T02 QC 批准签收', 'QC', approve, '已入柜', '二号冷柜'],
  ['WEB-T03 QC 拒收留置', 'QC', reject, '拒收留置', '三号隔离区']
]) {
  scenario(title, role, async (page, mock) => {
    if (role === 'ADMIN') await page.getByRole('link', {name: '批次管理', exact: true}).click()
    await entry(page).waitFor()
    assert.equal(await row(page, '鲜奶').getByRole('button').count(), 1)
    // The list was loaded with v5. Only the selected trace has the new revision.
    mock.a.batch.version = 6
    await open(page)
    if (body === reject) {
      await fill(page, approve)
      await panel(page).getByText('拒收留置', {exact: true}).click()
      assert.ok(await confirm(page).isDisabled())
      assert.doesNotMatch(await panel(page).innerText(), /二号冷柜/)
      assert.equal(await note(page).inputValue(), '')
    }
    await fill(page, body)
    if (role === 'QC') await shot(page, body.decision + '-before')
    await confirm(page).click()
    await finalStatus(page, status)
    assert.ok((await panel(page).innerText()).includes(dest + '（' + body.assetId + '）'))
    refreshed(mock)
    assert.equal(mock.posts.length, 1)
    verifyPost(mock, {...body, version: 6})
    if (role === 'QC') await shot(page, body.decision + '-after')
  })
}

scenario('裁决初始无选中项，切换后仅高亮当前结论', 'QC', async (page, mock) => {
  await open(page)
  const group = choices(page)
  const yes = group.getByText('批准签收', {exact: true})
  const no = group.getByText('拒收留置', {exact: true})
  const background = option => option.evaluate(async el => {
    await Promise.allSettled(el.getAnimations().map(animation => animation.finished))
    return globalThis.getComputedStyle(el).backgroundColor
  })
  assert.equal(await group.getByRole('radio', {checked: true}).count(), 0)
  const neutral = await background(yes)
  assert.equal(await background(no), neutral)
  for (const [active, other] of [[yes, no], [no, yes], [yes, no]]) {
    await active.click()
    assert.equal(await group.getByRole('radio', {checked: true}).count(), 1)
    assert.ok(await group.getByRole('radio', {name: await active.innerText()}).isChecked())
    assert.notEqual(await background(active), neutral)
    assert.equal(await background(other), neutral)
  }
  assert.equal(mock.posts.length, 0)
})

scenario('WEB-T04 空字符串和纯空白均不发送请求', 'QC', async (page, mock) => {
  await open(page)
  await choose(page)
  for (const value of ['', ' \n\t\u3000 ']) {
    await note(page).fill(value)
    assert.ok(await confirm(page).isDisabled())
    await panel(page).locator('form').evaluate(form => form.requestSubmit())
  }
  await page.waitForLoadState('networkidle')
  assert.equal(mock.posts.length, 0)
})

scenario('WEB-T05 双击、回车与重复提交事件只有一条请求', 'QC', async (page, mock) => {
  const hold = Promise.withResolvers()
  mock.intercept = path => path === pathA ? hold.promise : undefined
  await open(page)
  await fill(page)
  const sent = page.waitForRequest(req => req.method() === 'POST')
  await confirm(page).dblclick()
  await sent
  assert.ok(await confirm(page).isDisabled())
  await page.keyboard.press('Enter')
  await panel(page).locator('form').evaluate(form => form.requestSubmit())
  hold.resolve()
  await finalStatus(page, '已入柜')
  assert.equal(mock.posts.length, 1)
  verifyPost(mock, approve)
})

scenario('WEB-T06 其他人先拒收，409 后刷新并撤销裁决入口', 'QC', async (page, mock) => {
  mock.intercept = path => {
    if (path !== pathA) return
    Object.assign(mock.a.batch, {status: 'REJECTED', version: 6})
    return failure(409, 'BATCH_VERSION_CONFLICT')
  }
  await open(page)
  await fill(page)
  await confirm(page).click()
  await finalStatus(page, '拒收留置')
  await panel(page).getByText(/原裁决已失效/).waitFor()
  assert.doesNotMatch(await panel(page).innerText(), /成功|已核对温控记录/)
  refreshed(mock)
  assert.equal(mock.posts.length, 1)
  verifyPost(mock, approve)
  await shot(page, 'conflict')
})

scenario('WEB-T07 A 迟到，B 不显示 A 的证据和表单', 'QC', async (page, mock) => {
  await open(page)
  await fill(page)
  await close(page)
  const hold = Promise.withResolvers()
  mock.intercept = path => path === traceA ? hold.promise : undefined
  const response = page.waitForResponse(res => res.url().endsWith(traceA))
  await entry(page).click()
  await panel(page).getByText(/正在加载/).waitFor()
  await close(page)
  await open(page, '酸奶')
  hold.resolve()
  await (await response).finished()
  await page.waitForLoadState('networkidle')
  const text = await panel(page).innerText()
  assert.match(text, /operator-b/)
  assert.doesNotMatch(text, /鲜奶|batch-a|封签破损|9\.5/)
  assert.ok(mock.reads.includes(traceB))
  assert.equal(await note(page).count(), 0)
  await choose(page)
  assert.equal(await note(page).inputValue(), '')
  assert.equal(mock.posts.length, 0)
})

scenario('WEB-T08 读取失败清空旧内容，重试恢复', 'QC', async (page, mock) => {
  await open(page, '酸奶')
  await close(page)
  mock.intercept = path => path === traceA ? failure(503) : undefined
  await entry(page).click()
  await panel(page).getByText(/服务暂时不可用/).waitFor()
  assert.doesNotMatch(await panel(page).innerText(), /酸奶|operator-b|鲜奶/)
  assert.equal(await choices(page).count(), 0)
  mock.intercept = undefined
  await button(panel(page), '重新加载').click()
  await choices(page).waitFor()
  assert.match(await panel(page).innerText(), /9\.5 ℃/)
  assert.equal(mock.posts.length, 0)
})

scenario('409 后仍待复核，读取失败或返回旧版均锁定，重新核对才可手动提交', 'QC', async (page, mock) => {
  await open(page)
  await fill(page)
  mock.intercept = path => {
    if (path === pathA) return failure(409, 'BATCH_VERSION_CONFLICT')
    if (path === traceA) return failure(503)
  }
  await confirm(page).click()
  await panel(page).getByText(/服务暂时不可用/).waitFor()
  assert.equal(await choices(page).count(), 0)
  mock.intercept = undefined
  await button(panel(page), '重新加载').click()
  await panel(page).getByText(/尚未取得一致/).waitFor()
  assert.equal(await choices(page).count(), 0)
  mock.a.batch.version = 8
  await button(panel(page), '重新加载').click()
  const acknowledge = button(panel(page), '已重新核对依据，开始新裁决')
  await acknowledge.waitFor()
  assert.equal(await choices(page).count(), 0)
  assert.equal(mock.posts.length, 1)
  await acknowledge.click()
  await choose(page, reject)
  assert.equal(await note(page).inputValue(), '')
  await note(page).fill(reject.note)
  await confirm(page).click()
  await finalStatus(page, '拒收留置')
  verifyPost(mock, approve)
  verifyPost(mock, {...reject, version: 8}, 1)
  assert.equal(mock.posts.length, 2)
  assert.notEqual(mock.posts[0].key, mock.posts[1].key)
})

scenario('工作台收到其他人完成复核的消息，撤销已填写的裁决', 'QC', async (page, mock) => {
  await open(page)
  await fill(page)
  Object.assign(mock.a.batch, {status: 'IN_CABINET', version: 6})
  mock.notify()
  await finalStatus(page, '已入柜')
  await panel(page).getByText(/原裁决已失效/).waitFor()
  refreshed(mock)
  assert.equal(mock.posts.length, 0)
})

scenario('关闭重开也不允许使用已被 409 否决的旧版本', 'QC', async (page, mock) => {
  await open(page)
  await fill(page)
  mock.intercept = path => path === pathA ? failure(409, 'BATCH_VERSION_CONFLICT') : undefined
  await confirm(page).click()
  await panel(page).getByText(/尚未取得一致/).waitFor()
  await close(page)
  await open(page)
  assert.equal(await choices(page).count(), 0)
  assert.equal(mock.posts.length, 1)
})

scenario('告警关闭时更新监测值，保留原始风险和同一版本的草稿', 'QC', async (page, mock) => {
  await open(page)
  await panel(page).getByText('活动中').waitFor()
  await fill(page)
  Object.assign(mock.a.alerts[0], {live: null, status: 'CLOSED', recoveredAt: '2026-12-06T02:08:00Z'})
  mock.a.stages[1].stats.coveragePct = 58
  mock.notify()
  await panel(page).getByText('已关闭', {exact: true}).waitFor()
  await panel(page).getByText('58%', {exact: true}).waitFor()
  assert.match(await panel(page).innerText(), /严重告警未关闭/)
  assert.equal((await note(page).inputValue()).trim(), approve.note)
  assert.equal(mock.posts.length, 0)
}, mock => Object.assign(mock.a.alerts[0], {live: 1, status: 'OPEN', recoveredAt: null}))

scenario('监测更新失败锁定提交，恢复后只允许在相同版本保留输入', 'QC', async (page, mock) => {
  await open(page)
  await fill(page)
  const update = button(panel(page), '刷新监测')
  mock.intercept = path => path === traceA ? failure(503) : undefined
  await update.click()
  await panel(page).getByText(/监测刷新失败/).waitFor()
  assert.ok(await confirm(page).isDisabled())
  mock.intercept = undefined
  mock.a.stages[0].stats.coveragePct = 60
  await update.click()
  await panel(page).getByText('60%', {exact: true}).waitFor()
  assert.doesNotMatch(await panel(page).innerText(), /低于门槛/)
  assert.equal((await note(page).inputValue()).trim(), approve.note)
  assert.ok(await confirm(page).isEnabled())
  mock.a.batch.version++
  await update.click()
  await button(panel(page), '已重新核对依据，开始新裁决').waitFor()
  assert.equal(await note(page).count(), 0)
  assert.equal(mock.posts.length, 0)
})

scenario('绑定失效导致的 409 重新拉取可用资产，不能沿用已解绑去向', 'QC', async (page, mock) => {
  await open(page)
  await fill(page)
  mock.intercept = path => {
    if (path !== pathA) return
    mock.assets.find(a => a.assetId === approve.assetId).bindings = []
    return failure(409, 'NO_PROBE')
  }
  await confirm(page).click()
  await panel(page).getByText(/资产绑定已变化/).waitFor()
  await button(panel(page), '已重新核对依据，开始新裁决').click()
  await panel(page).getByText('批准签收', {exact: true}).click()
  await panel(page).getByText(/暂无已绑定探头/).waitFor()
  assert.ok(await confirm(page).isDisabled())
  assert.equal(mock.posts.length, 1)
})

scenario('成功时遇到裁决前的旧列表请求，仍能取得新状态', 'QC', async (page, mock) => {
  await open(page)
  await fill(page)
  const held = Promise.withResolvers()
  const before = structuredClone([mock.a.batch, mock.b.batch])
  mock.intercept = path => path === listPath ? held.promise : undefined
  const start = page.waitForRequest(req => req.url().endsWith(listPath))
  mock.notify()
  await start
  const updated = page.waitForResponse(res => res.url().endsWith(traceA))
  await confirm(page).click()
  await updated
  mock.intercept = undefined
  held.resolve({status: 200, data: before})
  await finalStatus(page, '已入柜')
  assert.equal(mock.posts.length, 1)
})

scenario('400 与 503 保留输入，同内容重试复用键，编辑后换键', 'QC', async (page, mock) => {
  await open(page)
  await fill(page)
  for (const [status, hint] of [[503, /服务暂时不可用/], [400, /提交参数有误/]]) {
    mock.intercept = path => path === pathA ? failure(status) : undefined
    await confirm(page).click()
    await panel(page).getByText(hint).waitFor()
    assert.equal((await note(page).inputValue()).trim(), approve.note)
    assert.doesNotMatch(await panel(page).innerText(), /成功/)
  }
  verifyPost(mock, approve)
  verifyPost(mock, approve, 1)
  assert.equal(mock.posts[0].key, mock.posts[1].key)
  mock.intercept = undefined
  await note(page).fill('已补充核验')
  await confirm(page).click()
  await finalStatus(page, '已入柜')
  assert.equal(mock.posts.length, 3)
  verifyPost(mock, {...approve, note: '已补充核验'}, 2)
  assert.notEqual(mock.posts[1].key, mock.posts[2].key)
})

scenario('网络断开不误报成功，原内容手动重试带同一幂等键', 'QC', async (page, mock) => {
  await open(page)
  await fill(page, reject)
  mock.intercept = path => path === pathA ? {abort: true} : undefined
  await confirm(page).click()
  await panel(page).getByText(/未能确认裁决结果/).waitFor()
  assert.doesNotMatch(await panel(page).innerText(), /成功/)
  mock.intercept = undefined
  await confirm(page).click()
  await finalStatus(page, '拒收留置')
  assert.equal(mock.posts.length, 2)
  verifyPost(mock, reject)
  verifyPost(mock, reject, 1)
  assert.equal(mock.posts[0].key, mock.posts[1].key)
})

scenario('打开时追溯已完成，刷新旧列表且不展示操作', 'QC', async (page, mock) => {
  Object.assign(mock.a.batch, {version: 6, status: 'REJECTED'})
  await entry(page).click()
  await finalStatus(page, '拒收留置')
  assert.ok(mock.reads.includes(listPath))
  assert.equal(mock.posts.length, 0)
})

scenario('HTTP 200 但返回了其他批次，不能误报审批成功', 'QC', async (page, mock) => {
  await open(page)
  await fill(page)
  mock.intercept = path => path === pathA ? {status: 200, data: {...mock.b.batch, status: 'IN_CABINET'}} : undefined
  await confirm(page).click()
  await panel(page).getByText(/返回结果与本次裁决不符/).waitFor()
  await panel(page).getByText('待质控复核', {exact: true}).waitFor()
  assert.doesNotMatch(await panel(page).innerText(), /成功/)
  assert.equal(await choices(page).count(), 0)
  assert.equal(mock.posts.length, 1)
})

for (const [status, hint] of [[401, null], [403, /没有操作权限/], [404, /不存在或不可访问/]]) {
  scenario(status + ' 登录失效、无权限或批次不可访问时无法继续提交', 'QC', async (page, mock) => {
    await open(page)
    await fill(page)
    mock.intercept = path => path === pathA ? failure(status) : undefined
    await confirm(page).click()
    if (status === 401) {
      await button(page, '登录').waitFor()
      assert.equal(await page.evaluate(() => sessionStorage.getItem('cod')), null)
    } else {
      await panel(page).getByText(hint).waitFor()
      assert.doesNotMatch(await panel(page).innerText(), /成功/)
    }
    assert.equal(await choices(page).count(), 0)
    assert.equal(mock.posts.length, 1)
  })
}

for (const path of [traceA, listPath]) {
  scenario('裁决成功且刷新失败，只重试读取 ' + path, 'QC', async (page, mock) => {
    await open(page)
    await fill(page)
    mock.intercept = url => url === path ? failure(503) : undefined
    await confirm(page).click()
    await panel(page).getByText(/刷新失败/).waitFor()
    assert.match(await panel(page).innerText(), /批准签收成功/)
    assert.equal(await choices(page).count(), 0)
    mock.intercept = undefined
    await button(panel(page), '重新加载').click()
    await finalStatus(page, '已入柜')
    assert.equal(mock.posts.length, 1)
  })
}

scenario('原始风险与当前监测分离，区分 0、缺失、低覆盖和三类告警', 'VIEWER', async (page, mock) => {
  await open(page)
  let text = await panel(page).innerText()
  for (const item of ['封签破损', '温度超标', '严重告警未关闭', '已关闭', '11 ℃', '6.1 秒', '10:08:00']) {
    assert.ok(text.includes(item), item)
  }
  assert.doesNotMatch(text, /活动中|低于门槛/)
  await close(page)
  const {a} = mock
  a.timeline.at(-1).details.risks.push('LOW_COVERAGE_WAREHOUSE', 'LOW_COVERAGE_TRUCK', 'NEW_CODE')
  a.stages[0].stats = {}
  a.stages[1].stats.coveragePct = 0
  a.alerts.push({alertId: 'open', live: 1, status: 'ACKED', peak: 0, overMs: 0},
    {alertId: 'recovered', live: 1, status: 'HANDLED', recoveredAt: '2026-12-06T02:32:10Z'})
  await open(page)
  text = await panel(page).innerText()
  for (const item of ['冷库覆盖不足', '运输覆盖不足', 'NEW_CODE', '60%', '0%', '低于门槛', '未记录',
    '活动中', '待处置', '已恢复，未关闭', '待复测', '已关闭', '0 ℃', '0 秒']) assert.ok(text.includes(item), item)
  assert.doesNotMatch(text, /NaN|undefined|Invalid Date/)
  await close(page)
  a.alerts = a.policy = a.stages = null
  await open(page)
  assert.match(await panel(page).innerText(), /告警数据未记录/)
  await close(page)
  await open(page, '酸奶')
  assert.match(await panel(page).innerText(), /暂无告警/)
})

scenario('无可用资产、已解绑和绑定不匹配均不可提交', 'QC', async (page, mock) => {
  await open(page)
  for (const title of ['批准签收', '拒收留置']) {
    await panel(page).getByText(title, {exact: true}).click()
    await panel(page).getByText(/暂无已绑定探头/).waitFor()
    await note(page).fill('检查去向')
    assert.ok(await confirm(page).isDisabled())
    assert.equal(await panel(page).getByRole('combobox').count(), 0)
  }
  assert.equal(mock.posts.length, 0)
}, mock => {
  mock.assets.find(a => a.assetId === 'cab-02').bindings[0].assetId = 'wrong'
  mock.assets.find(a => a.assetId === 'iso-03').bindings = null
})

scenario('响应串批、验收记录不匹配或缺版本时禁止裁决', 'QC', async (page, mock) => {
  mock.intercept = path => path === traceA ? {status: 200, data: mock.b} : undefined
  await entry(page).click()
  await panel(page).getByText(/与所选批次不符/).waitFor()
  assert.doesNotMatch(await panel(page).innerText(), /酸奶|operator-b/)
  mock.intercept = undefined
  const event = mock.a.timeline.at(-1)
  event.batchId = 'another-batch'
  await button(panel(page), '重新加载').click()
  await panel(page).getByText(/未找到该批次/).waitFor()
  assert.equal(await choices(page).count(), 0)
  event.batchId = mock.a.batch.batchId
  delete mock.a.batch.version
  await button(panel(page), '重新加载').click()
  await panel(page).getByText('9.5 ℃').waitFor()
  assert.equal(await choices(page).count(), 0)
  assert.equal(mock.posts.length, 0)
})

scenario('批次、运输与门店列表保留非复核操作和追溯入口', 'OPERATOR', async page => {
  for (const [title, item, action] of [['门店验收', '已到店', '门店验收'], ['运输交接', '冷库在库', '创建运输任务'],
    ['批次管理', '已建档', '入库'], ['门店验收', '已入柜', '出柜']]) {
    await page.getByRole('link', {name: title, exact: true}).click()
    const target = row(page, item)
    await button(target, action).click()
    await button(page, '确认提交').waitFor()
    await button(page, '取消').click()
    await button(page, '确认提交').waitFor({state: 'hidden'})
    assert.equal(await target.getByRole('link', {name: '追溯'}).count(), 1)
    if (title === '运输交接') assert.equal(await entry(page).count(), 0)
  }
  await row(page, '鲜奶').getByRole('link', {name: '追溯'}).click()
  await page.getByText('交接时间轴').waitFor()
}, mock => {
  mock.extra = ['ARRIVED', 'IN_WAREHOUSE', 'CREATED', 'IN_CABINET'].map(status =>
    ({...mock.a.batch, batchId: status, name: status, traceCode: 'COD-' + status, status}))
})

scenario('窄屏、长编号与未知风险不遮挡裁决', 'QC', async (page, mock) => {
  await open(page, mock.a.batch.name)
  await fill(page, reject)
  for (const width of [768, 390, 320]) {
    await page.setViewportSize({width, height: 800})
    await confirm(page).scrollIntoViewIfNeeded()
    assert.ok(await panel(page).evaluate(el =>
      el.scrollWidth <= el.clientWidth && [...el.querySelectorAll('h2,p,form,dl,dd')].every(node =>
        node.getBoundingClientRect().right <= el.getBoundingClientRect().right)), String(width))
  }
  await shot(page, 'mobile')
  await confirm(page).click()
  await finalStatus(page, '拒收留置')
  verifyPost(mock, reject)
}, mock => {
  mock.a.timeline.at(-1).details.risks.push('UNKNOWN_' + 'X'.repeat(60))
  mock.a.batch.name = '鲜奶' + 'B'.repeat(70)
})
