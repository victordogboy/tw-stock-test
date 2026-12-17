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
import {c30FreeSourceRoute,C30FreeStore,runHourlyDownload,hourlyDownloadStatus} from './c30/free-source.mjs';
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
 scheduled(event,env,ctx){
  if(event.cron==='7 * * * *'){
   ctx.waitUntil(runHourlyDownload(env,event.scheduledTime));
   return;
  }
  ctx.waitUntil(fc23Stub(env).fetch(new Request('https://fc23.internal/fc23/refresh',{method:'POST'})));
  ctx.waitUntil(valuationStub(env).fetch(new Request('https://valuation.internal/valuation/refresh')));
 },
 fetch(request,env,ctx){
  if(new URL(request.url).pathname==='/api/c31/download-status')return hourlyDownloadStatus(request,env);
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
  if(new URL(request.url).pathname==='/api/c30/guard-b-audit-data')return guardBAuditDataRoute(request);
  if(new URL(request.url).pathname==='/api/c30/minute')return Promise.resolve().then(()=>c30MinuteRoute(request)).catch(()=>Response.json({ok:false,error:'MINUTE_WORKER_ERROR'},{status:503,headers:{'cache-control':'no-store'}}));
  if(new URL(request.url).pathname==='/api/c30/latest')return c30FreeDailyRoute(request,env);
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
 const c31AcV1Dates=new Set(["2021-05-04/1905","2024-07-22/2486","2025-08-29/1802","2025-08-29/2368","2025-08-29/2383","2025-08-29/2404","2025-08-29/3017","2025-08-29/3211","2025-08-29/6274","2025-08-29/8358","2025-09-01/1802","2025-09-01/2368","2025-09-01/2383","2025-09-01/2404","2025-09-01/3017","2025-09-01/3211","2025-09-01/6274","2025-09-01/8358","2025-09-02/1717","2025-09-02/2368","2025-09-02/2383","2025-09-02/2404","2025-09-02/2498","2025-09-02/3017","2025-09-02/3211","2025-09-02/6274","2025-09-02/8358","2025-09-03/1717","2025-09-03/1802","2025-09-03/2368","2025-09-03/2404","2025-09-03/2498","2025-09-03/3211","2025-09-03/6274","2025-09-03/8358","2025-09-04/1717","2025-09-04/2368","2025-09-04/2404","2025-09-04/2498","2025-09-04/3211","2025-09-04/6274","2025-09-04/8358","2025-09-05/2231","2025-09-05/2368","2025-09-05/2404","2025-09-05/2498","2025-09-05/3211","2025-09-05/3653","2025-09-05/6274","2025-09-05/8358","2025-09-08/2231","2025-09-08/2368","2025-09-08/2498","2025-09-08/3211","2025-09-08/3653","2025-09-08/4958","2025-09-08/8358","2025-09-09/2231","2025-09-09/2368","2025-09-09/2498","2025-09-09/3211","2025-09-09/3653","2025-09-09/4958","2025-09-09/8358","2025-09-10/2231","2025-09-10/2368","2025-09-10/2498","2025-09-10/3211","2025-09-10/3653","2025-09-10/4958","2025-09-10/8358","2025-09-11/2231","2025-09-11/2368","2025-09-11/2498","2025-09-11/3211","2025-09-11/3653","2025-09-11/4958","2025-09-11/8358","2025-09-12/2231","2025-09-12/2368","2025-09-12/2498","2025-09-12/3211","2025-09-12/3653","2025-09-12/4958","2025-09-12/8358","2025-09-15/2231","2025-09-15/2368","2025-09-15/2498","2025-09-15/3211","2025-09-15/3653","2025-09-15/4958","2025-09-15/8358","2025-09-16/1504","2025-09-16/2231","2025-09-16/2308","2025-09-16/2368","2025-09-16/3211","2025-09-16/3653","2025-09-16/4958","2025-09-16/8358","2025-09-17/1504","2025-09-17/2231","2025-09-17/2308","2025-09-17/2368","2025-09-17/3211","2025-09-17/3653","2025-09-17/4958","2025-09-18/1504","2025-09-18/2231","2025-09-18/2308","2025-09-18/2344","2025-09-18/2368","2025-09-18/3211","2025-09-18/3653","2025-09-18/4958","2025-09-19/1504","2025-09-19/2231","2025-09-19/2308","2025-09-19/2344","2025-09-19/2408","2025-09-19/3211","2025-09-19/3653","2025-09-19/4958","2025-09-22/1504","2025-09-22/2308","2025-09-22/2344","2025-09-22/2408","2025-09-22/3211","2025-09-22/3653","2025-09-22/4958","2025-09-23/1504","2025-09-23/2308","2025-09-23/2344","2025-09-23/2408","2025-09-23/3211","2025-09-23/3653","2025-09-23/4958","2025-09-24/1504","2025-09-24/2308","2025-09-24/2344","2025-09-24/2408","2025-09-24/3211","2025-09-24/3653","2025-09-24/4958","2025-09-24/6510","2025-09-25/1504","2025-09-25/2308","2025-09-25/2344","2025-09-25/2408","2025-09-25/3211","2025-09-25/3260","2025-09-25/3653","2025-09-25/4958","2025-09-25/6510","2025-09-26/1504","2025-09-26/2308","2025-09-26/2344","2025-09-26/2408","2025-09-26/3211","2025-09-26/3260","2025-09-26/3653","2025-09-26/6510","2025-04-11/2486","2025-04-11/3017","2025-04-11/3324","2025-04-11/6182","2025-04-11/8046","2025-04-15/2486","2025-04-15/3017","2025-04-15/3324","2025-04-15/6182","2025-04-15/8046","2025-04-16/2486","2025-04-16/3017","2025-04-16/3324","2025-04-16/6182","2025-04-16/8046","2025-04-17/2486","2025-04-17/3017","2025-04-17/3324","2025-04-17/6182","2025-04-17/8046","2025-04-18/2486","2025-04-18/3017","2025-04-18/3324","2025-04-18/6182","2025-04-18/8046","2025-04-21/2486","2025-04-21/3017","2025-04-21/3324","2025-04-21/6182","2025-04-21/8046","2025-04-22/2486","2025-04-22/3017","2025-04-22/3324","2025-04-22/6182","2025-04-22/8046","2025-04-23/2486","2025-04-23/3017","2025-04-23/3324","2025-04-23/6182","2025-04-23/8046","2025-04-24/2486","2025-04-24/3017","2025-04-24/3324","2025-04-24/6182","2025-04-24/8046","2025-04-25/2486","2025-04-25/3017","2025-04-25/3324","2025-04-25/6182","2025-04-25/8046","2025-04-28/2486","2025-04-28/3017","2025-04-28/3324","2025-04-28/6182","2025-04-28/8046","2025-04-29/2486","2025-04-29/3017","2025-04-29/3324","2025-04-29/6182","2025-04-29/8046","2025-04-30/2486","2025-04-30/3017","2025-04-30/3324","2025-04-30/6182","2025-04-30/8046","2025-05-02/2486","2025-05-02/3017","2025-05-02/3324","2025-05-02/6182","2025-05-02/8046","2025-04-14/2486","2025-04-14/6182","2025-04-14/8046","2022-07-14/2603","2022-07-14/3034","2022-07-14/3532","2022-07-14/8150","2022-07-15/2603","2022-07-15/3034","2022-07-15/3532","2022-07-15/8150","2022-07-18/2603","2022-07-18/3034","2022-07-18/3532","2022-07-18/8150","2022-07-19/2603","2022-07-19/3034","2022-07-19/3532","2022-07-19/8150","2022-07-20/2603","2022-07-20/3034","2022-07-20/3532","2022-07-20/8150","2022-07-21/2603","2022-07-21/3034","2022-07-21/3532","2022-07-21/8150","2022-07-22/2603","2022-07-22/3034","2022-07-22/3532","2022-07-22/8150","2022-07-25/2603","2022-07-25/3034","2022-07-25/3532","2022-07-25/8150","2022-07-26/2603","2022-07-26/3034","2022-07-26/3532","2022-07-26/8150","2022-07-27/2603","2022-07-27/3034","2022-07-27/3532","2022-07-27/8150","2022-07-28/2603","2022-07-28/3034","2022-07-28/3532","2022-07-28/8150","2022-07-29/2603","2022-07-29/3034","2022-07-29/3532","2022-07-29/8150","2022-08-01/2603","2022-08-01/3034","2022-08-01/3532","2022-08-01/8150","2022-08-02/2603","2022-08-02/3034","2022-08-02/3532","2022-08-02/8150","2022-08-03/2603","2022-08-03/3034","2022-08-03/3532","2022-08-03/8150","2020-03-25/1795","2020-03-25/2327","2020-03-25/3374","2020-03-25/5457","2020-03-25/9914","2020-03-26/1795","2020-03-26/2327","2020-03-26/3374","2020-03-26/5457","2020-03-26/9914","2020-03-27/1795","2020-03-27/2327","2020-03-27/3374","2020-03-27/5457","2020-03-27/9914","2020-03-30/1795","2020-03-30/2327","2020-03-30/3374","2020-03-30/5457","2020-03-30/9914","2020-03-31/1795","2020-03-31/2327","2020-03-31/3374","2020-03-31/5457","2020-03-31/9914","2020-04-01/1795","2020-04-01/2327","2020-04-01/3374","2020-04-01/5457","2020-04-01/9914","2020-04-06/1795","2020-04-06/2327","2020-04-06/3374","2020-04-06/5457","2020-04-06/9914","2020-04-07/1795","2020-04-07/2327","2020-04-07/3374","2020-04-07/5457","2020-04-07/9914","2020-04-08/1795","2020-04-08/2327","2020-04-08/3374","2020-04-08/5457","2020-04-08/9914","2020-04-09/1795","2020-04-09/2327","2020-04-09/3374","2020-04-09/5457","2020-04-09/9914","2020-04-10/1795","2020-04-10/2327","2020-04-10/3374","2020-04-10/5457","2020-04-10/9914","2020-04-13/1795","2020-04-13/2327","2020-04-13/3374","2020-04-13/5457","2020-04-13/9914","2020-04-14/1795","2020-04-14/2327","2020-04-14/3374","2020-04-14/5457","2020-04-14/9914","2020-04-15/1795","2020-04-15/2327","2020-04-15/3374","2020-04-15/5457","2020-04-15/9914","2020-04-16/1795","2020-04-16/2327","2020-04-16/3374","2020-04-16/5457","2020-04-16/9914"]);
 const guardB20261207Dates=new Set(["2026-11-27/2492","2026-11-27/3189","2026-11-27/3532","2026-11-27/6173","2026-11-30/2492","2026-11-30/3189","2026-11-30/3532","2026-11-30/6173","2026-12-01/2492","2026-12-01/3189","2026-12-01/3532","2026-12-01/6173","2026-12-02/1476","2026-12-02/2355","2026-12-02/2492","2026-12-02/2618","2026-12-02/3189","2026-12-02/3532","2026-12-02/5457","2026-12-02/6173","2026-12-03/1476","2026-12-03/2355","2026-12-03/2492","2026-12-03/3189","2026-12-03/3532","2026-12-03/5457","2026-12-03/6173","2026-12-04/1476","2026-12-04/2355","2026-12-04/2492","2026-12-04/3189","2026-12-04/3532","2026-12-04/5457","2026-12-04/6173"]);
 const guardBAllocationDates=new Set(["2019-02-18/3324","2019-02-18/6188","2019-02-27/2458","2019-02-27/3017","2019-02-27/3406","2019-02-27/9938","2019-03-04/1795","2019-03-04/4123","2019-05-06/3017","2019-05-06/3653","2019-05-06/6213","2019-05-06/6245","2019-07-02/2303","2019-07-02/2404","2019-07-02/2520","2019-07-02/2633","2019-07-02/3293","2019-07-02/3406","2019-07-02/6213","2019-07-02/8086","2019-07-02/9938","2019-07-15/3260","2019-07-15/3406","2019-08-29/2383","2019-08-29/3105","2019-08-29/3324","2019-08-29/3661","2019-08-29/3680","2019-08-29/6510","2019-08-29/8358","2019-09-04/2323","2019-09-04/3324","2019-09-10/2313","2019-09-10/2383","2019-09-10/3680","2019-09-10/8358","2019-09-17/2313","2019-09-17/2323","2019-09-17/3293","2019-09-17/6213","2019-09-17/8086","2019-09-17/8358","2019-09-20/2337","2019-09-20/3661","2019-09-20/3680","2019-09-25/2337","2019-09-25/3680","2019-09-25/8086","2019-09-25/8358","2019-10-30/3324","2019-10-30/6153","2019-11-06/3374","2019-11-06/6669","2019-12-04/2393","2019-12-04/8086","2019-12-06/3653","2019-12-06/6669","2019-12-12/2313","2019-12-12/2327","2019-12-24/3406","2019-12-24/3680","2019-12-24/6278","2020-01-03/3019","2020-01-03/4938","2020-02-17/2327","2020-02-17/3260","2020-02-17/6669","2020-03-16/3227","2020-03-16/3293","2020-03-16/6547","2020-03-17/8069","2020-03-19/3227","2020-03-19/3293","2020-03-20/6547","2020-03-20/8069","2020-06-23/3380","2020-06-23/3661","2020-07-16/2458","2020-07-16/3529","2020-07-16/3653","2020-07-16/3661","2020-07-16/3680","2020-07-16/4123","2020-07-16/4162","2020-07-16/5269","2020-07-16/6443","2020-12-03/1312","2020-12-03/6488","2020-12-16/2231","2020-12-16/2303","2020-12-25/2609","2020-12-25/3552","2020-12-29/2603","2020-12-29/2609","2020-12-29/3552","2021-01-05/2303","2021-01-05/2603","2021-01-08/2308","2021-01-08/2603","2021-01-08/2609","2021-01-08/2615","2021-05-03/2606","2021-05-03/2609","2021-05-04/2603","2021-05-04/2606","2021-05-04/2609","2021-05-18/1440","2021-05-18/1905","2021-05-18/2603","2021-05-18/2609","2021-05-21/1440","2021-05-21/1905","2021-05-25/2603","2021-05-25/2609","2021-06-21/1907","2021-06-21/2609","2021-06-21/2881","2021-07-12/1905","2021-07-12/1907","2021-07-12/2457","2021-07-12/2481","2021-07-12/2486","2021-07-12/2603","2021-07-12/2605","2021-07-12/2609","2021-07-12/5425","2021-11-10/1560","2021-11-10/2388","2021-11-10/2498","2022-01-10/1560","2022-01-10/2006","2022-01-10/2323","2022-01-10/2340","2022-01-10/2457","2022-01-10/2498","2022-01-10/2618","2022-01-10/3037","2022-01-10/6278","2022-01-10/8069","2022-11-29/1477","2022-11-29/1795","2022-11-29/2201","2022-11-29/2603","2022-11-29/2913","2022-11-29/3443","2022-11-29/6245","2022-11-30/1477","2022-11-30/2338","2022-12-05/2327","2022-12-05/2603","2022-12-06/1795","2022-12-06/2338","2023-02-03/1513","2023-02-03/2201","2023-02-03/2338","2023-02-03/2356","2023-02-03/3034","2023-02-03/3105","2023-02-03/3443","2023-02-03/5009","2023-02-03/8436","2023-02-17/1795","2023-02-17/3105","2023-03-09/1513","2023-03-09/1795","2023-03-09/2201","2023-03-09/5269","2023-06-29/1504","2023-06-29/2059","2023-07-06/1503","2023-07-06/2382","2023-12-18/2388","2023-12-18/3661","2023-12-18/8086","2023-12-19/2385","2023-12-19/3005","2023-12-19/3211","2023-12-19/3376","2023-12-19/5269","2024-02-21/3017","2024-02-21/3036","2024-02-21/3376","2024-02-22/1503","2024-02-22/3017","2024-03-07/1503","2024-03-07/3017","2024-03-08/3324","2024-03-08/3661","2024-03-08/9958","2024-03-13/1503","2024-03-13/3017","2024-03-13/3036","2024-03-13/3293","2024-03-14/1503","2024-03-14/2376","2024-03-14/3293","2024-04-17/1609","2024-04-17/3691","2024-04-17/6139","2024-08-06/2312","2024-08-06/2392","2024-08-06/2486","2024-08-06/3374","2024-08-07/4123","2024-08-07/8069","2024-08-09/2392","2024-08-12/2486","2024-08-12/3374","2024-08-12/4123","2024-08-13/2312","2024-08-13/8069","2024-10-07/2498","2024-10-07/3081","2024-10-07/3653","2024-10-07/9938","2024-10-09/2360","2024-10-09/2915","2024-10-09/3653","2024-10-09/3680","2024-10-09/9938","2024-10-14/2360","2024-10-14/3081","2024-10-14/3653","2024-11-05/2049","2024-11-05/2317","2024-11-05/2360","2024-11-05/3293","2024-11-05/3533","2024-11-05/3653","2024-11-05/8044","2024-11-05/9938","2025-02-25/1536","2025-02-25/2059","2025-02-25/2383","2025-02-25/3376","2025-04-08/1210","2025-04-08/3264","2025-04-08/4904","2025-04-08/6547","2025-04-09/1314","2025-04-09/2027","2025-04-09/2105","2025-04-14/4904","2025-04-15/1210","2025-04-15/1314","2025-04-15/2027","2025-04-15/2105","2025-04-15/3264","2025-04-15/6547","2025-07-01/2360","2025-07-01/2408","2025-07-14/3653","2025-07-14/8046","2025-07-16/3036","2025-07-16/8358","2025-08-15/8046","2025-08-15/8358","2025-08-21/3211","2025-08-21/8046","2025-11-28/2360","2025-11-28/2485","2025-12-03/2360","2025-12-03/3105","2025-12-03/6770","2025-12-09/2408","2025-12-09/2485","2025-12-11/2408","2025-12-11/3105","2025-12-17/2408","2025-12-17/2449","2025-12-17/2485","2025-12-17/8150","2025-12-22/2449","2025-12-22/6139","2025-12-23/3105","2025-12-23/3443","2025-12-23/6443","2025-12-23/6770","2025-12-24/2344","2025-12-24/2408","2025-12-24/2485","2025-12-24/3105","2025-12-24/6139","2025-12-24/6443","2025-12-24/6770","2025-12-24/8039","2026-01-06/2485","2026-01-06/3006","2026-01-13/6139","2026-01-13/6443","2026-01-13/8039","2026-01-13/8150","2026-01-14/6139","2026-01-14/6443","2026-01-14/8150","2026-01-21/6770","2026-01-21/8150","2026-01-22/3481","2026-01-22/6139","2026-01-28/2485","2026-01-28/3006","2026-01-28/3037","2026-02-02/2408","2026-02-02/3037","2026-02-02/8150","2026-04-17/2345","2026-04-17/3081","2026-04-17/3105","2026-04-17/8046","2026-04-20/2345","2026-04-20/3081","2026-04-20/3105","2026-04-23/3081","2026-04-23/6147","2026-04-27/3037","2026-04-27/6213","2026-04-27/8046","2026-04-28/2345","2026-04-28/2486","2026-04-28/3037","2026-04-28/3081","2026-04-28/3105","2026-04-28/6147","2026-04-28/6213","2026-04-28/8046","2026-04-29/2345","2026-04-29/2486","2026-04-29/6147","2026-04-29/8046","2026-04-30/4919","2026-04-30/6147","2026-05-20/2327","2026-05-20/2345","2026-05-20/2383","2026-05-20/3037","2026-05-20/6147","2026-05-20/6173","2026-05-20/6274","2026-05-20/6278","2026-07-20/6182","2026-07-20/6443","2026-07-21/2377","2026-07-21/2383","2026-07-21/2455","2026-07-21/6182","2026-07-24/2377","2026-07-24/2383","2026-07-24/2455","2026-11-06/2881","2026-11-06/2882","2026-11-06/3406","2026-11-06/3443","2026-11-09/2891","2026-11-10/2881","2026-11-10/2882","2026-11-10/2891","2026-11-10/3406","2026-11-13/3443","2026-11-17/3324","2026-11-17/3691","2026-11-17/6213","2026-11-18/3324","2026-11-18/3406","2026-11-18/3653","2026-11-18/3691","2026-11-18/6213","2019-09-18/2337","2020-06-10/2458","2020-06-10/3529","2021-04-22/6547","2021-06-10/1905","2021-06-24/2481","2021-07-13/3035","2021-07-13/5425","2023-07-05/1905","2023-12-22/6239","2023-12-26/2353","2025-12-18/2344","2025-12-18/2449"]);
 const priceLimit=u.searchParams.get('kind')==='price_limit';
 const limitCodes=new Set(['1476','2355','2492','2618','3189','3532','5457','6173']);
 const limitDates=new Set(['2026-11-23','2026-11-24','2026-11-25','2026-11-26','2026-11-27','2026-11-30','2026-12-01','2026-12-02','2026-12-03','2026-12-04']);
 const requestedDate=u.searchParams.get('date');
 const originalDate=Object.hasOwn(allowed,code)?allowed[code]:null;
 const date=priceLimit?(limitCodes.has(code)&&requestedDate==='2026-11-23'?'2026-11-23':null):requestedDate===null?originalDate:
   (requestedDate===originalDate||(evidenceDates.has(requestedDate+'/'+code)||rb09Dates.has(requestedDate+'/'+code)||c31AcV1Dates.has(requestedDate+'/'+code)||guardB20261207Dates.has(requestedDate+'/'+code)||guardBAllocationDates.has(requestedDate+'/'+code))?requestedDate:null);
 if(!date)return reply(400,{status:400,error:'stock_not_allowed'});
 const q=new URLSearchParams({dataset:priceLimit?'TaiwanStockPriceLimit':'TaiwanStockKBar',data_id:code,start_date:date});
 if(priceLimit)q.set('end_date','2026-12-04');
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
 const data=raw.data.filter(x=>(priceLimit?limitDates.has(String(x?.date)):String(x?.date)===date)&&String(x?.stock_id)===code);
 if(!data.length)return reply(422,{status:422,error:'finmind_empty_target_day',received_rows:raw.data.length});
 return reply(200,{status:200,data});
}


