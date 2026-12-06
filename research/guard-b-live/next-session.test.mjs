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
