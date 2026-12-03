import test from 'node:test';
import assert from 'node:assert/strict';
import {c30MinuteRoute} from '../src/c30/free-minute.mjs';
import {readQuoteJson,summarizeSession,officialClose} from '../public/r1494a/c30/plan-live.mjs';
const today=new Date(Date.now()+28800000).toISOString().slice(0,10);
const url=(code,market)=>new Request('https://example.test/api/c30/minute?provider=yahoo&code='+code+'&market='+market+'&date='+today);
const fixture=(symbol,date=today)=>({chart:{result:[{meta:{symbol},timestamp:[Date.parse(date+'T09:00:00+08:00')/1000],indicators:{quote:[{open:[70],high:[71],low:[69],close:[70],volume:[1000]}]}}]}});
test('HTML from first host recovers from second for listed and OTC',async()=>{
 for(const [code,market,symbol] of [['2355','TWSE','2355.TW'],['5457','TPEx','5457.TWO']]){
  const calls=[];
  const r=await c30MinuteRoute(url(code,market),async u=>{calls.push(u);return calls.length===1?new Response('<!DOCTYPE html>'):Response.json(fixture(symbol))});
  const d=await r.json();assert.equal(r.status,200);assert.equal(d.bars[0].stock_id,code);assert.equal(d.bars[0].date,today);assert.equal(d.bars[0].minute,'09:00:00');assert.equal(calls.length,2);assert.ok(calls.every(x=>x.includes(symbol+'?range=1d')));
 }
});
test('both hosts HTML produce structured JSON 502, not a syntax error',async()=>{
 const r=await c30MinuteRoute(url('2355','TWSE'),async()=>new Response('<!DOCTYPE html>'));
 assert.equal(r.status,502);assert.match((await r.json()).error,/NON_JSON/);
 await assert.rejects(readQuoteJson(new Response('<!DOCTYPE html>',{status:503})),/非 JSON.*503/);
});
test('wrong symbol and wrong trading date rejected',async()=>{
 const r=await c30MinuteRoute(url('5457','TPEx'),async()=>Response.json(fixture('5457.TW')));
 assert.equal(r.status,502);
 const old=await c30MinuteRoute(url('2355','TWSE'),async()=>Response.json(fixture('2355.TW','2026-01-05')));
 assert.equal(old.status,502);
});
test('official close is never a synthetic minute or touch',async()=>{
 const original=globalThis.fetch;
 try{
  globalThis.fetch=async()=>Response.json({markets:{twse:{date:'2026-12-03',rows:[{code:'2355',market:'TWSE',date:'2026-12-03',close:70}]}}},{status:206});
  const now=Date.parse('2026-12-03T19:00:00+08:00');
  const q=await officialClose('2355','2026-12-03',now);
  assert.deepEqual(q,{price:70,date:'2026-12-03',source:'證交所'});
  assert.equal(await officialClose('2355','2026-12-02',now),null);
  assert.equal(summarizeSession([],'2026-12-03','2355','BUY_STOP_BREAKOUT',69,now).state,'missing');
 }finally{globalThis.fetch=original}
});
