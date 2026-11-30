import {TAIFEX_2026_CLOSED} from './calendar-2026.mjs';

const shift=(date,n)=>new Date(Date.parse(date+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const weekday=date=>new Date(date+'T00:00:00Z').getUTCDay();
const regular=date=>weekday(date)>0&&weekday(date)<6&&!TAIFEX_2026_CLOSED.has(date);
export function settlementDate(date){
 const [year,month]=date.split('-').map(Number);
 const first=new Date(Date.UTC(year,month-1,1)).getUTCDay();
 let d=date.slice(0,7)+'-'+String(1+(3-first+7)%7+14).padStart(2,'0');
 while(!regular(d))d=shift(d,1);
 return d;
}
// Frozen R26 rolls the entire expiry *trade date* to the next month, i.e.
// the preceding physical night opens the new contract. The expiring contract
// has only 285 daytime bars; it is NOT the model's settlement-day input.
export function referenceTxMonth(tradeDate){
 let [y,m]=tradeDate.split('-').map(Number);
 if(tradeDate>=settlementDate(tradeDate)){if(++m===13){m=1;y++}}
 return String(y)+String(m).padStart(2,'0');
}
export function activeTxMonth(now=Date.now(),calendar=[]){
 const t=new Date(Number(now)+8*3600000).toISOString();
 let date=t.slice(0,10);
 if(Number(t.slice(11,13))>=15)date=shift(date,1);
 const tradeDate=calendar.find(d=>d>=date);
 if(tradeDate)return referenceTxMonth(tradeDate);
 while(!regular(date))date=shift(date,1);
 return referenceTxMonth(date);
}
// Official CRC-checked trade-date ZIP can contain fewer than 300 DAY candles
// when there were no trades in some minutes (verified TX202612 Nov24: 173
// candles, genuine 08:45 and 13:44 ticks; Yahoo 147 overlapping candles match).
// Never synthesize missing candles. A completed official ZIP must include the
// exact first and last traded minutes for BOTH sessions to avoid accepting an
// incompletely published intraday ZIP. Frozen strategy bars are untouched.
export function officialCoverage(date,contract,rows,calendar=[]){
 if(contract!==referenceTxMonth(date))throw Error('R26_WRONG_ROLL_CONTRACT '+date+' '+contract);
 const prior=calendar[calendar.indexOf(date)-1];
 const unique=new Set(),night=[],day=[];
 for(const r of rows){
  const t=r.timestamp_tpe,key=r.session_key;
  if(r.trade_date!==date||r.contract_date!==contract||r.source!=='TAIFEX official ticks'||r.contract_verified!==true||
   !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:00$/.test(t)||unique.has(t))throw Error('R26_OFFICIAL_ROW_INVALID '+date);
  unique.add(t);
  if(r.session==='day'&&key==='day:'+date&&t>=date+' 08:45:00'&&t<date+' 13:45:00')day.push(r);
  else if(r.session==='night'&&key.startsWith('night:')){
   const p=key.slice(6);
   if((prior&&p!==prior)||p>=date||t<p+' 15:00:00'||t>=shift(p,1)+' 05:00:00')throw Error('R26_OFFICIAL_NIGHT_WRONG_DATE '+date);
   night.push(r);
  }else throw Error('R26_OFFICIAL_SESSION_INVALID '+date);
 }
 // A valid ZIP is exchange-authored and CRC-checked by parseOfficialZip.
 // Boundaries, not candle COUNT, prove the exchange's close was recorded.
 // In particular, 2026-11-24 TX202612 has only 173 real daytime minutes.
 const dayTimes=day.map(r=>r.timestamp_tpe).sort();
 const nightTimes=night.map(r=>r.timestamp_tpe).sort();
 const nightOpen=prior||night[0]?.session_key?.slice(6);
 const fullDay=dayTimes[0]===date+' 08:45:00'&&dayTimes.at(-1)===date+' 13:44:00';
 const fullNight=nightOpen&&nightTimes[0]===nightOpen+' 15:00:00'&&
  nightTimes.at(-1)===shift(nightOpen,1)+' 04:59:00';
 if(!fullDay||!fullNight||day.length>300||night.length>840||
    new Set(night.map(r=>r.session_key)).size!==1)
  throw Error('Invalid official session coverage night='+night.length+' day='+day.length+
   ' TX'+contract+' lastDay='+dayTimes.at(-1)+' lastNight='+nightTimes.at(-1));
 return {night:night.length,day:day.length};
}
