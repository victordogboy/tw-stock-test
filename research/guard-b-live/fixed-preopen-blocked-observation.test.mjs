import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {observeBlockedPaper,rollPaperPlan} from '../../public/r1494a/guard-b/paper-daily.mjs';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),dir='public/r1494a/guard-b/';
const c=read('public/r1494a/c26/data/forward-status.json'),n=read(dir+'next-session.json'),s=read(dir+'paper-continuation.json'),l=read(dir+'paper-ledger.json'),h=read(dir+'paper-history.json'),o=read(dir+'original-forward.json'),r=read(dir+'recovery-forward.json'),shared=read('public/r1494a/c31/forward.json');
const date=c.full_market_last_verified;
const aligned=[n,s,l,o,r,shared].every(x=>x.signal_date===date)&&h.as_of===date&&s.status==='blocked'&&fs.existsSync(dir+'paper-plans/'+date+'.json')&&n.original_reversal_screen?.opening_screen===true;
test('blocked source branch still exposes latest verified holdings without authorization',{skip:!aligned},()=>{
 const prior=read(dir+'paper-plans/'+date+'.json');
 const out=observeBlockedPaper(prior,l,h,c,n,shared,o,r,s);
 assert.equal(out.status,'partial_observation_ready');assert.equal(out.execution_ready,false);assert.equal(out.orders_published,false);
 for(const path of out.paths){
  const b=l.books.find(x=>x.route===path.route);
  assert.equal(path.opening_cash,b.cash);assert.equal(path.opening_nav,b.nav);
  assert.deepEqual(path.positions.map(x=>[x.code,x.shares]),b.holdings.map(x=>[x.code,x.shares]));
  assert.deepEqual(path.entries,[]);assert.deepEqual(path.allocation,[]);
  assert.ok(path.positions.every(x=>x.risk.execution_ready===false&&x.risk.orders_published===false));
 }
 assert.throws(()=>rollPaperPlan(prior,l.books,o,c,n,shared,r),/new-entry or source branch not covered/);
 const stale=structuredClone(h);stale.models[0].daily.at(-1).holdings[0].shares++;
 assert.throws(()=>observeBlockedPaper(prior,l,stale,c,n,shared,o,r,s),/ledger mismatch/);
});
