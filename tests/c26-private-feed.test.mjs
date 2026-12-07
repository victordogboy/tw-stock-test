import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {C26PrivateStore,c26PrivateFeedRoute} from '../src/c26/private-feed.mjs';
const LOCK='C26-EVENT-CORR-LOCK-20261112';
const POOL='2bbeada91a53d219a1f6815f84ac567db8182affca586537c199290d73c8c7fe';
const key='c26-private-test-placeholder-secret-longer-than-30';
const fake=()=>{
 const map=new Map();
 const storage={get:async k=>Array.isArray(k)?new Map(k.map(x=>[x,map.get(x)])):map.get(k),put:async(k,v)=>map.set(k,v),delete:async k=>map.delete(k),transaction:async fn=>fn(storage)};
 const obj=new C26PrivateStore({storage});
 const env={FINMIND_TOKEN:key,SCAN_JOBS:{idFromName:x=>x,get:()=>obj}};
 return {env,map,obj};
};
const url='https://worker.example/api/c26/private-feed';
const body=(dates=['2026-10-27','2026-10-28'])=>new Uint8Array(gzipSync(JSON.stringify({lock_id:LOCK,pool_sha256:POOL,generated_at:'2026-10-29T11:00:00Z',source:'FinMind private Actions secret',days:Object.fromEntries(dates.map(date=>[date,{source_state:'available',price_valid:1,price:[{stock_id:'1101',open:12,high:12,low:11,close:11.5,volume:12000,value:120000}],institutional:[],source_errors:[]}]))})));
function auth(method='GET',payload=undefined,token=key){return new Request(url,{method,headers:{authorization:'Bearer '+token,'content-type':'application/gzip'},body:payload});}
test('C26 private upload strictly authenticates before reading and does not leak source',async()=>{
 const {env,map}=fake();const bytes=body();
 const no=await c26PrivateFeedRoute(new Request(url,{method:'POST',body:bytes}),env);
 assert.equal(no.status,401);assert.equal(map.size,0);
 const invalid=await c26PrivateFeedRoute(auth('POST',bytes,'wrong'+key),env);
 assert.equal(invalid.status,401);assert.equal(map.size,0);
 const ok=await c26PrivateFeedRoute(auth('POST',bytes),env);
 assert.equal(ok.status,201);const o=await ok.json();assert.equal(o.stored,true);assert.equal(o.raw_public,false);assert.equal(o.trading_plan,'BLOCKED');
 assert.ok(!JSON.stringify(o).includes('1101'));assert.ok(!JSON.stringify(o).includes(key));
 const health=await c26PrivateFeedRoute(auth('GET',undefined),env);
 assert.equal(health.status,200);const restored=new Uint8Array(await health.arrayBuffer());assert.deepEqual(restored,bytes);
 const status=await c26PrivateFeedRoute(new Request(url+'/status',{headers:{authorization:'Bearer '+key}}),env);
 assert.equal(status.status,200);const safe=await status.json();assert.equal(safe.exists,true);assert.equal(safe.source_as_of,'2026-10-28');assert.equal(safe.model_ready,false);assert.ok(!('id' in safe));
});
test('reject malformed gzip and wrong pool; preserve previous model snapshot',async()=>{
 const {env}=fake();const bytes=body();assert.equal((await c26PrivateFeedRoute(auth('POST',bytes),env)).status,201);
 const bad=await c26PrivateFeedRoute(auth('POST',new Uint8Array([1,2,3,4,5,6,7,8,9,10])),env);assert.equal(bad.status,422);
 const badPool=new Uint8Array(gzipSync(JSON.stringify({lock_id:LOCK,pool_sha256:'wrong',days:{'2026-11-01':{source_state:'available',price_valid:1,price:[],institutional:[],source_errors:[]}}})));
 assert.equal((await c26PrivateFeedRoute(auth('POST',badPool),env)).status,422);
 const old=body(['2026-10-27','2026-10-28']);assert.equal((await c26PrivateFeedRoute(auth('POST',old),env)).status,201);
 const restored=await c26PrivateFeedRoute(auth(),env);assert.deepEqual(new Uint8Array(await restored.arrayBuffer()),old);
});
test('C26 private endpoint with secret missing still rejects unauthorized callers',async()=>{
 const {env}=fake();env.FINMIND_TOKEN=undefined;
 const r=await c26PrivateFeedRoute(auth('GET'),env);assert.equal(r.status,401);
});
test('Portable runtime is private, separated from raw EOD cache, and bound to published SHA',async()=>{
 const objects=new Map();
 const env={FINMIND_TOKEN:key,SCAN_JOBS:{idFromName:x=>x,get:id=>{
  if(!objects.has(id))objects.set(id,fake().obj);return objects.get(id);
 }}};
 const bytes=new Uint8Array([80,75,3,4,10,20,30,40]);
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 env.ASSETS={fetch:async()=>Response.json({lock_id:LOCK,simulator_sha256:'741862f102438f8f10fcf40cf2f9b47edb8fece004e0175ae3f1be7e94bd4ad5',sha256:hash,bytes:bytes.length})};
 const request=(method,body)=>new Request(url+'/runtime',{method,body,headers:{authorization:'Bearer '+key}});
 assert.equal((await c26PrivateFeedRoute(new Request(url+'/runtime'),env)).status,401);
 assert.equal(objects.size,0);
 assert.equal((await c26PrivateFeedRoute(auth('POST',body()),env)).status,201);
 assert.equal((await c26PrivateFeedRoute(request('POST',bytes),env)).status,201);
 const downloaded=await c26PrivateFeedRoute(request('GET'),env);
 assert.equal(downloaded.headers.get('content-type'),'application/octet-stream');
 assert.deepEqual(new Uint8Array(await downloaded.arrayBuffer()),bytes);
 const changed=bytes.slice();changed[4]++;
 assert.equal((await c26PrivateFeedRoute(request('POST',changed),env)).status,422);
 const source=await c26PrivateFeedRoute(auth('GET'),env);
 assert.deepEqual(new Uint8Array(await source.arrayBuffer()),body());
 assert.equal(objects.size,2);
});

