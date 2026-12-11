// Research variant of original FC09 topup: freeze room and quantity from
// prior close. Original opening NAV, order of fills and dynamic cash are
// deliberately not used. Inputs must come from a separately verified signal.
export function authorizeCoreTopups({account,signal,limits,buyFee=.0014275}){
 const pos=x=>Number.isFinite(x)&&x>0;
 if(!account||!Array.isArray(account.holdings)||!pos(account.nav)||!Number.isFinite(account.cash)||account.cash<0||signal?.signal_date!==account.as_of||typeof signal.rebalance!=='boolean'||typeof signal.enabled!=='boolean'||!Number.isFinite(signal.target_fraction)||signal.target_fraction<0||signal.target_fraction>1||!pos(signal.stock_cap)||signal.stock_cap>1||!Array.isArray(signal.ordered_codes)||new Set(signal.ordered_codes).size!==signal.ordered_codes.length||!Number.isFinite(buyFee)||buyFee<0)throw Error('topup prior-day context');
 if(!signal.rebalance||!signal.enabled)return [];
 const held=account.holdings.filter(h=>h.sleeve==='core');
 if(held.some(h=>!pos(h.mark)||!Number.isSafeInteger(h.shares)||h.shares<=0))throw Error('core holding evidence');
 let room=Math.max(0,account.nav*signal.target_fraction-held.reduce((n,h)=>n+h.shares*h.mark,0));
 let cash=account.cash;
 const result=[];
 for(const code of signal.ordered_codes){
  const h=held.find(h=>h.code===code),limit=limits[code];
  if(!h||!pos(limit)||!h.core_state)throw Error('topup candidate evidence');
  const s=h.core_state;
  if(h.pending_shares||s.block&&!(s.restored>0)||s.stage&&!s.restored)continue;
  // Prevent a topup from exceeding the same-name limit at its frozen cap price.
  const cap=Math.max(0,account.nav*signal.stock_cap-h.shares*Math.max(h.mark,limit));
  const budget=Math.min(room,cash,cap),unit=limit*(1+buyFee),shares=Math.floor(budget/unit);
  if(shares<=0)continue;
  result.push({code,kind:'TOPUP',method:'BUY_OPEN_CAPPED',limit_price:limit,max_budget:budget,max_shares:shares,restore_mode:'topup'});
  // Freeze reservation, not estimated spend; no release to other candidates.
  room-=budget;cash-=budget;
 }
 return result;
}
