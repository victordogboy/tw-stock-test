import {c30P3GapRoute} from './c30/p3-gap.mjs';
import {C30RuntimeStore,c30RuntimeRoute} from './c30/runtime.mjs';
import {c30BackgroundRoute,C30Background} from './c30/background.mjs';
import {Fc23Service,fc23Route,fc23Stub} from './fc23/service.mjs';
import {c26StatusRoute} from './c26/status.mjs';
import {a56QuotesRoute} from './c26/a56-quotes.mjs';
import {a56StatusRoute} from './c26/a56-status.mjs';
import {A56RefreshState,a56RefreshRoute} from './c26/a56-refresh.mjs';
import {C26PrivateStore,c26PrivateFeedRoute} from './c26/private-feed.mjs';
import {ValuationCache,valuationStub} from './valuation-cache.mjs';
import {stockFuturesRoute,StockFuturesBatch,StockFuturesData} from './stock-futures-download.mjs';
import {txDownloadRoute,TxDownloadJob} from './tx-download.mjs';
import {researchPackRoute} from './research-pack.mjs';
import {etfVixDailyRoute} from './etf-vix-daily.mjs';
import {etfDividendRoute} from './etf-dividends-0050.mjs';
import {c30DailyRoute,C30DailyStore} from './c30/daily-cache.mjs';
import {c30FreeSourceRoute,C30FreeStore,c30FreeOfficialScheduled} from './c30/free-source.mjs';
import {c30MinuteRoute} from './c30/free-minute.mjs';
import {c30ArchiveRoute,C30Archive} from './c30/archive.mjs';
import {c30FreeDailyRoute} from './c30/free-daily.mjs';
import worker from './index.js';
import {forwardPeRoute} from './forward-pe.mjs';
import {createScanJobClass,scanRoute} from './scan-job.mjs';
import {taiexFuturesRoute} from './taiex-futures.mjs';
import {taiexVixRoute} from './taiex-vix.mjs';
import {r26MarketRoute} from './r26-market.mjs';
import {r26BridgeRoute} from './r26-bridge.mjs';
import {r26LiveQuoteRoute} from './r26-live-quote.mjs';
import {r11PreopenRoute} from './r11-preopen.mjs';
import {r11BackfillRoute} from './r11-backfill.mjs';
import {r11TradingDaysRoute} from './r11-trading-days.mjs';
export {TxDownloadJob,StockFuturesBatch,StockFuturesData,C30Archive};
const BaseScanJob=createScanJobClass((request,env)=>worker.fetch(request,env));
// Existing namespace, isolated named object: no new namespace migration for preview uploads.
export class ScanJob extends BaseScanJob {
 constructor(ctx,env){super(ctx,env);this.valuation=new ValuationCache(ctx,env);this.fc23=new Fc23Service(ctx,env);this.c26private=new C26PrivateStore(ctx);this.a56refresh=new A56RefreshState(ctx);this.c30daily=new C30DailyStore(ctx);this.c30free=new C30FreeStore(ctx);this.c30background=new C30Background(ctx,env);this.c30runtime=new C30RuntimeStore(ctx);}
 fetch(request){
  if(new URL(request.url).pathname.startsWith('/c30-runtime-internal/'))return this.c30runtime.fetch(request);
  if(new URL(request.url).pathname.startsWith('/c30-background-internal/'))return this.c30background.fetch(request);
  if(new URL(request.url).pathname.startsWith('/c30-free-internal/'))return this.c30free.fetch(request);
  if(new URL(request.url).pathname.startsWith('/c30-daily-internal/'))return this.c30daily.fetch(request);
  if(new URL(request.url).pathname.startsWith('/a56-internal/'))return this.a56refresh.fetch(request);
  if(new URL(request.url).pathname.startsWith('/c26-internal/'))return this.c26private.fetch(request);
  if(new URL(request.url).pathname.startsWith('/fc23/'))return this.fc23.fetch(request);
  if(new URL(request.url).pathname.startsWith('/valuation/'))return this.valuation.fetch(request);
  return super.fetch(request);
 }
 async alarm(){
  if(await this.c30background.alarm())return;
  // FC23 uses a dedicated object id. An alarm keeps the refresh alive after the
  // initiating browser request closes; unlike waitUntil it is crash-recoverable.
  const progress=await this.ctx.storage.get('fc23-progress');
  if(progress&&['queued','running'].includes(progress.state)){
   await this.ctx.storage.setAlarm(Date.now()+120000);
   await this.fc23.run({maxPasses:1});
   const next=await this.ctx.storage.get('fc23-progress');
   if(!['queued','running'].includes(next?.state))await this.ctx.storage.deleteAlarm();
   return;
  }
  return super.alarm();
 }
}
export default {
 scheduled(event,env,ctx){ctx.waitUntil(fc23Stub(env).fetch(new Request('https://fc23.internal/fc23/refresh',{method:'POST'})));ctx.waitUntil(valuationStub(env).fetch(new Request('https://valuation.internal/valuation/refresh')));ctx.waitUntil(c30FreeOfficialScheduled(env).catch(()=>null));},
 fetch(request,env,ctx){
  if(['/api/c30/runtime','/api/c30/runtime/chunk'].includes(new URL(request.url).pathname))return c30RuntimeRoute(request,env);
  if(new URL(request.url).pathname.startsWith('/api/c30/background/'))return c30BackgroundRoute(request,env);
  if(['/api/c26/a56/refresh','/api/c26/a56/refresh-status','/api/c26/a56/begin','/api/c26/a56/finish'].includes(new URL(request.url).pathname))return a56RefreshRoute(request,env);
  if(new URL(request.url).pathname==='/api/c26/a56/quotes')return a56QuotesRoute(request,env);
  if(new URL(request.url).pathname==='/api/c26/a56/status')return a56StatusRoute(request,env);
  if(new URL(request.url).pathname.startsWith('/api/c26/private-feed'))return c26PrivateFeedRoute(request,env);
  if(new URL(request.url).pathname.startsWith('/api/c26/'))return c26StatusRoute(request,env);
  if(new URL(request.url).pathname.startsWith('/api/fc23/'))return fc23Route(request,env);
  if(new URL(request.url).pathname==='/api/pe-screener/snapshot'){
   if(request.method!=='GET')return new Response('Method not allowed',{status:405});
   return valuationStub(env).fetch(new Request('https://valuation.internal/valuation/snapshot'));
  }
  if(['/api/r26/intraday','/api/r26/official-zip'].includes(new URL(request.url).pathname))return r26MarketRoute(request,env);
  if(new URL(request.url).pathname==='/api/r11/preopen')return r11PreopenRoute(request,env);
  if(new URL(request.url).pathname==='/api/r11/backfill')return r11BackfillRoute(request,env);
  if(new URL(request.url).pathname==='/api/r11/trading-days')return r11TradingDaysRoute(request,env);
  if(new URL(request.url).pathname==='/api/r26/live-quote')return r26LiveQuoteRoute(request,env);
  if(new URL(request.url).pathname.startsWith('/api/r26/'))return r26BridgeRoute(request,env);
  if(new URL(request.url).pathname.startsWith('/api/research-pack/'))return researchPackRoute(request,env);
  if(new URL(request.url).pathname.startsWith('/api/stock-futures/'))return stockFuturesRoute(request,env);
  if(new URL(request.url).pathname.startsWith('/api/stock-kbar/'))return stockFuturesRoute(request,env,'stocks');
  if(new URL(request.url).pathname.startsWith('/api/all-stock-kbar/'))return stockFuturesRoute(request,env,'all-stocks');
  if(new URL(request.url).pathname.startsWith('/api/all-stock-daily/'))return stockFuturesRoute(request,env,'all-daily');
  if(new URL(request.url).pathname.startsWith('/api/all-stock-daily-chip/'))return stockFuturesRoute(request,env,'all-daily-chip');
  if(new URL(request.url).pathname.startsWith('/api/all-stock-daily-research/'))return stockFuturesRoute(request,env,'all-daily-research');
  if(new URL(request.url).pathname.startsWith('/api/stock-daily/'))return stockFuturesRoute(request,env,'daily');
  if(new URL(request.url).pathname.startsWith('/api/market-daily/')){
   return Promise.resolve().then(()=>stockFuturesRoute(request,env,'market-daily')).catch(e=>
    new Response(JSON.stringify({ok:false,code:"MARKET_DAILY_WORKER_ERROR",
      error:"全市場日K API 執行錯誤，既有雲端資料未因本次查詢被清除",
      reason:String(e?.name||"Error"),version:"r55-status-guard"}),{
      status:503,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}
    })
   );
  }
  if(new URL(request.url).pathname.startsWith('/api/stock-daily-chip/'))return stockFuturesRoute(request,env,'daily-chip');
  if(new URL(request.url).pathname.startsWith('/api/stock-daily-research/'))return stockFuturesRoute(request,env,'daily-research');
  if(new URL(request.url).pathname.startsWith('/api/tx-download/'))return txDownloadRoute(request,env);
  if(new URL(request.url).pathname.startsWith('/api/c30/free/'))return c30FreeSourceRoute(request,env);
  if(new URL(request.url).pathname.startsWith('/api/c30/daily/'))return c30DailyRoute(request,env);
  if(new URL(request.url).pathname.startsWith('/api/c30/archive/'))return c30ArchiveRoute(request,env);
  if(new URL(request.url).pathname==='/api/c30/p3-gap')return c30P3GapRoute(request);
  if(new URL(request.url).pathname==='/api/c30/stop-audit')return c30StopAuditRoute(request);
  if(new URL(request.url).pathname==='/api/c30/minute')return Promise.resolve().then(()=>c30MinuteRoute(request)).catch(()=>Response.json({ok:false,error:'MINUTE_WORKER_ERROR'},{status:503,headers:{'cache-control':'no-store'}}));
  if(new URL(request.url).pathname==='/api/c30/latest')return c30FreeDailyRoute(request);
  if(new URL(request.url).pathname==='/api/etf-vix-daily')return etfVixDailyRoute(request,env);
  if(new URL(request.url).pathname==='/api/etf-dividends-0050')return etfDividendRoute(request);
  if(new URL(request.url).pathname.startsWith('/api/pe-screener/'))return forwardPeRoute(request,env,(r)=>worker.fetch(r,env,ctx));
  if(new URL(request.url).pathname==='/api/futures/taiex/vix')return taiexVixRoute(request,env);
  if(new URL(request.url).pathname.startsWith('/api/futures/taiex/'))return taiexFuturesRoute(request,env);
  if(new URL(request.url).pathname.startsWith('/api/scan/'))return scanRoute(request,env);
  return worker.fetch(request,env,ctx);
 }
};


