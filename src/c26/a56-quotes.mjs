/** Yahoo session quotes for display only; never write strategy positions. */
const headers={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers});
const positive=x=>Number.isFinite(x)&&x>0;
const day=ms=>new Date(ms+28800000).toISOString().slice(0,10);
const price=x=>positive(x)?Number(x.toFixed(4)):null;
export function parseYahooDaily(raw,symbol,now=Date.now()){
 const r=raw?.chart?.result?.[0],m=r?.meta,a=r?.timestamp,q=r?.indicators?.quote?.[0];
 if(!r||m?.symbol!==symbol||m.exchangeTimezoneName!=='Asia/Taipei'||m.dataGranularity!=='1d'||!Array.isArray(a)||!q)return null;
 const ms=m.regularMarketTime*1000;
 if(!Number.isFinite(ms)||ms<1577836800000||ms>now+90000||!positive(m.regularMarketPrice))return null;
 const tradeDate=day(ms);
 const valid=t=>Number.isFinite(t)&&t>1577836800&&t<=ms/1000;
 const i=a.findLastIndex(t=>valid(t)&&day(t*1000)===tradeDate);
 if(i<0)return null;
 const o=q.open?.[i],h=q.high?.[i],l=q.low?.[i],last=m.regularMarketPrice;
 if(![o,h,l].every(positive)||h<l||h+1e-4<Math.max(o,last)||l-1e-4>Math.min(o,last))return null;
 let previous=null;
 for(let k=i-1;k>=0;k--)if(valid(a[k])&&day(a[k]*1000)<tradeDate&&positive(q.close?.[k])){previous=q.close[k];break}
 const today=day(now),hm=new Date(now+28800000).toISOString().slice(11,16);
 const state=tradeDate!==today?'previous_session':hm<'09:00'?'preopen':hm<='13:30'?'trading':'closed';
 return {code:symbol.split('.')[0],symbol,exchange:symbol.endsWith('.TWO')?'TPEX':'TWSE',
 price:price(last),open:price(o),high:price(h),low:price(l),prev_close:price(previous),
 change_pct:previous?(last/previous-1)*100:null,trade_date:tradeDate,source:'Yahoo Finance',source_time:new Date(ms).toISOString(),
 source_url:'https://tw.stock.yahoo.com/quote/'+symbol,session_state:state,
 quote_age_seconds:Math.max(0,Math.round((now-ms)/1000)),delayed:state==='trading'&&now-ms>180000,
 ohl_period:'session_to_date',is_today:tradeDate===today,strategy_signal_validated:false};
}
const exchanges=new Map();
export async function fetchYahooStock(code,fetchImpl=fetch,now=Date.now()){
 const suffixes=exchanges.has(code)?[exchanges.get(code)]:['TW','TWO'];
 let lastError='報價來源暫無有效回應';
 for(const suffix of suffixes){
  const symbol=code+'.'+suffix;
  for(const host of ['query1.finance.yahoo.com','query2.finance.yahoo.com']){
   try{
    const r=await fetchImpl('https://'+host+'/v8/finance/chart/'+symbol+'?interval=1d&range=5d',{
     headers:{accept:'application/json','user-agent':'Mozilla/5.0'},signal:AbortSignal.timeout(3500)});
    if(r.status===404)break;
    if(!r.ok)throw Error('HTTP '+r.status);
    const q=parseYahooDaily(await r.json(),symbol,now);
    if(!q)throw Error('股票、日期或當日OHL未通過核對');
    exchanges.set(code,suffix);return {...q,status:'available'};
   }catch(e){lastError=String(e?.message||'來源暫不可用').slice(0,100)}
  }
 }
 return {code,status:'unavailable',source:'Yahoo Finance',error:lastError,price:null,open:null,high:null,low:null,source_time:null};
}
export async function a56QuotesRoute(request,env={},fetchImpl=fetch){
 if(request.method!=='GET')return json({ok:false,error:'GET required'},405);
 const u=new URL(request.url),codes=[...new Set((u.searchParams.get('codes')||'').split(',').filter(Boolean))].sort();
 if(!codes.length||codes.length>12||codes.some(c=>!/^\d{4,6}$/.test(c)))return json({ok:false,error:'Provide 1–12 numeric stock codes'},400);
 if(u.searchParams.get("view")==="b33")return b33Quotes(u,codes,fetchImpl);
 if(u.searchParams.get('view')==='b33ohl')return sessionQuotes(codes,fetchImpl);
 const withMinutes=u.searchParams.get('minutes')==='1';
 if(withMinutes&&codes.length>6)return json({ok:false,error:'Minute requests support at most 6 codes'},400);
 const cache=globalThis.caches?.default,key=new Request(u.origin+'/__a56_yahoo_quotes_v2/'+(withMinutes?'minute/':'daily/')+codes.join(',')),now=Date.now();
 try{const hit=cache&&await cache.match(key);if(hit){const body=await hit.json(),at=Date.parse(body.fetched_at);if(Number.isFinite(at)&&now>=at&&now-at<12000)return json({...body,cache_hit:true})}}catch{}
 const quotes=[];
 // Bound fan-out to avoid exhausting the Worker's concurrent connection limit.
 for(let i=0;i<codes.length;i+=3)quotes.push(...await Promise.all(codes.slice(i,i+3).map(async c=>{
  const q=await fetchYahooStock(c,fetchImpl,now);
  if(withMinutes&&q.status==='available')q.minutes=await fetchYahooMinutes(q.symbol,fetchImpl,now);
  return q;
 })));
 const body={ok:quotes.some(q=>q.status==='available'),source:'Yahoo Finance',fetched_at:new Date().toISOString(),poll_interval_seconds:15,cache_hit:false,strategy_signal_validated:false,quotes};
 if(body.ok&&cache)try{await cache.put(key,new Response(JSON.stringify(body),{headers:{'content-type':'application/json','cache-control':'public,max-age=12'}}))}catch{}
 return json(body,body.ok?200:503);
}

