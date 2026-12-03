// Shared, read-only Yahoo session observation and indicative share limits.
const BUY_FEE=.0014275;
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const local=now=>new Date(now+28800000).toISOString();
export function entryLimit({capital,remaining,price,newFraction,stockCap,existing=0,newEntry=true}){
 if(![capital,remaining,price,existing].every(finite)||capital<=0||price<=0||existing<0||remaining<0)return null;
 const ceiling=finite(stockCap)&&stockCap>=0&&stockCap<=1?Math.max(0,capital*stockCap-existing):Infinity;
 const initial=newEntry&&finite(newFraction)&&newFraction>=0&&newFraction<=1?capital*newFraction:Infinity;
 const budget=Math.max(0,Math.min(remaining,ceiling,initial));
 if(!Number.isFinite(budget))return null;
 const shares=Math.floor(budget/(price*(1+BUY_FEE)));
 return {shares,budget,cost:shares*price*(1+BUY_FEE),capKnown:finite(stockCap)};
}
export function summarizeSession(bars,date,code,method,level,now=Date.now()){
 const stamp=local(now),today=stamp.slice(0,10),clock=stamp.slice(11,16)+':00';
 const valid=bars.filter(b=>typeof b.date==='string'&&b.date<=today&&String(b.stock_id)===String(code)&&
  /^(09|10|11|12|13):[0-5]\d:00$/.test(b.minute)&&b.minute<='13:30:00'&&
  (b.date<today||b.minute<clock)&&[b.open,b.high,b.low,b.close,b.volume_shares].every(finite)&&
  b.volume_shares>0&&b.low>0&&b.low<=Math.min(b.open,b.close)&&b.high>=Math.max(b.open,b.close)).sort((a,b)=>(a.date+a.minute).localeCompare(b.date+b.minute));
 const rows=[...new Map(valid.filter(b=>b.date===date).map(b=>[b.minute,b])).values()];
 const newest=rows.at(-1)||valid.filter(b=>b.date<=date).at(-1);
 const quote=newest?{price:newest.close,date:newest.date,minute:newest.minute}:null;
 if(date>today||date===today&&clock<='09:00:00')return {quote,state:'pending'};
 if(!rows.length)return {quote,state:'missing'};
 const up=method==='BUY_STOP_BREAKOUT',down=['BUY_LIMIT','BUY_LIMIT_PULLBACK','SELL_STOP','SELL_STOP_LOSS'].includes(method);
 let hit=null;
 if(finite(level)&&level>0&&(up||down))hit=rows.find(b=>up?b.high+1e-7>=level:b.low-1e-7<=level);
 if(method==='BUY_OPEN'||method==='SELL_OPEN')hit=rows.find(b=>b.minute==='09:00:00');
 if(!up&&!down&&!['BUY_OPEN','SELL_OPEN'].includes(method))return {quote,state:'quote_only'};
 if(!hit)return {quote,state:finite(level)||['BUY_OPEN','SELL_OPEN'].includes(method)?'not_seen':'quote_only',last:rows.at(-1).minute};
 const prefix=rows.slice(0,rows.indexOf(hit)+1),minutes=x=>+x.slice(0,2)*60+ +x.slice(3,5);
 const gaps=prefix.some((b,i)=>i===0?b.minute!=='09:00:00':minutes(b.minute)-minutes(prefix[i-1].minute)!==1);
 return {quote,state:'hit',minute:hit.minute,observedPrice:up?Math.max(hit.open,level):down?Math.min(hit.open,level):hit.open,
  incomplete:gaps,gap:(up&&hit.open>level+1e-7)||(down&&hit.open<level-1e-7)};
}
// Never expose HTML error pages as JSON parser errors or as executable prices.
export async function readQuoteJson(r){
 const raw=await r.text();let d;
 try{d=JSON.parse(raw)}catch{throw Error('行情服務回傳非 JSON（HTTP '+r.status+'）')}
 if(!r.ok)throw Error('行情服務暫不可用（HTTP '+r.status+'）');
 return d;
}
let marketPromise;
const markets=()=>marketPromise??=fetch('/c30/pool.json',{signal:AbortSignal.timeout(10000)}).then(async r=>{
 const p=await readQuoteJson(r);if(!Array.isArray(p?.stocks))throw Error('市場別清單格式不符');
 return new Map(p.stocks.map(x=>[String(x.code),x.market]));
}).catch(e=>{marketPromise=null;throw e});
const cache=new Map(),inflight=new Map();
export async function yahooBars(code,{force=false,date=null}={}){
 code=String(code);if(!/^\d{4}$/.test(code))throw Error('股票代號不符');
 const key=code+'|'+(date||''),old=cache.get(key);
 if(!force&&old&&Date.now()-old.at<60000)return {bars:old.bars,stale:false};
 if(inflight.has(key))return inflight.get(key);
 const task=(async()=>{try{
  const market=(await markets()).get(code);if(!['TWSE','TPEx'].includes(market))throw Error('市場別待核對');
  let last;
  for(let attempt=0;attempt<2;attempt++){
   try{
    const r=await fetch('/api/c30/minute?provider=yahoo&code='+encodeURIComponent(code)+'&market='+market+(date?'&date='+encodeURIComponent(date):''),{cache:'no-store',signal:AbortSignal.timeout(30000)});
    const d=await readQuoteJson(r);
    if(!d?.ok||String(d.code)!==code||d.interval!=='1m'||!Array.isArray(d.bars)||!d.bars.length)throw Error('Yahoo 無有效分 K');
    const bars=date?d.bars.filter(b=>b.date===date&&String(b.stock_id)===code):d.bars;
    if(!bars.length)throw Error('Yahoo 無指定交易日分 K');
    cache.set(key,{at:Date.now(),bars});return {bars,stale:false};
   }catch(e){last=e;if(attempt===0)await new Promise(resolve=>setTimeout(resolve,350))}
  }
  throw last;
 }catch(e){if(old)return {bars:old.bars,stale:true};throw e;}})();
 inflight.set(key,task);
 try{return await task}finally{inflight.delete(key)}
}
let officialPromise,officialAt=0;
// Official EOD is a quote fallback ONLY. Never manufacture a minute bar or a touch.
export async function officialClose(code,date,now=Date.now()){
 const stamp=local(now);
 if(date!==stamp.slice(0,10)||stamp.slice(11,16)<'13:30')return null;
 if(!officialPromise||now-officialAt>60000){
  officialAt=now;
  officialPromise=fetch('/api/c30/latest',{cache:'no-store',signal:AbortSignal.timeout(65000)}).then(readQuoteJson)
   .catch(e=>{officialPromise=null;throw e});
 }
 try{
  const d=await officialPromise;
  for(const [key,market] of [['twse','TWSE'],['tpex','TPEx']]){
   const m=d?.markets?.[key];if(m?.date!==date||!Array.isArray(m.rows))continue;
   const r=m.rows.find(x=>String(x.code)===String(code)&&x.date===date&&x.market===market&&finite(x.close)&&x.close>0);
   if(r)return {price:r.close,date,source:market==='TWSE'?'證交所':'櫃買中心'};
  }
 }catch{}
 return null;
}
export function observationLabel(result,method){
 if(!result)return '行情待查';
 if(result.state==='pending')return '交易日尚未開盤';
 if(result.state==='missing')return '當日分 K 不足，成交未知';
 if(result.state==='hit')return '已觸價 '+result.minute.slice(0,5)+(result.incomplete?'（最早可見）':'')+(result.gap?'・跳空':'')+'｜成交待核';
 if(result.state==='not_seen')return '截至 '+result.last.slice(0,5)+' 未見觸價';
 return method==='HOLD'?'續抱／依策略出場':'依原引擎核對成交';
}
