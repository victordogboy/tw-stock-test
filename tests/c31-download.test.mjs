import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {c30FreeSourceRoute,C30FreeStore} from '../src/c30/free-source.mjs';
import {remainingTasks,minuteJobs} from '../public/r1494a/c30/free-sync.mjs';

const dates=['2026-12-04','2026-12-07','2026-12-16'],dataset='TaiwanStockSecuritiesLending',code='2915';
function fixture(t){
 const data=new Map([['calendar',{dates}],['index:'+dates[1],{chips:{[dataset]:{[code]:{state:'available'}}}}]]);
 const storage={
  get:async key=>Array.isArray(key)?new Map(key.map(k=>[k,data.get(k)])):data.get(key),
  put:async(key,value)=>typeof key==='string'?data.set(key,value):Object.entries(key).forEach(([k,v])=>data.set(k,v)),
  transaction:async cb=>cb(storage)
 };
 const store=new C30FreeStore({storage});
 const env={ASSETS:{fetch:async()=>new Response(fs.readFileSync('public/c30/pool.json'))},
  SCAN_JOBS:{get:()=>store,idFromName:x=>x}};
 t.mock.method(Date,'now',()=>Date.parse('2026-12-16T22:00:00+08:00'));
 const send=(path='chip',body={dataset,code,from:dates[0],to:dates[2]})=>c30FreeSourceRoute(
  new Request('https://test.invalid/api/c30/free/'+path,{method:'POST',headers:{authorization:'Bearer '+'x'.repeat(40),'x-c30-source-tier':'sponsor'},body:JSON.stringify(body)}),env);
 return {data,send};
}
test('2915 lending with cached middle session, inclusive API boundary, and repeat request',async t=>{
 const {data,send}=fixture(t);
 const api=t.mock.method(globalThis,'fetch',async()=>Response.json({status:200,data:[...dates,'2026-12-17'].map(date=>({date,stock_id:2915}))}));
 const result=await (await send()).json();
 assert.equal(result.days_saved,2);
 assert.equal(data.has('chip:'+dates[1]+':'+dataset+':'+code),false);
 assert.equal(data.has('index:2026-12-17'),false);
 assert.equal((await (await send()).json()).cached,true);
 assert.equal(api.mock.callCount(),1);
});
test('reject other stock instead of marking empty',async t=>{
 const {data,send}=fixture(t);
 t.mock.method(globalThis,'fetch',async()=>Response.json({status:200,data:[{date:dates[0],stock_id:'2330'}]}));
 assert.equal((await send()).ok,false);assert.equal(data.has('index:'+dates[0]),false);
});
test('Sponsor minute checks the single session, saves valid bars once and handles quota',async t=>{
 const {data,send}=fixture(t);
 const api=t.mock.method(globalThis,'fetch',async()=>Response.json({status:200,data:[{date:dates[0],stock_id:code,minute:'09:00:00',open:10,high:11,low:9,close:10,volume:5}]}));
 const load=()=>send('sponsor-minute',{date:dates[0],code});
 assert.equal((await (await load()).json()).bars,1);
 assert.equal((await (await load()).json()).cached,true);
 assert.equal(api.mock.callCount(),1);
 assert.equal((await send()).status,429);
 assert.equal(data.has('index:'+dates[0]),false);
});
test('233 symbols and reverse date queue split over 32 calendar days',()=>{
 const codes=JSON.parse(fs.readFileSync('public/c30/pool.json')).stocks.map(x=>x.code);
 const days=['2027-01-12','2026-12-16','2026-12-04'].map(date=>({date}));
 const jobs=remainingTasks(days,codes);
 assert.equal(jobs.length,2*233*4);assert.ok(jobs.every(j=>j.from<=j.to&&Date.parse(j.to)-Date.parse(j.from)<=31*86400000));
 assert.equal(minuteJobs(days,codes,true).length,699);
});