// Minute history is observational. Gaps/zero volume remain unknown, never fills.
export function parseYahooMinutes(raw,symbol,now=Date.now()){
 const r=raw?.chart?.result?.[0],m=r?.meta,q=r?.indicators?.quote?.[0],a=r?.timestamp;
 const source=m?.regularMarketTime*1000;
 if(m?.symbol!==symbol||m.exchangeTimezoneName!=='Asia/Taipei'||m.dataGranularity!=='1m'||!Array.isArray(a)||!q||!Number.isFinite(source)||source>now+90000)return null;
 const date=day(source),start=Date.parse(date+'T09:00:00+08:00');let last=-1;
 const bars=[];
 for(let i=0;i<a.length;i++){
  const ms=a[i]*1000,k=(ms-start)/60000;
  if(!Number.isInteger(k)||k<0||k>270||ms>source||ms>now)continue;
  if(k<=last)return null;last=k;
  const values=['open','high','low','close'].map(key=>q[key]?.[i]);
  const valid=values.every(positive)&&values[1]>=Math.max(values[0],values[2],values[3])&&values[2]<=Math.min(values[0],values[3]);
  bars.push({minute:k,start:new Date(ms).toISOString(),complete:ms+60000<=Math.min(now,source),
   open:valid?price(values[0]):null,high:valid?price(values[1]):null,low:valid?price(values[2]):null,close:valid?price(values[3]):null,
   volume_shares:valid&&positive(q.volume?.[i])?q.volume[i]:null});
 }
 if(!bars.length)return null;
 return {status:'available',date,source_time:new Date(source).toISOString(),bars,
  missing_price_bars:bars.filter(b=>b.open===null).length,unverified_volume_bars:bars.filter(b=>b.volume_shares===null).length,
  fills_verified:false};
}
export async function fetchYahooMinutes(symbol,fetchImpl=fetch,now=Date.now()){
 for(const host of ['query1.finance.yahoo.com','query2.finance.yahoo.com'])try{
  const r=await fetchImpl('https://'+host+'/v8/finance/chart/'+symbol+'?interval=1m&range=1d',{
   headers:{accept:'application/json','user-agent':'Mozilla/5.0'},signal:AbortSignal.timeout(3500)});
  if(!r.ok)continue;const result=parseYahooMinutes(await r.json(),symbol,now);if(result)return result;
 }catch{}
 return {status:'unavailable',bars:[],fills_verified:false};
}

