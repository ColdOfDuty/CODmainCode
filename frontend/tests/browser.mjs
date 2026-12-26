import { chromium } from 'playwright-core'
import { http, sample } from '../../simulator/client.js'
import assert from 'node:assert/strict'
import process from 'node:process'
import { readFile } from 'node:fs/promises'
const browser=await chromium.launch({channel:process.env.BROWSER||'chrome',headless:true})
const page=await browser.newPage({viewport:{width:1440,height:900}})
page.setDefaultTimeout(15000)
const errors=[]
page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())})
page.on('pageerror',e=>errors.push(e.message))
page.on('console',m=>{if(m.type()==='error')console.error(m.text())})
const connected=page.waitForEvent('websocket',ws=>ws.url().includes('/ws/v1/monitor'))
const button=name=>page.getByRole('button',{name,exact:true})
const link=name=>page.getByRole('link',{name,exact:true}).first().click()
try{
  const file=await readFile(new URL('../dist/index.html',import.meta.url),'utf8')
  assert.match(file,/type="module"/)
  await page.goto(process.env.WEB || 'http://127.0.0.1:5173/')
  await page.locator('input[type=password]').fill('ColdDemo24!')
  await button('登录').click()
  await page.getByText('实时连接',{exact:true}).waitFor()
  const temp=Number((4+Math.random()*2).toFixed(3))
  const point=sample('truck-01',temp)
  const received=(await connected).waitForEvent('framereceived',f=>{
    const e=JSON.parse(f.payload)
    return e.type==='TELEMETRY_UPDATED'&&e.data.messageId===point.messageId
  })
  await http(point)
  await received
  await page.getByText(temp+' ℃',{exact:true}).first().waitFor()
  console.log('登录及 WebSocket 实时读数通过')
  for(const width of [1440,1024,768,390,320]){
    await page.setViewportSize({width,height:900})
    await page.waitForTimeout(300)
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),String(width))
    if(process.env.SHOTS)await page.screenshot({path:'dist/monitor-'+width+'.png',fullPage:true})
  }
  await page.setViewportSize({width:1440,height:900})
  await link('批次管理')
  await button('创建批次').click()
  const name='浏览器验收 '+Date.now()
  await page.getByLabel('货品名称').first().fill(name)
  await button('确认提交').click()
  const row=page.getByRole('row').filter({hasText:name})
  await row.getByText('入库',{exact:true}).click()
  await button('确认提交').click()
  await row.getByText('冷库在库').waitFor()
  await row.getByText('追溯').click()
  await page.getByText('交接时间轴').waitFor()
  await button('生成报告').click()
  await button('确认提交').click()
  const downloaded=page.waitForEvent('download')
  await page.getByText(/下载 PDF/).first().click()
  assert.match((await downloaded).suggestedFilename(),/pdf$/)
  for(const title of ['运输交接','门店验收','产品与设备','冷链资产','温控策略','系统信息']){
    await link(title)
    await page.locator('main .el-table').first().waitFor()
    if(title==='系统信息'){
      const docs=page.waitForEvent('popup')
      await page.getByText('接口文档',{exact:false}).click()
      const doc=await docs
      await doc.locator('.swagger-ui .opblock').first().waitFor()
      assert.equal(await doc.locator('.swagger-ui .opblock').count(),35)
      await doc.close()
    }
  }
  await button('退出登录').click()
  await button('登录').waitFor()
  assert.deepEqual(errors,[])
  console.log('建档、入库、追溯、PDF 下载、导航、退出通过')
} finally {
  console.log('浏览器异常',errors)
  await browser.close()
}
