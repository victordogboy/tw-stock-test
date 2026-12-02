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
let marketPromise;
const markets=()=>marketPromise??=fetch('/c30/pool.json',{signal:AbortSignal.timeout(10000)}).then(async r=>{
 if(!r.ok)throw Error('市場別清單讀取失敗');const p=await r.json();return new Map(p.stocks.map(x=>[String(x.code),x.market]));
}).catch(e=>{marketPromise=null;throw e});
const cache=new Map(),inflight=new Map();
export async function yahooBars(code,{force=false}={}){
 code=String(code);if(!/^\d{4}$/.test(code))throw Error('股票代號不符');
 const old=cache.get(code);
 if(!force&&old&&Date.now()-old.at<60000)return {bars:old.bars,stale:false};
 if(inflight.has(code))return inflight.get(code);
 const task=(async()=>{try{
  const market=(await markets()).get(code);if(!['TWSE','TPEx'].includes(market))throw Error('市場別待核對');
  const r=await fetch('/api/c30/minute?provider=yahoo&code='+encodeURIComponent(code)+'&market='+market,{cache:'no-store',signal:AbortSignal.timeout(35000)});
  const d=await r.json();if(!r.ok||!d.ok||String(d.code)!==code||d.interval!=='1m'||!Array.isArray(d.bars))throw Error('Yahoo 分 K 讀取失敗');
  cache.set(code,{at:Date.now(),bars:d.bars});return {bars:d.bars,stale:false};
 }catch(e){if(old)return {bars:old.bars,stale:true};throw e;}finally{inflight.delete(code)}})();
 inflight.set(code,task);return task;
}
export function observationLabel(result,method){
 if(!result)return '行情待查';
 if(result.state==='pending')return '交易日尚未開盤';
 if(result.state==='missing')return '當日分 K 不足，成交未知';
 if(result.state==='hit')return '已觸價 '+result.minute.slice(0,5)+(result.incomplete?'（最早可見）':'')+(result.gap?'・跳空':'')+'｜成交待核';
 if(result.state==='not_seen')return '截至 '+result.last.slice(0,5)+' 未見觸價';
 return method==='HOLD'?'續抱／依策略出場':'依原引擎核對成交';
}
