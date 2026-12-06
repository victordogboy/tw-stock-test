// Reconstruct the flat-account opening allocation, not the independent Guard B engine.
// All quantities here are in the original shared replay's native scale.
export function reconcilePriority(prior,shared,checkpoint){
 const p=prior?.checkpoint_plan, q=shared?.checkpoint_plan, date=checkpoint?.candidate_date;
 const fail=reason=>({pass:false,reason,rows:[]});
 if(!p||!q||prior.trade_date!==date||prior.signal_date>=date)return fail('missing_plan');
 const rows=p.candidates?.filter(x=>x.method==='BUY_STOP_BREAKOUT')||[];
 const candidates=checkpoint.candidate_audit||[];
 const orders=(q.shadow_orders||[]).filter(x=>x.date===date&&x.side==='BUY'&&x.sleeve==='core');
 const snap=p.snapshots?.at(-1), last=q.snapshots?.at(-1);
 if(!snap||!last||snap.shadow_core!==0||snap.shadow_side!==0||p.shadow_holdings?.length!==0||
    !Number.isFinite(snap.shadow_nav)||!Number.isFinite(last.shadow_nav)||rows.length!==8||candidates.length!==8||
    rows.some((x,i)=>String(x.code)!==candidates[i].code))return fail('not_flat_or_rank_changed');
 // Recover the shared source order scale from end-of-session weights and quantities.
 // This proof is restricted to the existing no-sale/no-rebalance opening episode.
 const fills=orders.filter(x=>x.filled===true), held=q.shadow_holdings||[];
 if(fills.length!==3||held.length!==3||new Set(orders.map(x=>String(x.code))).size!==orders.length||
    q.shadow_orders.some(x=>x.filled&&x.date>=date&&(x.side==='SELL'||x.date!==date||x.sleeve!=='core')))return fail('unexpected_transactions');
 const scales=fills.map(o=>{const h=held.find(x=>String(x.code)===String(o.code));return h&&h.mark>0&&o.quantity>0?h.shadow_weight*last.shadow_nav/(h.mark*o.quantity):NaN});
 const scale=scales[0];
 if(!(scale>0)||scales.some(s=>!Number.isFinite(s)||Math.abs(s/scale-1)>1e-9))return fail('quantity_scale_mismatch');
 const seed=snap.shadow_nav/scale,target=p.inner_target,cap=p.stockcap,fee=.0014275,min=10000/3000000;
 if(!(seed>0&&target>0&&target<=1&&cap>0&&cap<=.3))return fail('invalid_budget');
 let cash=seed,invest=0;const audit=[];
 for(let i=0;i<rows.length;i++){
  const c=candidates[i],r=rows[i],o=orders.find(x=>String(x.code)===c.code);
  if(Math.abs(r.trigger-c.trigger)>1e-8||!(c.open>0&&c.high>=c.open-1e-6))return fail('price_or_trigger_mismatch');
  const nav=cash+invest, spend=Math.min(cash,Math.max(0,target*nav-invest),nav/8,cap*nav), net=spend/(1+fee);
  const touched=c.high>=c.trigger-1e-6;let reason,qty=0;
  if(!touched){reason='not_touched';if(o?.filled!==false)return fail('unfilled_source_mismatch');}
  else if(net<min){reason='below_minimum_notional';if(o?.filled===true)return fail('minimum_source_mismatch');}
  else {reason='fill';const price=Math.max(c.open,c.trigger);qty=net/price;
   if(o?.filled!==true||Math.abs(o.price-price)>1e-5||Math.abs(o.quantity-qty)>1e-10)return fail('fill_quantity_mismatch');
   cash-=spend;invest+=net;
  }
  audit.push({rank:i+1,code:c.code,reason,qty,available_notional:net,min_notional:min});
 }
 return {pass:true,method:'archived_flat_opening_budget_reconstruction',source_trace_captured:false,scale,seed_native_nav:seed,target,rows:audit};
}
