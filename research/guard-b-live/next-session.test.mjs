import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {buildNextSession} from '../../public/r1494a/guard-b/next-session.mjs';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const dir='public/r1494a/guard-b/';
const p=read(dir+'original-forward.json'),c=read('public/r1494a/c26/data/forward-status.json'),r=read(dir+'recovery-forward.json');
test('verified source produces only a conditional dated plan',()=>{
 if(p.signal_date!==c.full_market_last_verified||p.source_sha256!==c.sha256_gzip)return;
 const a=buildNextSession(p,c,r);assert.equal(a.trade_date,c.next_exchange_trade_date);assert.equal(a.execution_ready,false);assert.equal(a.orders_published,false);assert.equal(a.paths.length,2);
});
test('stale source, invalid account and execution flags are rejected',()=>{
 assert.throws(()=>buildNextSession(p,{...c,sha256_gzip:'wrong'},r));
 assert.throws(()=>buildNextSession({...p,execution_ready:true},c,r));
 assert.throws(()=>buildNextSession(p,c,{...r,signal_date:'1900-01-01'}));
 const a=structuredClone(p);a.paths[0].rows.at(-1).estimated_cash+=100;
 assert.throws(()=>buildNextSession(a,c,r));
});

test('positive original reversal screen cannot be represented as no new entry signal',()=>{
 if(p.signal_date!==c.full_market_last_verified||p.source_sha256!==c.sha256_gzip)return;
 const a=structuredClone(p);
 a.next_core_source.reversal_watch=false;
 a.next_core_source.reversal_source_screen={schema:1,scope:'pending_session_source_reversal_screen',status:'screen_available',exact_entry_verified:false,execution_ready:false,orders_published:false,opening_screen:false,intraday_screen:true};
 const n=buildNextSession(a,c,r);
 assert.equal(n.original_reversal_watch,true);assert.equal(n.no_new_entry_signal,false);assert.equal(n.original_reversal_screen.exact_entry_verified,false);
 a.next_core_source.reversal_source_screen.execution_ready=true;
 const bad=buildNextSession(a,c,r);assert.equal(bad.original_reversal_screen.status,'unverified');
 delete a.next_core_source.reversal_source_screen;
 assert.equal(buildNextSession(a,c,r).original_reversal_screen.status,'unverified');
});