async function c30StopAuditRoute(request, upstreamFetch=fetch) {
 const reply=(status,body)=>Response.json(body,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
 const u=new URL(request.url),origin=request.headers.get('origin');
 if(origin&&origin!==u.origin)return reply(403,{status:403,error:'cross_origin_rejected'});
 if(request.method!=='POST')return reply(405,{status:405,error:'post_required'});
 const token=(request.headers.get('authorization')||'').match(/^Bearer ([^\s]{30,4096})$/i)?.[1];
 if(!token)return reply(401,{status:401,error:'token_required'});
 const code=u.searchParams.get('code');
 const allowed={'2383':'2026-07-24','2455':'2026-07-24','8044':'2021-08-09','3443':'2022-12-28','3376':'2024-04-01'};
 const evidenceDates=new Set(["2019-04-24/6278", "2019-07-02/6213", "2019-11-13/2327", "2020-05-18/4128", "2020-06-16/4128", "2020-06-16/4743", "2020-11-05/2609", "2021-02-22/6547", "2023-01-03/2356", "2023-01-17/3105", "2024-06-20/2486", "2024-07-05/2317", "2024-09-02/3227", "2025-04-29/3036", "2025-10-27/2408", "2026-01-19/6770", "2026-05-25/6173"]);
 const rb09Dates=new Set(["2020-03-24/3552","2020-03-24/2231","2020-03-24/5457","2020-03-24/1795","2020-03-25/3552","2020-03-25/9914","2020-03-25/2231","2020-03-25/1536","2020-03-27/1536","2021-05-21/2485","2024-09-05/3017","2024-09-05/9958","2024-09-05/3324","2024-09-05/6669","2024-09-06/3374","2024-09-06/3035","2024-09-06/2408","2024-09-06/3006","2025-04-15/6443","2025-04-15/2049","2026-08-05/3035","2026-08-05/2393","2026-11-10/2360","2026-11-10/6488","2026-11-10/5274","2026-11-10/3189","2026-11-11/5274","2026-11-11/2360","2026-11-11/5269","2026-11-11/6121","2026-11-13/2356","2026-11-13/6121","2026-11-13/2347","2026-11-13/3005"]);
 const requestedDate=u.searchParams.get('date');
 const originalDate=Object.hasOwn(allowed,code)?allowed[code]:null;
 const date=requestedDate===null?originalDate:
   (requestedDate===originalDate||(evidenceDates.has(requestedDate+'/'+code)||rb09Dates.has(requestedDate+'/'+code))?requestedDate:null);
 if(!date)return reply(400,{status:400,error:'stock_not_allowed'});
 const q=new URLSearchParams({dataset:'TaiwanStockKBar',data_id:code,start_date:date});
 let res,raw,stage='initial';
 try{
  let endpoint='https://api.finmindtrade.com/api/v4/data?'+q.toString();
  for(let hop=0;hop<3;hop++){
   res=await upstreamFetch(endpoint,{headers:{Authorization:'Bearer '+token,Accept:'application/json'},signal:AbortSignal.timeout(40000),redirect:'manual'});
   if(![301,302,303,307,308].includes(res.status))break;
   const location=res.headers.get('location');
   if(!location)return reply(502,{status:502,error:'finmind_redirect_missing_location',upstream_http:res.status});
   const destination=new URL(location,endpoint);
   // Only forward the caller's credential to the documented FinMind API origin.
   if(destination.origin!=='https://api.finmindtrade.com')return reply(502,{status:502,error:'finmind_external_redirect',upstream_http:res.status});
   endpoint=destination.href;stage='same_origin_redirect';
  }
  if([301,302,303,307,308].includes(res.status))return reply(502,{status:502,error:'finmind_redirect_loop',upstream_http:res.status});
 }catch(e){return reply(502,{status:502,error:e?.name==='TimeoutError'||e?.name==='AbortError'?'finmind_timeout':'finmind_connection_failed',stage,exception_type:['TypeError','Error','TimeoutError','AbortError'].includes(e?.name)?e.name:'OtherError'});}
 try{raw=await res.json()}catch{return reply(502,{status:502,error:'finmind_non_json',upstream_http:res.status});}
 const status=Number(raw?.status);
 if(!res.ok||status!==200){
  const failure=[401,402,403,429].includes(res.status)?res.status:[401,402,403,429].includes(status)?status:502;
  return reply(failure,{status:failure,error:failure===429?'finmind_quota':failure===402||failure===403?'finmind_permission':failure===401?'finmind_token_rejected':'finmind_request_failed',upstream_http:res.status,upstream_status:Number.isFinite(status)?status:null});
 }
 if(!Array.isArray(raw.data))return reply(502,{status:502,error:'finmind_invalid_schema'});
 const data=raw.data.filter(x=>String(x?.date)===date&&String(x?.stock_id)===code);
 if(!data.length)return reply(422,{status:422,error:'finmind_empty_target_day',received_rows:raw.data.length});
 return reply(200,{status:200,data});
}
