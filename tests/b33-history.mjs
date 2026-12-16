import { chromium } from 'playwright'
import { strict as assert } from 'node:assert'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const server = createServer(async(req,res)=>{
  const url = new URL(req.url,'http://localhost')
  let path = resolve('public','.'+url.pathname)
  if(!path.startsWith(resolve('public')+'/'))return res.writeHead(403).end()
  if(url.pathname.endsWith('/'))path+='/index.html'
  try{
    const data=await readFile(path)
    res.setHeader('Content-Type',path.endsWith('.html')?'text/html; charset=utf-8':path.endsWith('.js')||path.endsWith('.mjs')?'text/javascript':'text/plain; charset=utf-8')
    res.end(data)
  }catch{res.writeHead(404).end()}
})
await new Promise(r=>server.listen(0,'127.0.0.1',r))
const browser=await chromium.launch()
try{
 const page=await browser.newPage({viewport:{width:390,height:844}})
 const base='http://127.0.0.1:'+server.address().port
 await page.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort())
 page.on('pageerror',e=>console.log('B33 error',e.message))
 page.on('response',r=>console.log('B33 HTTP',r.url(),r.status()))
 await page.goto(base+'/r1494a/?strategy=B33')
 await page.waitForLoadState('networkidle')
 console.log('B33 rendered', (await page.locator('main').innerText()).slice(0,550))
 await page.getByText('模擬帳本成交紀錄').waitFor()
 await page.getByRole('button',{name:'歷史模擬績效'}).click()
 await page.getByText('累積淨值',{exact:true}).waitFor()
 await page.getByRole('button',{name:'交易與未成交'}).click()
 await page.getByText('1163 筆委託 · 1132 筆有成交').waitFor({timeout:10000})

 assert.equal(await page.locator('main tbody tr').count(),30)
 await page.getByText('再載入 30 筆').click()
 assert.equal(await page.locator('main tbody tr').count(),60)
 await page.locator('select').filter({hasText:'全部狀態'}).selectOption({label:'未成交'})
 await page.getByText('31 筆委託 · 0 筆有成交').waitFor({timeout:5000})
 assert.equal(await page.locator('main tbody tr').count(),30)
 await page.getByText('再載入 30 筆').click()
 assert.equal(await page.locator('main tbody tr').count(),31)
 await page.locator('select').filter({hasText:'全部狀態'}).selectOption({label:'全部狀態'})
 const range=page.locator('select').filter({hasText:'全部月份'})
 await range.selectOption({label:'11/23 – 12/15'})
 await page.getByText('33 筆委託 · 30 筆有成交').waitFor({timeout:5000})
 await range.selectOption({label:'全部月份'})
 await page.getByPlaceholder('股票代號或名稱').fill('2006')
 assert.match(await page.locator('main tbody tr').first().innerText(),/2006/)
 console.log('B33 390px: history, count, paging and filtering passed')
}finally{await browser.close();server.close()}

