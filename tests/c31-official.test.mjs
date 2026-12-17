import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {c30Test} from '../src/c30/free-daily.mjs';
import {C30FreeStore,hourlyDownloadStatus,runHourlyDownload} from '../src/c30/free-source.mjs';
const date='2026-12-17';
function quotes(){
 return {date:'20261217',tables:[{fields:['代號','名稱','收盤','開盤','最高','最低','成交股數'],
  data:Array.from({length:300},(_,i)=>[String(3000+i),'公司','90','91','100','80','1,200'])}]};
}
test('exchange dailyQuotes preserves date, column mapping and volumes',async t=>{
 t.mock.method(globalThis,'fetch',async url=>{
  assert.match(url,/dailyQuotes\?date=2026\/12\/17/);return Response.json(quotes());
 });
 const out=await c30Test.tpexDated(date);
 assert.equal(out.rows[0].close,90);assert.equal(out.rows[0].volume_shares,1200);
 const dup=quotes();dup.tables[0].data[1]=dup.tables[0].data[0];
 assert.throws(()=>c30Test.datedQuotes(dup,date,''),/重複/);
 assert.throws(()=>c30Test.datedQuotes(quotes(),'2026-12-16',''),/不符/);
});
test('redirect and malformed JSON do not create a valid daily close',async t=>{
 t.mock.method(globalThis,'fetch',async url=>url.includes('dailyQuotes')?new Response(null,{status:302}):new Response('<html>'));
 await assert.rejects(c30Test.tpexDated(date));
});
test('hourly jobs record cache hits and do not reschedule other projects',async t=>{
 const wrangler=JSON.parse(readFileSync('wrangler.jsonc'));
 assert.deepEqual(wrangler.triggers.crons,['0 6,10,14 * * *','7 * * * *']);
 const db=new Map();
 const store=new C30FreeStore({storage:{get:async k=>db.get(k),put:async(k,v)=>db.set(k,v)}});
 const stub={fetch:async r=>r.url.endsWith('/status')?Response.json({days:[{date,price:{state:'available',stock_count:233}}]}):store.fetch(r)};
 const env={SCAN_JOBS:{get:()=>stub,idFromName:k=>k}};
 const now=Date.parse('2026-12-17T20:07:00+08:00');
 t.mock.method(Date,'now',()=>now);
 for(let i=0;i<26;i++)await runHourlyDownload(env,now-i*3600000);
 const log=await (await hourlyDownloadStatus(new Request('https://test.invalid'),env)).json();
 assert.equal(log.history.length,24);assert.equal(log.history[0].state,'cached');assert.equal(log.history[0].stocks,233);
});