// B33 display only. Never substitute a bid, ask or trial match for a trade.
export function parseMisTrade(row,now){
 const {c,d,t,z,ex,ch}=row||{};
 if(!['tse','otc'].includes(ex)||ch!==c+'.tw'||!/^\d{8}$/.test(d)||!/^\d\d:\d\d:\d\d$/.test(t)||t<'09:00:00'||t>'13:30:00'||!positive(Number(z))||!positive(Number(row.tv)))return null;
 const date=d.slice(0,4)+'-'+d.slice(4,6)+'-'+d.slice(6);
 const ms=Date.parse(date+'T'+t+'+08:00');
 if(!Number.isFinite(ms)||ms>now+5000||day(ms)!==date)return null;
 return {code:c,price:Number(z),source:'MIS',source_time:new Date(ms).toISOString(),trade_date:date,status:'available',exchange:ex==='otc'?'TPEX':'TWSE'};
}

// The local Yahoo market page and global Finance chart have different timestamps.
export function parseLocalQuote(html,code,now){
 const text=html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]*>|&nbsp;/g,' ').replace(/\s+/g,' ');
 const head=text.match(/資料時間\s*[：:]\s*(\d{4}\/\d\d\/\d\d)\s*(\d\d:\d\d)(:\d\d)?/);
 if(!head||!text.slice(0,head.index).split(/\D+/).includes(code))return null;
 const sale=text.slice(head.index,head.index+400).match(/時間\s+成交價\s+漲跌\s+成交張數\s+(\d\d:\d\d:\d\d)\s+([\d,.]+)\s/);
 if(sale){
  const date=head[1].replaceAll('/','-'),t=sale[1],value=Number(sale[2].replaceAll(',','')),ms=Date.parse(date+'T'+t+'+08:00');
  if(!positive(value)||!Number.isFinite(ms)||ms>now+3000||t<'09:00:00'||t>'13:30:00'||t.slice(0,5)>head[2])return null;
  return {code,price:value,trade_date:date,source:'Yahoo 成交彙整',source_time:new Date(ms).toISOString(),precision:'second',status:'available'};
 }
 const priceMatch=text.slice(head.index,head.index+450).match(/成交\s+([\d,.]+)\s+開盤/);
 const date=head[1].replaceAll('/','-'),t=head[2]+(head[3]||':00');
 const value=Number(priceMatch?.[1].replaceAll(',','')),ms=Date.parse(date+'T'+t+'+08:00');
 if(!positive(value)||!Number.isFinite(ms)||ms>now+3000||t<'09:00:00'||t>'13:30:00')return null;
 const segment=text.slice(head.index,head.index+460);
 const field=k=>Number(segment.match(new RegExp(k+'\\s+([\\d,.]+)'))?.[1].replaceAll(',',''));
 const open=field('開盤'),high=field('最高'),low=field('最低');
 const range=[open,high,low].every(positive)&&low<=Math.min(open,value)&&high>=Math.max(open,value)?{open,high,low}:{};
 return {...range,code,price:value,trade_date:date,source:'Yahoo 台股',source_time:new Date(ms).toISOString(),precision:head[3]?'second':'minute',status:'available'};
}
async function b33Quotes(url,codes,fetchImpl){
 if(codes.length>8)return json({ok:false},400);
 const cache=globalThis.caches?.default,key=new Request(url.origin+'/__b33_live_v3/'+codes.join(',')),now=Date.now();
 try{
  const hit=await cache?.match(key);
  if(hit){const data=await hit.json();if(now-Date.parse(data.fetched_at)<1900)return json(data)}
 }catch{}
 const found=new Map(),health={};
 const offer=q=>{
  if(!q||!codes.includes(q.code)||!positive(q.price))return;
  const prior=found.get(q.code);
  if(!prior||q.source_time>prior.source_time||q.source_time===prior.source_time&&q.source==='MIS')found.set(q.code,q);
 };
 const hm=new Date(now+28800000).toISOString().slice(11,16);
 const live=hm>='09:00'&&hm<='13:30';
 async function mis(){
  const channels=codes.flatMap(c=>{
   const venue=exchanges.get(c);
   return (venue?[venue==='TWO'?'otc':'tse']:['tse','otc']).map(v=>v+'_'+c+'.tw');
  });
  try{
   const r=await fetchImpl('https://mis.twse.com.tw/stock/api/getStockInfo.jsp?ex_ch='+channels.join('|')+'&json=1&delay=0&_='+now,
    {signal:AbortSignal.timeout(2400),headers:{accept:'application/json',referer:'https://mis.twse.com.tw/stock/index.jsp'},cf:{cacheTtl:0}});
   health.mis=r.status;
   if(!r.ok)return;
   const data=await r.json(),rows=data.msgArray||[];
   health.rows=rows.length;
   health.trades=0;
   for(const row of rows){
    const q=parseMisTrade(row,Date.now());
    if(q&&codes.includes(q.code)){
     exchanges.set(q.code,q.exchange==='TPEX'?'TWO':'TW');
     offer(q);health.trades++;
    }
   }
  }catch(e){health.mis=e.name==='TimeoutError'?'timeout':'invalid'}
 }
 async function local(c,summary=true){
  try{
   const r=await fetchImpl('https://tw.stock.yahoo.com/quote/'+c+(summary?'/time-sales':''),{signal:AbortSignal.timeout(2800),cf:{cacheTtl:0}});
   if(!r.ok){health[c]=r.status;if(summary&&r.status===404)return local(c,false);return}
   const q=parseLocalQuote(await r.text(),c,Date.now());
   if(summary&&(!q||Date.now()-Date.parse(q.source_time)>75000)){offer(q);return local(c,false)}
   health[c]=q?'ok':'no_trade';offer(q);
  }catch{health[c]='unavailable'}
 }
 await Promise.all([mis(),...(live?codes.map(c=>local(c)):[])]);
 const need=codes.filter(c=>!found.has(c)||found.get(c).trade_date!==day(now)||live&&now-Date.parse(found.get(c).source_time)>240000);
 if(need.length){
  const deadline=AbortSignal.timeout(2500);
  const fetchBound=(u,opt)=>fetchImpl(u,{...opt,signal:deadline});
  await Promise.all(need.map(async c=>offer(await fetchYahooStock(c,fetchBound,now))));
 }
 const quotes=codes.map(code=>found.get(code)||{code,price:null,status:'unavailable'});
 const body={ok:found.size>0,fetched_at:new Date(now).toISOString(),quotes,health};
 if(body.ok&&cache)try{await cache.put(key,new Response(JSON.stringify(body),{headers:{'cache-control':'public,max-age=1'}}))}catch{}
 return json(body,body.ok?200:503);
}

async function sessionQuotes(codes,fetchImpl){
 if(codes.length>6)return json({ok:false},400);
 const quotes=await Promise.all(codes.map(async code=>{
  try{
   const r=await fetchImpl('https://tw.stock.yahoo.com/quote/'+code,{signal:AbortSignal.timeout(3500),cf:{cacheTtl:0}});
   const q=r.ok&&parseLocalQuote(await r.text(),code,Date.now());
   if(q?.open)return q;
  }catch{}
  return {code,status:'unavailable'};
 }));
 return json({ok:quotes.some(q=>q.open),quotes});
}
