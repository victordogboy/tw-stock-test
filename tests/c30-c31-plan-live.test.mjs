import test from 'node:test';
import assert from 'node:assert/strict';
import {entryLimit,summarizeSession,observationLabel} from '../public/r1494a/c30/plan-live.mjs';
const date='2026-12-02',code='2355',now=Date.parse('2026-12-02T14:00:00+08:00');
const bar=(minute,open,high,low,close,date0=date)=>({date:date0,stock_id:code,minute:minute+':00',open,high,low,close,volume_shares:1000});
test('independent share cap includes fee and does not reserve other candidates',()=>{
 const a=entryLimit({capital:3e6,remaining:170100,price:72.2,newFraction:.025,stockCap:.032});
 const b=entryLimit({capital:3e6,remaining:170100,price:162.5,newFraction:.025,stockCap:.032});
 assert.equal(a.shares,1037);assert.equal(b.shares,460);
 assert.equal(entryLimit({capital:3e6,remaining:1,price:72.2,newFraction:.025,stockCap:.032}).shares,0);
 assert.equal(entryLimit({capital:3e6,remaining:170100,price:72.2,newFraction:.025,stockCap:.032,existing:96000}).shares,0);
});
test('same-day touch and gap, quote distinct from fill',()=>{
 const result=summarizeSession([bar('09:00',74.2,75,73,74),bar('09:01',74,74,72,73)],date,code,'BUY_STOP_BREAKOUT',72.2,now);
 assert.equal(result.state,'hit');assert.equal(result.minute,'09:00:00');assert.equal(result.observedPrice,74.2);assert.equal(result.gap,true);assert.match(observationLabel(result,'BUY_STOP_BREAKOUT'),/成交待核/);
});
test('prior-day quote cannot trigger tomorrow or contaminate history',()=>{
 const bars=[bar('09:00',80,81,79,80,'2026-12-01'),bar('09:00',70,71,69,70)];
 const next=summarizeSession(bars,'2026-12-03',code,'BUY_STOP_BREAKOUT',72.2,now);
 assert.equal(next.state,'pending');assert.equal(next.quote.date,date);
 const day=summarizeSession(bars,date,code,'BUY_STOP_BREAKOUT',72.2,now);
 assert.equal(day.state,'not_seen');
 const missing=summarizeSession(bars.slice(0,1),date,code,'BUY_STOP_BREAKOUT',72.2,now);
 assert.equal(missing.state,'missing');assert.equal(missing.quote.date,'2026-12-01');
});
test('missing early minutes and pullback',()=>{
 const result=summarizeSession([bar('09:05',75,76,72,73)],date,code,'BUY_LIMIT_PULLBACK',72.2,now);
 assert.equal(result.state,'hit');assert.equal(result.incomplete,true);
});
