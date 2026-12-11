// Research only. Not wired into Guard B live orders. Candidate limit prices and topup budgets must be independently authorized from signal-day data.
export function freezeReservations({cash,nav,holdings,candidates,maxPositions=8,stockCap=.30,buyFee=.0014275}){
 const positive=x=>Number.isFinite(x)&&x>0;
 if(!Number.isFinite(cash)||cash<0||!positive(nav)||!Number.isSafeInteger(maxPositions)||maxPositions<1||!positive(stockCap)||stockCap>1||!Number.isFinite(buyFee)||buyFee<0||!Array.isArray(holdings)||!Array.isArray(candidates))throw Error("invalid account");
 const held=new Map();
 for(const h of holdings){if(!/^\d{4,6}$/.test(h.code)||held.has(h.code)||!Number.isSafeInteger(h.shares)||h.shares<=0||!positive(h.mark))throw Error("invalid holding");held.set(h.code,h);}
 if(held.size>maxPositions||Math.abs(cash+holdings.reduce((s,h)=>s+h.shares*h.mark,0)-nav)>.02)throw Error("opening reconciliation");
 const seen=new Set(),orders=[],skipped=[];
 let unreserved=cash,slots=maxPositions-held.size;
 for(const c of candidates){
  if(!/^\d{4,6}$/.test(c.code)||seen.has(c.code)||!["NEW_ENTRY","TOPUP","RESTORATION"].includes(c.kind)||!positive(c.limit_price)||!positive(c.max_budget))throw Error("invalid candidate");
  seen.add(c.code);
  const h=held.get(c.code);
  if((c.kind==="NEW_ENTRY"&&h)||(c.kind!=="NEW_ENTRY"&&!h))throw Error("candidate inventory mismatch");
  if(!h&&slots===0){skipped.push({code:c.code,reason:"no_preopen_slot"});continue;}
  // Use the full chosen limit for new shares and a conservative mark for
  // existing same-name shares. No sell proceeds or later fills enter sizing.
  const existing=h?h.shares*Math.max(h.mark,c.limit_price):0;
  const cap=Math.max(0,stockCap*nav-existing);
  const allocated=Math.min(unreserved,c.max_budget,cap);
  const unit=c.limit_price*(1+buyFee);
  const shares=Math.floor(allocated/unit);
  if(!Number.isSafeInteger(shares)||shares<0)throw Error("invalid shares");
  if(!shares){skipped.push({code:c.code,reason:"insufficient_preopen_budget_or_cap"});continue;}
  // Reserve the whole assigned budget, not just the estimated fill cost.
  unreserved-=allocated;
  if(!h)slots--;
  orders.push({code:c.code,kind:c.kind,limit_price:c.limit_price,fixed_shares:shares,reserved_budget:allocated,worst_case_cost:shares*unit});
 }
 return {scope:"research_fixed_preopen_reservations",execution_ready:false,orders_published:false,orders,skipped,unreserved_cash:unreserved,reserved_cash:cash-unreserved,unused_new_slots:slots};
}
