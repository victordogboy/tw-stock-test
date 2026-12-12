// Read-only live liquidity bridge. Never interpret provider bars as fills.
import {originalIntradayTicket} from './original-intraday-sizing.mjs';
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const minute=x=>typeof x==='string'&&/^(09|10|11|12|13):[0-5]\d:00$/.test(x)?Number(x.slice(0,2))*60+Number(x.slice(3,5)):-1;
const stamp=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')+':00';
export function observeOriginalMinute({tradeDate,code,conditions,bars,now=Date.now(),stale=false,stateProof=null,sourceSha=null}){
 const base={scope:'original_minute_liquidity_observation',trade_date:tradeDate,code,execution_ready:false,orders_published:false,broker_fill_verified:false,outer_quantity_verified:false,rows:[]};
 const fail=status=>({...base,status});
 if(!/^\d{4}-\d{2}-\d{2}$/.test(tradeDate)||!/^\d{4,6}$/.test(code)||!finite(now)||!Array.isArray(conditions)||!Array.isArray(bars))return fail('invalid_input');
 const clock=new Date(now+28800000).toISOString(),today=clock.slice(0,10),wall=Number(clock.slice(11,13))*60+Number(clock.slice(14,16));
 if(today!==tradeDate)return fail(today<tradeDate?'not_open':'expired');
 if(wall<=540)return fail('not_open');
 if(stale)return fail('stale_provider');
 const end=Math.min(wall-1,810),start=Math.max(540,end-2),byMinute=new Map();
 for(const b of bars){
  const k=minute(b.minute);
  if(b.date!==tradeDate||String(b.stock_id)!==code||k<start||k>end)continue;
  if(byMinute.has(k))return fail('duplicate_bar');
  if(![b.open,b.high,b.low,b.close,b.volume_shares].every(finite)||b.volume_shares<0||b.low<=0||b.low>Math.min(b.open,b.close)||b.high<Math.max(b.open,b.close))return fail('invalid_bar');
  byMinute.set(k,b);
 }
 const volumes=[];
 for(let k=start;k<=end;k++){if(!byMinute.has(k))return fail('missing_completed_bar');volumes.push(byMinute.get(k).volume_shares);}
 const sorted=volumes.slice().sort((a,b)=>a-b),n=sorted.length,median=n%2?sorted[(n-1)/2]:(sorted[n/2-1]+sorted[n/2])/2;
 const proofOK=stateProof?.scope==='verified_original_intraday_state'&&typeof sourceSha==='string'&&sourceSha.length===64&&stateProof.source_sha256===sourceSha&&stateProof.trade_date===tradeDate&&stateProof.as_of_minute===stamp(end)&&stateProof.original_state_verified===true&&stateProof.orders_published===false;
 const rows=conditions.filter(x=>['A55_B','A55_C','A61_B','A61_C'].includes(x.route)&&finite(x.price_cap)&&x.price_cap>0).map(x=>{
  const fraction=x.route.endsWith('_B')?.025:.05;
  const result={route:x.route,volume_fraction:fraction,source_liquidity_share_cap:Math.floor(fraction*median),ticket:null};
  if(proofOK)try{result.ticket=originalIntradayTicket({state:stateProof.state,condition:x,completedMinuteVolumesLots:volumes.map(v=>v/1000)});}catch{}
  return result;
 });
 return {...base,status:'completed_bars_observed',as_of_minute:stamp(end),window_start:stamp(start),median_volume_shares:median,rows,actual_state_verified:proofOK&&rows.length>0&&rows.every(r=>r.ticket!==null),condition_or_fill_verified:false};
}
