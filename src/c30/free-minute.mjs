// C30 minute OHLCV proxy; the caller's Fugle API key is NEVER stored.
// Requests are per-stock; caller handles pacing (basic Fugle: 60/min).
const HEAD={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const json=(o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:HEAD});
// Modern TW market timestamps are UTC+8; avoid constructing an Intl formatter for every bar.
function taipei(t){if(!Number.isFinite(t))return {};const s=new Date(t+28800000).toISOString();return {date:s.slice(0,10),minute:s.slice(11,16)+':00'}}
function number(v){if(v===undefined||v===null||v==='')return NaN;return Number(v)}
function validBar(r){return r.date&&/^([01]\d|2[0-3]):[0-5]\d:00$/.test(r.minute)&&[r.open,r.high,r.low,r.close,r.volume_shares].every(Number.isFinite)&&r.open>0&&r.close>0&&r.low>0&&r.high>0&&r.low<=Math.min(r.open,r.close)&&r.high>=Math.max(r.open,r.close)&&r.volume_shares>=0}
function normalize(rows,provider,code,parse){const seen=new Map();for(const x of rows){const stamp=parse(x);if(!stamp)continue;const bar={...stamp,stock_id:code,open:number(x.open),high:number(x.high),low:number(x.low),close:number(x.close),volume_shares:number(x.volume),source:provider};if(validBar(bar)&&bar.minute>='09:00:00'&&bar.minute<='14:30:00')seen.set(bar.date+'|'+bar.minute,bar)}return [...seen.values()].sort((a,b)=>(a.date+' '+a.minute).localeCompare(b.date+' '+b.minute))}
function shortResult(code,provider,bars){return {ok:true,code,provider,interval:'1m',volume_unit:'shares',minute_label:'bar_open_time_asia_taipei',first:bars[0]?.date+' '+bars[0]?.minute,last:bars.at(-1)?.date+' '+bars.at(-1)?.minute,bars}}
async function fugle(code,key){const url='https://api.fugle.tw/marketdata/v1.0/stock/historical/candles/'+code+'?timeframe=1&adjusted=false&fields=open,high,low,close,volume&sort=asc';const r=await fetch(url,{headers:{'X-API-KEY':key,'accept':'application/json'},signal:AbortSignal.timeout(20000)});if(!r.ok)throw new Error(r.status===429?'FUGLE_RATE_LIMIT':r.status===403||r.status===401?'FUGLE_KEY_OR_PERMISSION':'FUGLE_HTTP_'+r.status);const j=await r.json();if(j.symbol&&String(j.symbol)!==code)throw Error('FUGLE_SYMBOL_MISMATCH');if(j.timeframe&&String(j.timeframe)!=='1')throw Error('FUGLE_TIMEFRAME_MISMATCH');const bars=normalize(j.data||[],'Fugle historical 1m',code,x=>{const t=Date.parse(x?.date);return Number.isFinite(t)?taipei(t):null});if(!bars.length)throw Error('FUGLE_NO_VALID_BARS');return shortResult(code,'Fugle Free API',bars)}
async function yahoo(code,market,date,fetchImpl=fetch){
 const symbol=code+(market==='TPEx'?'.TWO':'.TW'),today=taipei(Date.now()).date;
 // Live cards need only one trading session. Preserve the 7d download contract.
 const range=date===today?'1d':'7d',fails=[];
 for(const host of ['query1.finance.yahoo.com','query2.finance.yahoo.com']){
  try{
   const u='https://'+host+'/v8/finance/chart/'+symbol+'?range='+range+'&interval=1m&includePrePost=false';
   const r=await fetchImpl(u,{headers:{accept:'application/json','user-agent':'Mozilla/5.0'},signal:AbortSignal.timeout(12000)});
   if(!r.ok){fails.push('HTTP_'+r.status);continue}
   const raw=await r.text();let j;
   try{j=JSON.parse(raw)}catch{fails.push('NON_JSON_'+r.status);continue}
   const z=j?.chart?.result?.[0],q=z?.indicators?.quote?.[0],ts=z?.timestamp;
   if(z?.meta?.symbol&&String(z.meta.symbol).toUpperCase()!==symbol)throw Error('SYMBOL_MISMATCH');
   if(!Array.isArray(ts)||!q)throw Error('NO_RESULT');
   const rows=ts.map((t,i)=>({...taipei(t*1000),open:q.open?.[i],high:q.high?.[i],low:q.low?.[i],close:q.close?.[i],volume:q.volume?.[i]}));
   let bars=normalize(rows,'Yahoo 1m',code,x=>({date:x.date,minute:x.minute}));
   if(date)bars=bars.filter(b=>b.date===date);
   if(bars.length)return shortResult(code,'Yahoo chart fallback',bars);
   fails.push('NO_VALID_BARS');
  }catch(e){fails.push(e?.name==='TimeoutError'||e?.name==='AbortError'?'TIMEOUT':String(e?.message||'NETWORK').slice(0,60))}
 }
 throw Error('YAHOO_FAILURE: '+fails.join(','));
}
export async function c30MinuteRoute(req,fetchImpl=fetch){const u=new URL(req.url);if(req.method!=='GET')return json({ok:false,error:'GET_ONLY'},405);const code=u.searchParams.get('code')||'',provider=u.searchParams.get('provider')||'fugle',market=u.searchParams.get('market')||'TWSE',date=u.searchParams.get('date');if(date&&(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>taipei(Date.now()).date))return json({ok:false,error:'BAD_DATE'},400);if(!/^\d{4}$/.test(code)||!['fugle','yahoo'].includes(provider)||!['TWSE','TPEx'].includes(market))return json({ok:false,error:'BAD_INPUT'},400);const origin=req.headers.get('Origin');if(origin&&origin!==u.origin)return json({ok:false,error:'BAD_ORIGIN'},403);const key=req.headers.get('x-c30-fugle-key')||'';if(provider==='fugle'&&(!key||key.length>512||/[\r\n]/.test(key)))return json({ok:false,error:'FUGLE_KEY_REQUIRED'},401);
try{return json(await (provider==='fugle'?fugle(code,key):yahoo(code,market,date,fetchImpl)))}catch(e){const err=String(e?.message||e).slice(0,180);return json({ok:false,code,provider,error:err},err.includes('RATE_LIMIT')?429:502)}}
export const c30MinuteTest={taipei,validBar,normalize};