async function guardBAuditDataRoute(request, upstreamFetch=fetch) {
 const reply=(status,body)=>Response.json(body,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
 const u=new URL(request.url),origin=request.headers.get('origin');
 if(origin&&origin!==u.origin)return reply(403,{status:403,error:'cross_origin_rejected'});
 if(request.method!=='POST')return reply(405,{status:405,error:'post_required'});
 const token=(request.headers.get('authorization')||'').match(/^Bearer ([^\s]{30,4096})$/i)?.[1];
 if(!token)return reply(401,{status:401,error:'token_required'});
 const ds=u.searchParams.get('dataset'),start=u.searchParams.get('start_date'),end=u.searchParams.get('end_date');
 const globals=new Set(['TaiwanStockTradingDate','TaiwanFutOptDailyInfo']);
 const coreWide=ds==='TaiwanStockInstitutionalInvestorsBuySellWide';
 const n1Margin=ds==='TaiwanStockMarginPurchaseShortSale',n1Minute=ds==='TaiwanFuturesKBar';
 const daily=new Set(['TaiwanFuturesDaily','TaiwanStockPrice','TaiwanStockPriceAdj','TaiwanStockInstitutionalInvestorsBuySellWide']);
 const settlement=ds==='TaiwanFuturesFinalSettlementPrice';
 const coreLong=ds==='TaiwanStockInstitutionalInvestorsBuySell';
 if(!globals.has(ds)&&!daily.has(ds)&&!settlement&&!coreLong&&!n1Margin&&!n1Minute&&ds!=='TaiwanStockPriceLimit'&&ds!=='TaiwanStockDividendResult')return reply(400,{status:400,error:'dataset_not_allowed'});
 const code=u.searchParams.get('data_id');
 const pool=new Set('1101,1102,1210,1216,1301,1303,1312,1314,1319,1326,1402,1440,1476,1477,1503,1504,1513,1536,1560,1565,1590,1605,1609,1717,1718,1722,1795,1802,1904,1905,1907,1909,2002,2006,2027,2049,2059,2105,2201,2231,2301,2303,2308,2312,2313,2317,2323,2324,2327,2328,2330,2331,2332,2337,2338,2340,2344,2345,2347,2352,2353,2354,2355,2356,2357,2360,2368,2371,2376,2377,2379,2382,2383,2385,2388,2392,2393,2401,2404,2408,2409,2412,2439,2441,2449,2454,2455,2457,2458,2474,2481,2485,2486,2489,2492,2498,2515,2520,2542,2548,2603,2605,2606,2609,2610,2615,2618,2633,2634,2801,2834,2880,2881,2882,2883,2884,2885,2886,2887,2890,2891,2892,2913,2915,3005,3006,3008,3017,3019,3034,3035,3036,3037,3042,3044,3045,3078,3081,3105,3152,3189,3211,3227,3231,3260,3264,3293,3324,3374,3376,3380,3406,3443,3481,3529,3532,3533,3552,3653,3661,3673,3680,3691,3702,3706,3711,3714,4123,4128,4162,4736,4743,4904,4919,4938,4958,5009,5269,5274,5347,5388,5425,5457,5483,5534,5871,5880,5904,6005,6116,6121,6139,6147,6153,6173,6176,6182,6188,6213,6239,6245,6257,6269,6271,6274,6278,6279,6282,6285,6414,6443,6488,6510,6547,6669,6770,8039,8044,8046,8069,8086,8112,8150,8163,8299,8358,8436,9904,9914,9938,9939,9945,9958'.split(','));
 const byStock=!!code;
 const n1Scope=n1Margin&&pool.has(code)&&start==='2016-01-01'&&end==='2026-11-20'||n1Minute&&code==='TX'&&start===end&&start>='2016-01-01'&&end<='2026-11-20';
 if((n1Margin||n1Minute)&&!n1Scope)return reply(400,{status:400,error:'invalid_n1_scope'});
 const p26LimitCodes=new Set(["1569","1709","1714","2030","2221","2302","2305","2413","2426","2466","2472","2478","2483","3022","3026","3055","3090","3135","3163","3167","3234","3441","3455","3491","3498","3576","3605","4542","4764","4908","4971","4973","5291","5314","5328","5351","5386","5475","5498","6163","6187","6207","6217","6226","6265","6426","6446","6451","6515","6538","6588","6617","6672","6683","6715","6727","6830","6831","6834","6861","6933","6949","6957","7610","7717","7728","7734","7751","8027","8042","8043","8110","8227","8261","8454","9921"]);
 const p26Dates=new Set(["2026-11-23","2026-11-24","2026-11-25","2026-11-26","2026-11-27","2026-11-30","2026-12-01","2026-12-02","2026-12-03","2026-12-04","2026-12-07","2026-12-08","2026-12-09","2026-12-10"]);
 const p26EventDates=new Set(["2026-05-25","2026-06-22","2026-07-02","2026-07-09","2026-07-13","2026-11-23","2026-11-24","2026-11-25","2026-11-26","2026-11-27","2026-11-30","2026-12-01","2026-12-02","2026-12-03","2026-12-04","2026-12-07","2026-12-08","2026-12-09","2026-12-10"]);
 const p26Limit=byStock&&ds==='TaiwanStockPriceLimit'&&p26LimitCodes.has(code)&&start==='2026-01-01'&&end==='2026-11-20';
 const p26Market=!byStock&&start===end&&p26Dates.has(start)&&['TaiwanStockPrice','TaiwanStockPriceLimit'].includes(ds);
 const p26Dividend=!byStock&&ds==='TaiwanStockDividendResult'&&start===end&&p26EventDates.has(start);
 if(ds==='TaiwanStockDividendResult'&&!p26Dividend)return reply(400,{status:400,error:'invalid_p26_event_scope'});
 const r1RecentChip=coreWide&&!byStock&&start===end&&p26Dates.has(start);
 if(coreWide&&(byStock||start!==end||start<'2015-12-21'||(end>'2026-11-20'&&!r1RecentChip)))return reply(400,{status:400,error:'invalid_core_chip_scope'});
 const cashGroups=[["2022-09-07","2022-09-07",["2603"]],["2018-10-31","2019-01-03",["8489","2375"]],["2020-03-17","2020-05-22",["6523","5227","6558"]],["2022-06-30","2022-09-01",["1453","3675","3228","4968"]],["2025-04-01","2025-06-09",["2314","6515","3466","3379"]]];
 const cashReplay=byStock&&['TaiwanStockPriceLimit','TaiwanStockPriceAdj'].includes(ds)&&cashGroups.some(([a,b,codes])=>a===start&&b===end&&codes.includes(code));
 const r1FeaturePairs=new Set(["1201-2017","1304-2016","1304-2017","1304-2018","1532-2016","1532-2017","1702-2017","1702-2021","1704-2016","1704-2017","1704-2018","1704-2019","1707-2017","1707-2018","1707-2020","1707-2022","1707-2023","1711-2017","1789-2017","2014-2022","2014-2023","2014-2024","2014-2025","2014-2026","2062-2017","2311-2017","2311-2018","2325-2016","2325-2017","2325-2018","2406-2016","2406-2017","2448-2016","2448-2017","2448-2018","2448-2019","2448-2020","2545-2016","2545-2017","2823-2016","2823-2017","2823-2018","2823-2019","2823-2020","2823-2021","2888-2016","2888-2017","2888-2018","2888-2019","2888-2020","2888-2021","2888-2022","2888-2023","2888-2024","2888-2025","3022-2017","3060-2017","3454-2017","3514-2017","3514-2018","3561-2017","3561-2018","3576-2017","3576-2019","3698-2017","3698-2018","3698-2019","3698-2020","4105-2017","4105-2018","4960-2016","4960-2017","4960-2018","4960-2019","5349-2017","5349-2018","5349-2019","5349-2020","5371-2017","5371-2018","5371-2019","5371-2020","5371-2021","5371-2022","5371-2023","5371-2024","5371-2025","5371-2026","5478-2017","5478-2018","6214-2016","6214-2017","6214-2019","6214-2020","6244-2017","6244-2018","6244-2019","6462-2020","6462-2021","6462-2022","6462-2023","8942-2017","8942-2018","8942-2021"]);
 const r1Year=start?.slice(0,4);
 const r1Feature=byStock&&(coreLong||ds==='TaiwanStockPriceAdj')&&r1FeaturePairs.has(code+'-'+r1Year)&&start===r1Year+'-01-01'&&end===(r1Year==='2026'?'2026-11-20':r1Year+'-12-31');
 if(coreLong&&!r1Feature)return reply(400,{status:400,error:'invalid_r1_feature_scope'});
 const r1LimitPairs=new Set(["1201-2017","1304-2016","1304-2017","1304-2018","1532-2016","1532-2017","1702-2017","1702-2021","1704-2016","1704-2017","1704-2018","1704-2019","1707-2017","1707-2018","1707-2020","1707-2022","1707-2023","1711-2017","1789-2017","2014-2022","2014-2023","2014-2024","2014-2025","2014-2026","2062-2017","2311-2017","2311-2018","2323-2019","2325-2016","2325-2017","2325-2018","2327-2025","2340-2017","2340-2019","2352-2025","2404-2018","2406-2016","2406-2017","2448-2016","2448-2017","2448-2018","2448-2019","2448-2020","2489-2021","2545-2016","2545-2017","2823-2016","2823-2017","2823-2018","2823-2019","2823-2020","2823-2021","2888-2016","2888-2017","2888-2018","2888-2019","2888-2020","2888-2021","2888-2022","2888-2023","2888-2024","2888-2025","3022-2017","3060-2017","3454-2017","3514-2017","3514-2018","3561-2017","3561-2018","3576-2017","3576-2019","3698-2017","3698-2018","3698-2019","3698-2020","4105-2017","4105-2018","4960-2016","4960-2017","4960-2018","4960-2019","5349-2017","5349-2018","5349-2019","5349-2020","5371-2017","5371-2018","5371-2019","5371-2020","5371-2021","5371-2022","5371-2023","5371-2024","5371-2025","5371-2026","5478-2017","5478-2018","6121-2017","6214-2016","6214-2017","6214-2019","6214-2020","6244-2017","6244-2018","6244-2019","6271-2020","6462-2020","6462-2021","6462-2022","6462-2023","8942-2017","8942-2018","8942-2021","9945-2018"]);
 const r1Limit=byStock&&ds==='TaiwanStockPriceLimit'&&r1LimitPairs.has(code+'-'+r1Year)&&start===r1Year+'-01-01'&&end===(r1Year==='2026'?'2026-11-20':r1Year+'-12-31');
 const originalWarmup=byStock&&ds==='TaiwanStockPrice'&&pool.has(code)&&start==='2025-11-01'&&end==='2026-12-04';
 if((byStock&&!cashReplay&&!originalWarmup&&!r1Feature&&!r1Limit&&!p26Limit&&!n1Scope)||(!byStock&&ds==='TaiwanStockPriceLimit'&&!p26Market))return reply(400,{status:400,error:'invalid_stock_scope'});
 const q=new URLSearchParams({dataset:ds});if(byStock)q.set('data_id',code);
 const validDate=d=>/^\d{4}-\d{2}-\d{2}$/.test(d||'')&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
 if(globals.has(ds)){
  if(start||end)return reply(400,{status:400,error:'unexpected_dates'});
 }else{
  if(!validDate(start)||!validDate(end)||start<'2015-01-01'||(end>'2026-12-04'&&!p26Market&&!p26Dividend&&!r1RecentChip)||start>end||
     (daily.has(ds)&&!byStock&&start!==end)||(settlement&&start.slice(0,7)!==end.slice(0,7)))return reply(400,{status:400,error:'invalid_date_range'});
  q.set('start_date',start);if(!n1Minute)q.set('end_date',end);
 }
 let res,raw;
 try{
  let endpoint='https://api.finmindtrade.com/api/v4/data?'+q;
  for(let hop=0;hop<3;hop++){
   res=await upstreamFetch(endpoint,{headers:{Authorization:'Bearer '+token,Accept:'application/json'},signal:AbortSignal.timeout(45000),redirect:'manual'});
   if(![301,302,303,307,308].includes(res.status))break;
   const loc=res.headers.get('location');if(!loc)return reply(502,{status:502,error:'redirect_missing'});
   const dest=new URL(loc,endpoint);if(dest.origin!=='https://api.finmindtrade.com')return reply(502,{status:502,error:'external_redirect'});
   endpoint=dest.href;
  }
  if([301,302,303,307,308].includes(res.status))return reply(502,{status:502,error:'redirect_loop'});
  raw=await res.json();
 }catch{return reply(502,{status:502,error:'finmind_connection_or_json_failed'});}
 const status=Number(raw?.status);
 if(!res.ok||status!==200){const failure=[401,402,403,429].includes(res.status)?res.status:[401,402,403,429].includes(status)?status:502;return reply(failure,{status:failure,error:'finmind_request_failed',upstream_http:res.status,upstream_status:Number.isFinite(status)?status:null});}
 if(!Array.isArray(raw.data))return reply(502,{status:502,error:'invalid_schema'});
 if(!raw.data.length)return reply(422,{status:422,error:'empty_unverified'});
 if(coreWide){
  const upstream_rows=raw.data.length;
  const fields=['Foreign_Investor_buy','Foreign_Investor_sell','Investment_Trust_buy','Investment_Trust_sell','Dealer_Hedging_buy','Dealer_Hedging_sell'];
  // Preserve every returned ordinary four-digit candidate row, including explicit zero values.
  // The four-digit filter is NOT proof of listing or instrument identity.
  const data=raw.data.filter(r=>r&&/^[1-9]\d{3}$/.test(String(r.stock_id)));
  if(data.length<500)return reply(422,{status:422,error:'core_market_coverage_needs_review',upstream_rows,received_rows:data.length});
  if(data.some(r=>r.date!==start||fields.some(k=>!Object.hasOwn(r,k)||r[k]===null||r[k]===''||!Number.isFinite(Number(r[k]))||Number(r[k])<0)))return reply(422,{status:422,error:'core_chip_required_columns_or_date_invalid',required:fields,upstream_rows,received_rows:data.length});
  if(new Set(data.map(r=>String(r.stock_id))).size!==data.length)return reply(422,{status:422,error:'duplicate_stock_rows',upstream_rows,received_rows:data.length});
  return reply(200,{status:200,source:'FinMind',dataset:ds,data_id:null,start_date:start,end_date:end,rows:data.length,upstream_rows,scope:'four_digit_candidates_only_not_verified_listing_or_full_coverage',data});
 }
 const required=n1Margin?['date','stock_id','MarginPurchaseTodayBalance','MarginPurchaseYesterdayBalance','MarginPurchaseBuy','MarginPurchaseSell','ShortSaleTodayBalance','ShortSaleYesterdayBalance','ShortSaleBuy','ShortSaleSell','MarginPurchaseLimit','ShortSaleLimit']:n1Minute?['date','futures_id','contract_date','minute','open','high','low','close','volume']:p26Dividend?['date','stock_id','before_price','after_price','stock_and_cache_dividend','stock_or_cache_dividend','reference_price']:coreLong?['date','stock_id','name','buy','sell']:ds==='TaiwanStockTradingDate'?['date']:ds==='TaiwanFutOptDailyInfo'?['code','type','name']:ds==='TaiwanFuturesDaily'?['date','futures_id','contract_date','volume','open_interest']:settlement?['date','futures_id','underlying_code','contract_month']:ds==='TaiwanStockPriceLimit'?['date','stock_id','reference_price','limit_up','limit_down']:['date','stock_id','close','max','min','Trading_Volume','Trading_money'];
 if(raw.data.some(row=>!row||required.some(k=>!Object.hasOwn(row,k))))return reply(422,{status:422,error:'missing_required_columns',required});
 if(!globals.has(ds)&&raw.data.some(r=>!validDate(r.date)||r.date<start||r.date>end))return reply(422,{status:422,error:'date_scope_mismatch'});
 if(coreLong&&raw.data.some(r=>typeof r.name!=='string'||!r.name.trim()||['buy','sell'].some(k=>r[k]===null||r[k]===''||!Number.isFinite(Number(r[k]))||Number(r[k])<0)))return reply(422,{status:422,error:'invalid_institutional_values'});
 if(ds==='TaiwanFuturesDaily'&&new Set(raw.data.map(r=>r.futures_id)).size<2)return reply(422,{status:422,error:'not_all_market_evidence'});
 if(byStock&&raw.data.some(r=>String(n1Minute?r.futures_id:r.stock_id)!==code))return reply(422,{status:422,error:'stock_scope_mismatch'});
 if(n1Margin||n1Minute){const numeric=required.filter(k=>!['date','stock_id','futures_id','contract_date','minute'].includes(k));if(raw.data.some(r=>numeric.some(k=>r[k]===null||r[k]===''||!Number.isFinite(Number(r[k]))||Number(r[k])<0)))return reply(422,{status:422,error:'invalid_n1_numeric_values'});const keys=raw.data.map(r=>n1Margin?r.date+'|'+r.stock_id:r.date+'|'+r.futures_id+'|'+r.contract_date+'|'+r.minute);if(new Set(keys).size!==keys.length)return reply(422,{status:422,error:'duplicate_n1_rows'});}
 if(!byStock&&(['TaiwanStockPrice','TaiwanStockPriceAdj'].includes(ds)||(p26Market&&ds==='TaiwanStockPriceLimit'))&&new Set(raw.data.filter(r=>/^\d{4}$/.test(String(r.stock_id))).map(r=>r.stock_id)).size<500)return reply(422,{status:422,error:'market_coverage_needs_review'});
 if((p26Market||p26Limit)&&new Set(raw.data.map(r=>r.date+'|'+String(r.stock_id))).size!==raw.data.length)return reply(422,{status:422,error:'duplicate_p26_rows'});
 if(p26Market&&ds==='TaiwanStockPrice'&&raw.data.some(r=>!Object.hasOwn(r,'open')||!Object.hasOwn(r,'spread')))return reply(422,{status:422,error:'p26_missing_open_or_spread'});
 return reply(200,{status:200,source:'FinMind',dataset:ds,data_id:code,start_date:start,end_date:end,rows:raw.data.length,data:raw.data});
}
