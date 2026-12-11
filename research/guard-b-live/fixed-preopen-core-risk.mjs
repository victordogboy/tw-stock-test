// Research-only integer implementation of existing core protection branches.
// No original entry/exit, restoration, or topup overlap is authorized here.
const pos=x=>Number.isFinite(x)&&x>0;
const tick=p=>p<10?.01:p<50?.05:p<100?.1:p<500?.5:p<1000?1:5;
const up=p=>Math.round(Math.ceil(p/tick(p)-1e-9)*tick(p)*1e6)/1e6;
export function coreRiskIntent(h,features){
 const s=h.core_state;
 if(h.sleeve!=='core'||!s||!pos(h.avg)||!Number.isSafeInteger(h.shares)||h.shares<=0||!Number.isSafeInteger(h.pending_shares??0)||(h.pending_shares??0)<0||(h.pending_shares??0)>h.shares||!['stage','block','gap_done','tail_done','amplified'].every(k=>typeof s[k]==='boolean')||!Number.isSafeInteger(s.restored)||s.restored<0||!Number.isSafeInteger(s.held_sessions)||s.held_sessions<1||!Array.isArray(s.cycle)||s.cycle.length!==5||!s.cycle.every(Number.isFinite)||s.cycle[0]!==h.shares||!pos(s.cycle[2])||!pos(s.cycle[3])||s.cycle[4]<0||![features?.rs5,features?.rs5_decay,features?.prior_return].every(Number.isFinite)||!pos(features?.reference)||!pos(h.mark))throw Error('core lifecycle evidence');
 return {code:h.code,features:{...features},prior_net_mark:(s.cycle[4]+h.shares*h.mark*.9955725)/s.cycle[3]-1,held_sessions:s.held_sessions+1};
}
export function settleCoreRisk(h,intent,m,route,sellFee=.0044275,groupActive=false,restoreOrder=null){
 if(!['OHLC','OLHC'].includes(route)||!Number.isFinite(sellFee)||sellFee<0||sellFee>=1||!m||![m.open,m.high,m.low,m.close,m.lower,m.upper].every(pos)||m.lower>=m.upper||m.low<m.lower-1e-7||m.high>m.upper+1e-7||m.low>Math.min(m.open,m.close)||m.high<Math.max(m.open,m.close))throw Error('core market evidence');
 const f=intent.features,s={...h.core_state,cycle:[...h.core_state.cycle],held_sessions:intent.held_sessions};
 let pending=h.pending_shares??0,active=h.shares-pending,events=[],t=0,gapDay=false,temporaryLocked=false,avg=h.avg;
 const path=route==='OHLC'?[m.open,m.high,m.low,m.close]:[m.open,m.low,m.high,m.close];
 const at=t=>t===3?path[3]:path[Math.floor(t)]+(t-Math.floor(t))*(path[Math.floor(t)+1]-path[Math.floor(t)]);
 const cross=(lev,above,start)=>{let p=at(start);if(above?p>=lev-1e-7:p<=lev+1e-7)return {time:start,price:p};for(let k=Math.floor(start)+1;k<=3;k++){const e=path[k];if(above?e>=lev-1e-7:e<=lev+1e-7)return {time:Math.abs(e-p)<1e-12?k:start+(k-start)*(lev-p)/(e-p),price:Math.abs(e-p)<1e-12?e:lev};p=e;start=k;}return null;};
 const unlock=()=>{let level=m.lower;for(let i=0;i<3;i++)level=Math.round((level+tick(level+1e-6))*1e6)/1e6;return level;};
 const sell=(n,hit,reason)=>{const gross=n*hit.price,fee=gross*sellFee;const a=s.cycle;a[1]*=Math.max(0,1-n/a[0]);a[0]-=n;a[4]+=gross-fee;events.push({action:'SELL',code:h.code,shares:n,requested_shares:n,price:hit.price,fill_time:hit.time,gross,fee,reason,status:'MODEL_FILLED'});};
 const gap=m.open/f.reference-1;
 const select=()=>{
  const warn=intent.prior_net_mark<=-.07&&f.rs5<=-.03&&!s.stage;
  let raw=avg*(warn?.92:.85)/(1-sellFee),kind=warn?'warning_partial':'hard_stop',fraction=warn?.5:1;
  const promote=(p,k,r)=>{if(p>raw){raw=p;kind=k;fraction=r;}};
  if((s.restored>0||s.amplified)&&pending===0&&s.cycle[0]>0)promote((s.cycle[3]-s.cycle[4]-.14*s.cycle[2])/(s.cycle[0]*(1-sellFee)),'cycle_stop',1);
  if(f.prior_return<=-.05&&!s.tail_done&&!gapDay)promote(Math.min(avg*.90/(1-sellFee),m.lower*1.01),'tail',.6);
  if(!s.gap_done&&!gapDay&&pending===0&&s.restored>0&&f.rs5<=-.03&&intent.prior_net_mark<=-.04)promote(Math.min(f.reference*.99,avg*.94/(1-sellFee)),'restored_guard',.75);
  if(!s.gap_done&&!gapDay&&pending===0&&!s.block&&!s.stage){
   if(intent.prior_net_mark<=-.04&&f.rs5_decay<=-.06&&intent.held_sessions<=7&&gap<=-.015)promote(Math.min(f.reference*.96,avg*.92/(1-sellFee)),'early_gap',.5);
   if(groupActive&&gap<=-.015&&intent.prior_net_mark<0)promote(m.open*.99,'group',.25);
  }
  return {level:up(raw),kind,fraction};
 };
 if(pending&&m.open>m.lower+1e-5){sell(pending,{time:0,price:m.open},'deferred_next_open');pending=0;}
 let current=active?select():null;
 let stop=current?cross(current.level,false,0):null;
 let deferred=pending?cross(unlock(),true,0):null;
 let restore=restoreOrder?.shares?{...restoreOrder}:null;
 if(restoreOrder&&(!['restore','gap_restore','topup'].includes(restoreOrder.restore_mode)||!Number.isSafeInteger(restoreOrder.shares)||restoreOrder.shares<0||restoreOrder.shares>0&&(!pos(restoreOrder.price)||!Number.isFinite(restoreOrder.fill_time)||restoreOrder.fill_time<0||restoreOrder.fill_time>3||Math.abs(at(restoreOrder.fill_time)-restoreOrder.price)>1e-6)))throw Error('restore execution evidence');
 for(let i=0;i<16&&(stop||deferred||restore);i++){
  if(restore&&(!stop||restore.fill_time<stop.time-1e-10)&&(!deferred||restore.fill_time<deferred.time-1e-10)){
   t=restore.fill_time;
   const warn=intent.prior_net_mark<=-.07&&f.rs5<=-.03;
   const mode=restore.restore_mode,n=restore.shares;
   // Conservative fixed-order policy: any earlier protection event cancels
   // this reservation rather than resizing the previously frozen quantity.
   const eligible=events.length===0&&!temporaryLocked&&active>0&&!pending&&
      (mode==='topup'?(!s.block||s.restored>0&&!warn)&&(!s.stage||s.restored>0):n<=s.target_shares-active&&
      (mode==='restore'?!s.restored&&n<=s.reduced:(!s.block||s.restored>0&&!warn)&&n<=s.gap_reduced));
   if(eligible){
    const cost=restore.gross+restore.fee;
    avg=(active*avg+cost)/(active+n);active+=n;
    const a=s.cycle;a[0]+=n;a[1]+=cost;a[2]=Math.max(a[2],a[1]);a[3]+=cost;
    if(mode==='restore'){s.restored=1;s.reduced=0;}
    else if(mode==='gap_restore')s.gap_reduced-=n;
    else {s.target_shares=(s.target_shares??active-n)+n;if(restore.amplified===true)s.amplified=true;}
    events.push({...restore,action:'BUY',reason:mode,status:'MODEL_FILLED'});
    current=select();stop=cross(current.level,false,t);
   }else events.push({...restore,action:'BUY',shares:0,price:null,gross:0,fee:0,status:'NOT_FILLED',reason:'restore_cancelled_by_lifecycle'});
   restore=null;continue;
  }
  if(deferred&&(!stop||deferred.time<=stop.time+1e-10)){
   t=deferred.time;sell(pending,deferred,'deferred_unlock');pending=0;deferred=null;
   // The original unlock branch does not reschedule already queued protection.
   continue;
  }
  t=stop.time;
  const {kind,fraction,level}=current;
  const n=fraction===1?active:Math.floor(active*fraction);
  if(n<=0)throw Error('sub-share core reduction needs explicit rounding policy');
  const temp=['group','early_gap','restored_guard'].includes(kind);
  const locked=stop.price<=m.lower+1e-5;
  if(temp&&locked){temporaryLocked=true;stop=null;continue;}
  active-=n;
  if(temp){s.gap_done=true;gapDay=kind!=='group';s.gap_reduced=(s.gap_reduced??0)+n;s.gap_sale_price=stop.price;s.gap_early=kind==='early_gap'||kind==='group';s.gap_reduced_session=s.held_sessions;}
  else {const wasBlocked=s.block;s.stage=true;s.block=true;s.gap_reduced=0;s.tail_only=kind==='tail'&&!wasBlocked&&fraction<1;if(kind==='tail'){s.tail_done=true;gapDay=true;}if(!locked&&fraction<1){s.reduced=(s.reduced??0)+n;s.reduced_session=s.held_sessions;}}
  if(locked){pending+=n;events.push({action:'SELL',code:h.code,shares:0,requested_shares:n,price:null,trigger_time:t,gross:0,fee:0,reason:kind,status:'NOT_FILLED'});deferred=cross(unlock(),true,t);}
  else sell(n,stop,kind);
  current=active?select():null;stop=current?cross(current.level,false,t):null;
  if(i===15&&(stop||deferred||restore))throw Error('core scheduler event bound exceeded');
 }
 if(stop||deferred||restore)throw Error('core scheduler event bound exceeded');
 if(active+pending!==s.cycle[0])throw Error('core inventory reconciliation');
 return {events,shares:active+pending,pending_shares:pending,avg,core_state:s,temporary_locked:temporaryLocked,execution_ready:false,orders_published:false};
}
