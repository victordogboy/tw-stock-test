// Free, dated, exchange-verified EOD data for frozen C30. Not an order generator.
const hdr={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const reply=(x,s=200)=>new Response(JSON.stringify(x),{status:s,headers:hdr});
const n=x=>{if(x===null||x===undefined||x==='')return null;const v=Number(String(x).replace(/,/g,'').replace(/[+−]/g,'').trim());return Number.isFinite(v)?v:null};
function iso(s){s=String(s??'').trim();let m=s.match(/^(\d{4})-(\d\d)-(\d\d)$/),y,a,b;if(!m)m=s.match(/^(\d{4})(\d\d)(\d\d)$/);if(m){y=m[1];a=m[2];b=m[3]}else{m=s.match(/^(\d{3})(\d\d)(\d\d)$/)||s.match(/^(\d{3})\/(\d\d)\/(\d\d)$/);if(!m)return null;y=String(Number(m[1])+1911);a=m[2];b=m[3]}const d=y+'-'+a+'-'+b;return Number.isFinite(Date.parse(d))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d?d:null}
function taipeiDate(){const o={};for(const p of new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()))o[p.type]=p.value;return o.year+'-'+o.month+'-'+o.day}
function sessions(){const a=[],ms=Date.parse(taipeiDate()+'T00:00:00Z');for(let k=0;k<7;k++){const z=new Date(ms-86400000*k);if(![0,6].includes(z.getUTCDay()))a.push(z.toISOString().slice(0,10))}return a}
const good=r=>[r.open,r.high,r.low,r.close].every(v=>Number.isFinite(v)&&v>0)&&r.low<=r.open&&r.open<=r.high&&r.low<=r.close&&r.close<=r.high&&Number.isFinite(r.volume_shares)&&r.volume_shares>=0;
async function get(u){const r=await fetch(u,{headers:{accept:'application/json','user-agent':'C30-official-EOD'},signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('HTTP '+r.status);return r.json()}
function twseParse(j,d){if(!Array.isArray(j?.tables))throw Error('TWSE JSON 無 tables');const actual=iso(j.date||j.Date);if(actual&&actual!==d)throw Error('TWSE 日期不一致 '+actual);let tab=null,k;for(const t of j.tables){const f=t.fields||[],find=s=>f.findIndex(x=>String(x).replace(/\s/g,'').includes(s));const z={code:find('證券代號'),name:find('證券名稱'),open:find('開盤價'),high:find('最高價'),low:find('最低價'),close:find('收盤價'),volume:find('成交股數')};if(Object.values(z).every(i=>i>=0)&&t.data?.length>250){tab=t;k=z;break}}if(!tab)throw Error('TWSE 欄位或列數不足');const rows=[];for(const x of tab.data){if(!Array.isArray(x))continue;const code=String(x[k.code]??'').trim();if(!/^\d{4}$/.test(code))continue;const row={date:d,market:'TWSE',code,name:String(x[k.name]??'').trim(),open:n(x[k.open]),high:n(x[k.high]),low:n(x[k.low]),close:n(x[k.close]),volume_shares:n(x[k.volume]),source:'TWSE MI_INDEX'};if(good(row))rows.push(row)}if(rows.length<400)throw Error('TWSE 價量不足 '+rows.length);return {date:d,rows}}
async function twse(){const failures=[];for(const d of sessions()){const u='https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date='+d.replace(/-/g,'')+'&type=ALLBUT0999&response=json';try{return {...twseParse(await get(u),d),url:u}}catch(e){failures.push(d+' '+String(e?.message||e).slice(0,100))}}throw Error('TWSE 最近交易日失敗：'+failures.join('; '))}
function tpexParse(j){if(!Array.isArray(j))throw Error('TPEx 格式非陣列');const rows=[],ds=new Set();for(const x of j){const d=iso(x?.Date),code=String(x?.SecuritiesCompanyCode??'').trim();if(!d||!/^\d{4}$/.test(code))continue;ds.add(d);const row={date:d,market:'TPEx',code,name:String(x.CompanyName??''),open:n(x.Open),high:n(x.High),low:n(x.Low),close:n(x.Close),volume_shares:n(x.TradingShares),source:'TPEx daily_close_quotes'};if(good(row))rows.push(row)}if(ds.size!==1)throw Error('TPEx 日期異常 '+[...ds].join(','));if(rows.length<250)throw Error('TPEx 價量不足 '+rows.length);return {date:[...ds][0],rows,url:'https://www.tpex.org.tw/openapi/v1/tpex_mainboard_daily_close_quotes'}}
async function tpex(){
 const url='https://www.tpex.org.tw/openapi/v1/tpex_mainboard_daily_close_quotes';
 const response=await fetch(url,{redirect:'manual',headers:{accept:'application/json'},signal:AbortSignal.timeout(12000)});
 if(response.status>=300&&response.status<400)throw Error('TPEx OpenAPI 重新導向異常');
 if(!response.ok)throw Error('TPEx OpenAPI HTTP '+response.status);
 return tpexParse(await response.json());
}
export async function tpexDated(date){
 const day=date.replaceAll('-','/');
 const urls=[
  'https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date='+day+'&id=&response=json',
  'https://www.tpex.org.tw/www/zh-tw/afterTrading/otc?'+new URLSearchParams({date:day,type:'EW',response:'json'})
 ];
 let failure;
 for(const url of urls){
  try{
   const response=await fetch(url,{redirect:'manual',headers:{accept:'application/json','accept-language':'zh-TW'},signal:AbortSignal.timeout(15000)});
   if(!response.ok)throw Error('TPEx 指定日期查詢 HTTP '+response.status);
   return datedQuotes(await response.json(),date,url);
  }catch(error){failure=error}
 }
 throw failure;
}
function datedQuotes(raw,date,url){
 if(iso(raw.date)!==date)throw Error('TPEx 指定日期查詢回傳日期不符');
 const table=raw.tables?.find(t=>Array.isArray(t.fields)&&Array.isArray(t.data)&&t.fields.includes('代號')&&t.fields.includes('成交股數'));
 if(!table?.data?.length)throw Error('TPEx 指定日期查詢無上櫃股票行情');
 const fields=['代號','名稱','開盤','最高','最低','收盤','成交股數'];
 const columns=fields.map(name=>table.fields?.indexOf(name)??-1);
 if(columns.some(i=>i<0))throw Error('TPEx 指定日期查詢欄位不完整');
 const rows=[];
 for(const values of table.data){
  const [code,name,open,high,low,close,volume]=columns.map(i=>values[i]);
  if(!/^\d{4}$/.test(String(code)))continue;
  const row={date,market:'TPEx',code:String(code),name:String(name??''),open:n(open),high:n(high),low:n(low),close:n(close),volume_shares:n(volume),source:'TPEx afterTrading'};
  if(good(row))rows.push(row);
 }
 if(rows.length<250||new Set(rows.map(row=>row.code)).size!==rows.length)throw Error('TPEx 指定日期價量不足或代號重複');
 return {date,rows,url};
}
// This snapshot contains only public TPEx exchange data. Never substitute a
// different date or a partial symbol list if the direct exchange feed fails.
export function exchangeSnapshot({date,rows,url}){
 return {date,url,fields:['代號','名稱','開盤','最高','最低','收盤','成交股數'],
  data:rows.map(r=>[r.code,r.name,r.open,r.high,r.low,r.close,r.volume_shares])};
}
export function decodeSnapshot(raw,date){
 if(!date || iso(date)!==date || raw?.date!==date || !raw.url?.startsWith('https://www.tpex.org.tw/www/zh-tw/afterTrading/'))
  throw Error('TPEx 封存來源或日期不符');
 const parsed=datedQuotes({date,tables:[raw]},date,raw.url);
 if(parsed.rows.length<700 || parsed.rows.length!==raw.data.length)throw Error('TPEx 封存不完整');
 return {...parsed,via:'exchange_snapshot'};
}
async function readSnapshot(env,date){
 if(!env?.ASSETS)return null;
 try{
  const r=await env.ASSETS.fetch(new Request('https://assets.internal/c30/tpex-latest.json'));
  return r.ok?decodeSnapshot(await r.json(),date):null;
 }catch{return null}
}
export async function c30FreeDailyRoute(request,env){
 if(request.method!=='GET')return reply({ok:false,error:'GET only'},405);
 const [listed,otc]=await Promise.allSettled([twse(),tpex()]);
 const a=listed.status==='fulfilled'?listed.value:null;
 let b=otc.status==='fulfilled'?otc.value:null,otcError=otc.reason;
 if(a&&b?.date!==a.date){
  try{b=await readSnapshot(env,a.date)??await tpexDated(a.date)}catch(error){otcError=error}
 }
const errors=[];if(!a)errors.push({market:'TWSE',error:String(listed.reason?.message||listed.reason)});if(!b)errors.push({market:'TPEx',error:String(otcError?.message||otcError)});const ok=Boolean(a&&b&&a.date===b.date);
if(ok&&new URL(request.url).searchParams.get('download')==='csv'){
 const fields=['date','market','code','open','high','low','close','volume_shares'];
 const lines=[fields.join(','),...[...a.rows,...b.rows].map(row=>fields.map(key=>row[key]).join(','))];
 return new Response('\uFEFF'+lines.join('\r\n'),{headers:{'content-type':'text/csv;charset=utf-8','content-disposition':'attachment; filename="C30_market_'+a.date+'.csv"','cache-control':'no-store'}});
}
if(a&&b&&!ok)errors.push({market:'DATE_MISMATCH',error:a.date+' / '+b.date});return reply({ok,provider:'FREE_OFFICIAL_EOD',captured_at:new Date().toISOString(),as_of:ok?a.date:null,same_trade_date:ok,ready_for_trade_plan:false,trade_plan_reason:'未執行 C30 原版凍結引擎',markets:{twse:a?{date:a.date,rows:a.rows,count:a.rows.length,url:a.url}:null,tpex:b?{date:b.date,rows:b.rows,count:b.rows.length,url:b.url,via:b.via||'direct'}:null},errors},ok?200:206)}
export const c30Test={iso,twseParse,tpexParse,datedQuotes,tpexDated};
