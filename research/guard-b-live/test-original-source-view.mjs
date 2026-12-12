import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {buildOriginalSourceView} from '../../public/r1494a/guard-b/original-source-view.mjs';
const read=p=>JSON.parse(fs.readFileSync('public/r1494a/'+p,'utf8'));
const source=read('guard-b/original-forward.json'),coverage=read('c26/data/forward-status.json'),recovery=read('guard-b/recovery-forward.json'),shared=read('c31/forward.json');
const view=()=>buildOriginalSourceView(source,coverage,recovery,shared);
test('original source is independently current and accounts reconcile',()=>{
 const v=view();
 assert.equal(v.status,'original_source_current');
 assert.equal(v.signal_date,coverage.full_market_last_verified);assert.equal(v.trade_date,coverage.next_exchange_trade_date);
 assert.equal(v.integer_execution_verified,false);assert.equal(v.orders_published,false);assert.equal(v.execution_ready,false);
 for(const p of v.paths){const s=source.paths.find(x=>x.route===p.route);assert.equal(p.daily.length,s.rows.length);assert.equal(p.nav,s.rows.at(-1).nav_twd);assert.equal(p.cash,s.rows.at(-1).estimated_cash);assert.deepEqual(p.holdings.map(h=>h.model_quantity),s.rows.at(-1).holdings.map(h=>h.quantity));assert.equal(p.transactions.length,s.core_transactions.length+s.recovery_transactions.length+(s.research_reversal_transactions?.length??0));}
});
test('stale shared diagnostics do not hide independently verified source ledger',()=>{
 const v=buildOriginalSourceView(source,coverage,recovery,{...shared,signal_date:'1900-01-01'});
 assert.equal(v.watchlist,null);assert.equal(v.topup,null);assert.equal(v.paths.length,2);
});
test('source date and historical cash corruption cannot publish original view',()=>{
 assert.throws(()=>buildOriginalSourceView({...source,signal_date:'1900-01-01'},coverage,recovery,shared));
 const bad=structuredClone(source);bad.paths[0].rows[0].estimated_cash+=1000;
 assert.throws(()=>buildOriginalSourceView(bad,coverage,recovery,shared),/original daily accounting/);
});
test('known 12/14 original source: 12/10 addition and current conditions retained',()=>{
 if(source.signal_date!=='2026-12-11')return;
 const v=view();
 assert.equal(v.watchlist?.candidates.length,8);
 assert.equal(v.watchlist.candidates.flatMap(x=>x.original_price_observations??[]).length,11);
 assert.equal(v.topup?.flags.enabled,true);
 for(const p of v.paths){const tx=p.transactions.find(x=>x.date==='2026-12-10'&&x.code==='1476'&&x.action==='BUY');assert.ok(tx&&Math.abs(tx.model_quantity-792.9061)<.001);assert.equal(tx.price,387.5);assert.equal(tx.model_time,0);assert.ok(Math.abs(p.holdings.find(h=>h.code==='1476').model_quantity-947.561)<.001);assert.equal(p.holdings.filter(h=>h.action==='SELL_OPEN_IF_TRADABLE').length,3);}
});