test('Guard B price limits only expose verified current core inventory to the owner',async()=>{
 const {env}=fake();
 const today=new Date(Date.now()+8*3600000).toISOString().slice(0,10),signal=new Date(Date.parse(today+'T00:00:00Z')-86400000).toISOString().slice(0,10),hash='verified-hash';
 const plan={model:'Guard10-B',scope:'conditional_action_plan',status:'conditional_actions_ready',execution_ready:false,orders_published:false,trade_date:today,signal_date:signal,source_sha256:hash,paths:[{route:'OLHC',positions:[{code:'2355',sleeve:'core',risk_seed:{basis:74}},{code:'3532',sleeve:'recovery'}]}]};
 const coverage={next_exchange_trade_date:today,full_market_last_verified:signal,source_sha256:hash,sha256_gzip:hash,private_storage_verified:true,private_storage_as_of:signal};
 env.ASSETS={fetch:async req=>Response.json(req.url.endsWith('action-plan.json')?plan:coverage)};
 const request=(code='2355',date=today,token=key,origin='https://worker.example')=>new Request(url+'/finmind',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json',origin},body:JSON.stringify({dataset:'TaiwanStockPriceLimit',data_id:code,date})});
 let calls=0;
 const upstream=async (uri,opts)=>{calls++;assert.equal(new URL(uri).origin,'https://api.finmindtrade.com');assert.equal(new URL(uri).searchParams.get('data_id'),'2355');assert.equal(new URL(uri).searchParams.get('start_date'),today);assert.equal(opts.redirect,'error');return Response.json({status:200,data:[{date:today,stock_id:'2355',reference_price:67,limit_down:60.3,limit_up:73.7}]})};
 assert.equal((await c26PrivateFeedRoute(request('2355',today,'wrong'+key),env,upstream)).status,401);
 assert.equal((await c26PrivateFeedRoute(request('3532'),env,upstream)).status,409);
 assert.equal((await c26PrivateFeedRoute(request('2355',signal),env,upstream)).status,400);
 assert.equal((await c26PrivateFeedRoute(request('2355',today,key,'https://evil.example'),env,upstream)).status,403);
 assert.equal(calls,0);
 const ok=await c26PrivateFeedRoute(request(),env,upstream);assert.equal(ok.status,200);const result=await ok.json();assert.equal(result.reference,67);assert.equal(result.lower,60.3);assert.equal(result.code,'2355');assert.ok(!JSON.stringify(result).includes(key));assert.equal(calls,1);
 const missing=await c26PrivateFeedRoute(request(),env,async()=>Response.json({status:200,data:[]}));assert.equal(missing.status,409);
 const duplicate=await c26PrivateFeedRoute(request(),env,async()=>Response.json({status:200,data:[1,2].map(()=>({date:today,stock_id:'2355',reference_price:67,limit_down:60.3,limit_up:73.7}))}));assert.equal(duplicate.status,409);
 coverage.private_storage_verified=false;assert.equal((await c26PrivateFeedRoute(request(),env,upstream)).status,409);assert.equal(calls,1);
});
