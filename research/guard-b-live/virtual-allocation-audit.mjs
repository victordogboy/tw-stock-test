// Separate virtual model audit; never promotes a target into an executable integer ledger.
export function auditVirtualAllocation(p,c,checkpoint){
 const fail=(date,msg)=>{throw Error('virtual allocation '+date+': '+msg)},finite=x=>typeof x==='number'&&Number.isFinite(x),near=(x,y,t=1e-5)=>finite(x)&&finite(y)&&Math.abs(x-y)<=t;
 const signal=c.full_market_last_verified,trade=c.next_exchange_trade_date,sha=c.sha256_gzip;
 if(p.model!=='Guard10-B'||p.scope!=='frozen_order_conditional_replay'||p.original_checkpoint_parity!==true||p.limits_verified_against_vendor!==true||p.signal_date!==signal||p.trade_date!==trade||p.source_sha256!==sha||p.execution_ready!==false||p.orders_published!==false||c.private_storage_verified!==true||c.private_storage_as_of!==signal||p.anchor!==checkpoint.anchor||!finite(checkpoint.seed)||checkpoint.seed<=0)fail(signal,'unverified source');
 const expected=c.days.filter(x=>x.date>p.anchor&&x.date<=signal&&['cached','available'].includes(x.state)).map(x=>x.date);
 const paths=['OHLC','OLHC'].map(route=>{
  const src=p.paths.find(x=>x.route===route),rows=src?.rows;
  if(!Array.isArray(rows)||JSON.stringify(rows.map(r=>r.date))!==JSON.stringify(expected)||rows.at(-1)?.date!==signal)fail(signal,'calendar');
  const tx=[...src.core_transactions.map(x=>({...x,sleeve:'core',qty:x.equivalent_shares})),...src.recovery_transactions.map(x=>({...x,sleeve:'recovery',qty:x.quantity}))];
  if(tx.some(x=>!expected.includes(x.date)||!['BUY','SELL'].includes(x.action)||!finite(x.qty)||x.qty<=0||!finite(x.price)||x.price<=0))fail(signal,'event schema');
  const limits=new Map(p.fill_limit_evidence.map(x=>[x.date+':'+x.code,x]));
  let inventory=new Map(),cash=checkpoint.seed;const daily=[];
  for(const row of rows){
   const d=row.date;
   if(!finite(row.nav_twd)||row.nav_twd<=0||!finite(row.estimated_cash)||row.estimated_cash<0||!Array.isArray(row.holdings)||row.holdings.length>8||new Set(row.holdings.map(h=>h.code)).size!==row.holdings.length||row.holdings.some(h=>!['core','recovery'].includes(h.sleeve)||!finite(h.quantity)||h.quantity<=0||!finite(h.mark)||h.mark<=0||!near(h.weight,h.quantity*h.mark/row.nav_twd,1e-7)||h.weight>.3+1e-8))fail(d,'invalid inventory or unsupported reversal');
   const events=tx.filter(e=>e.date===d);
   for(const e of events){
    const l=limits.get(d+':'+e.code);
    if(!l||!finite(l.lower)||!finite(l.upper)||l.lower<=0||l.upper<=l.lower||e.price<l.lower-1e-8||e.price>l.upper+1e-8||e.action==='BUY'&&e.price>=l.upper-1e-8||e.action==='SELL'&&e.price<=l.lower+1e-8)fail(d,'fill limits');
    const old=inventory.get(e.code),qty=(old?.qty??0)+(e.action==='BUY'?e.qty:-e.qty);
    if(old&&old.sleeve!==e.sleeve||qty< -1e-6)fail(d,'source event inventory');
    if(qty<=1e-6)inventory.delete(e.code);else inventory.set(e.code,{qty,sleeve:e.sleeve});
    cash+=e.qty*e.price*(e.action==='BUY'?-1.0014275:.9955725);
   }
   const a=row.outer_allocation,changes=[];
   const beforeCash=cash;
   if(inventory.size!==row.holdings.length||row.holdings.some(h=>inventory.get(h.code)?.sleeve!==h.sleeve))fail(d,'name or sleeve change requires separate evidence');
   for(const h of row.holdings){
    const old=inventory.get(h.code);
    if(!near(old.qty,h.quantity)){
     if(h.sleeve!=='core')fail(d,'non-core share adjustment');
     changes.push({code:h.code,sleeve:h.sleeve,before_equivalent_shares:old.qty,after_equivalent_shares:h.quantity,delta_equivalent_shares:h.quantity-old.qty,close_reference:h.mark,virtual_value_delta:(h.quantity-old.qty)*h.mark,stock_fill:false});
    }
   }
   const gross=changes.reduce((v,x)=>v+x.virtual_value_delta,0),impliedFee=beforeCash-row.estimated_cash-gross;
   let evidence='no_allocation_gap';
   if(a){
    if(a.kind!=='virtual_outer_risk_transfer'||a.source!=='frozen_run_recent_outer_close'||a.timing!=='after_close_valuation'||a.stock_fill!==false||a.orders_published!==false||![a.transfer_twd,a.fee_twd,a.risk_before_twd,a.risk_after_twd,a.inner_nav,a.pre_transfer_equivalent_factor,a.post_transfer_equivalent_factor].every(finite)||a.fee_twd<0||a.risk_before_twd< -1e-7||a.risk_after_twd<0||a.inner_nav<=0||a.gate!==row.gate||!near(a.risk_before_twd+a.transfer_twd,a.risk_after_twd,.001)||!near(a.pre_transfer_equivalent_factor,a.risk_before_twd/a.inner_nav*a.gate,1e-5)||!near(a.post_transfer_equivalent_factor,a.risk_after_twd/a.inner_nav*a.gate,1e-5)||!near(a.risk_after_twd+row.outer_cash+row.holdings.filter(h=>h.sleeve==='recovery').reduce((v,h)=>v+h.quantity*h.mark,0),row.nav_twd,.03))fail(d,'exported allocation contract');
    if(a.pre_transfer_equivalent_factor>0&&row.holdings.filter(h=>h.sleeve==='core').some(h=>!near(inventory.get(h.code).qty*a.post_transfer_equivalent_factor/a.pre_transfer_equivalent_factor,h.quantity,1e-5)))fail(d,'allocation ratio does not explain stock quantities');
    if(changes.length&&a.pre_transfer_equivalent_factor<=0)fail(d,'allocation from zero exposure requires separate proof');
    if(!near(impliedFee,a.fee_twd,.03))fail(d,'allocation fee mismatch');
    evidence='exported_outer_transfer';
   }else if(changes.length){
    const allCore=row.holdings.filter(h=>h.sleeve==='core');
    const ratio=changes[0].after_equivalent_shares/changes[0].before_equivalent_shares;
    if(!finite(ratio)||ratio<=0||allCore.some(h=>!near(inventory.get(h.code).qty*ratio,h.quantity,1e-5))||!finite(impliedFee)||impliedFee<-.03)fail(d,'unexplained virtual share adjustment');
    evidence='legacy_common_ratio_inferred_not_export_verified';
   }else if(!near(beforeCash,row.estimated_cash,.03)){
    fail(d,'cash adjustment without exported evidence');
   }
   const stock=row.holdings.reduce((v,h)=>v+h.quantity*h.mark,0);
   if(!near(stock+row.estimated_cash,row.nav_twd,.03))fail(d,'source NAV');
   inventory=new Map(row.holdings.map(h=>[h.code,{qty:h.quantity,sleeve:h.sleeve}]));
   cash=row.estimated_cash;
   daily.push({date:d,virtual_cash:cash,virtual_stock_value:stock,virtual_nav:row.nav_twd,source_events:events.map(e=>({code:e.code,sleeve:e.sleeve,action:e.action,price:e.price,equivalent_shares:e.qty,stock_fill_verified:false})),allocation:{evidence,changes,virtual_stock_value_delta:gross,implied_cash_residual:impliedFee,exported_transfer_twd:a?.transfer_twd??null,exported_fee_twd:a?.fee_twd??null,stock_fill:false},holdings:row.holdings.map(h=>({code:h.code,sleeve:h.sleeve,equivalent_shares:h.quantity,close_reference:h.mark,weight:h.weight}))});
  }
  return {route,days:daily,allocation_days:daily.filter(d=>d.allocation.changes.length).length,as_of:signal};
 });
 return {schema:1,model:'Guard10-B',scope:'virtual_source_allocation_audit',status:'virtual_model_audit_ready',signal_date:signal,trade_date:trade,source_sha256:sha,paths,execution_ready:false,orders_published:false,physical_account_verified:false,production_policy_changed:false,limitations:['Fractional model exposure is not actual integer stock holdings.','Legacy inferred allocation residual is not verified execution cost.','No physical orders or fill timing are generated.']};
}
