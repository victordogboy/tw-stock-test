// Integer paper ledger: consumes an audited conditional event stream, never generates signals.
export function replayLedger({anchor,seed,sessions,days,mode}){
 if(!Number.isFinite(seed)||seed<=0||!Array.isArray(sessions)||sessions.length!==days.length||new Set(sessions).size!==sessions.length||sessions.some((d,i)=>d<=(i?sessions[i-1]:anchor)))throw Error('calendar');
 let cash=seed,peak=seed,prev=seed;const pos=new Map(),seen=new Set(),daily=[],orders=[];
 for(let i=0;i<days.length;i++){
  const d=days[i];if(d.date!==sessions[i]||!Array.isArray(d.events)||!d.marks)throw Error('missing session');
  for(const o of d.events){
   const id=d.date+':'+o.id;if(!o.id||seen.has(id))throw Error('duplicate event');seen.add(id);
   if(!/^\d{4}$/.test(o.code)||!['BUY','SELL','NOT_FILLED'].includes(o.action)||!['core','recovery','side'].includes(o.sleeve))throw Error('event');
   if(o.action==='NOT_FILLED'){orders.push({...o,date:d.date,shares:0,fee:0,cash_after:cash});continue}
   const shares=Math.floor(o.quantity),price=o.price;
   if(!Number.isSafeInteger(shares)||shares<=0||!Number.isFinite(price)||price<=0||!(o.lower>0&&o.upper>o.lower&&price>=o.lower-1e-8&&price<=o.upper+1e-8))throw Error('invalid fill');
   if(o.action==='BUY'&&(price>=o.upper-1e-8||(mode==='max500_sensitivity'&&price>500)))throw Error('blocked buy');
   if(o.action==='SELL'&&price<=o.lower+1e-8)throw Error('blocked sell');
   const old=pos.get(o.code),gross=shares*price,fee=gross*(o.action==='BUY'?.0014275:.0044275);
   if(o.action==='BUY'){
    if(old&&old.sleeve!==o.sleeve)throw Error('mixed sleeve');
    cash-=gross+fee;if(cash<0)throw Error('negative cash');
    pos.set(o.code,{shares:(old?.shares||0)+shares,sleeve:o.sleeve});
    if(pos.size>8)throw Error('position count');
   }else{
    if(!old||old.sleeve!==o.sleeve||old.shares<shares)throw Error('oversell');
    cash+=gross-fee;if(old.shares===shares)pos.delete(o.code);else old.shares-=shares;
   }
   orders.push({...o,date:d.date,shares,gross,fee,cash_after:cash});
  }
  if(Object.keys(d.marks).length!==pos.size)throw Error('inventory/mark mismatch');
  let value=0;const holdings=[];
  for(const [code,p] of pos){const mark=d.marks[code];if(!Number.isFinite(mark)||mark<=0)throw Error('missing mark');const market_value=p.shares*mark;value+=market_value;holdings.push({code,...p,mark,market_value})}
  const nav=cash+value;peak=Math.max(peak,nav);for(const h of holdings){h.weight=h.market_value/nav;if(h.weight>.30+1e-12)throw Error('closing weight')}
  daily.push({date:d.date,cash,stock_value:value,nav,daily_return:nav/prev-1,drawdown:nav/peak-1,holdings});prev=nav;
 }
 return {anchor,mode,seed,as_of:sessions.at(-1)||anchor,execution_ready:false,daily,orders};
}
