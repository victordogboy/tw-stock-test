// C31 alone decides whether an account may advance. Use the shared exchange
// calendar; do not infer a new session from a weekday or another strategy.
import fs from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {currentPlan,readyPlan} from '../../public/r1494a/c31/plan-state.mjs';

const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const dir='public/r1494a/c31';
const coverageFile='public/r1494a/c26/data/forward-status.json';

function withoutCostDetails(plan){
 const {checkpoint_plan,...rest}=plan;
 if(!checkpoint_plan)return rest;
 const {shadow_orders,holding_cost_schema,shadow_holdings,...other}=checkpoint_plan;
 const holdings=shadow_holdings.map(({code,sleeve,mark,shadow_weight})=>({code,sleeve,mark,shadow_weight}));
 return {...rest,checkpoint_plan:{...other,shadow_holdings:holdings}};
}

export function archive(plan,base=dir){
 if(!readyPlan(plan))return false;
 const folder=join(base,'plans');
 fs.mkdirSync(folder,{recursive:true});
 const file=join(folder,plan.trade_date+'.json');
 if(fs.existsSync(file)){
  const old=read(file);
  // Existing daily decisions are immutable. Only a legacy cost upgrade is allowed.
  if(plan.checkpoint_plan?.holding_cost_schema!==1 || old.checkpoint_plan?.holding_cost_schema===1 ||
     !isDeepStrictEqual(withoutCostDetails(old),withoutCostDetails(plan)))return false;
 }
 fs.writeFileSync(file,JSON.stringify(plan));
 return true;
}

export function publish(plan,coverage,base=dir){
 const file=join(base,'forward.json');
 const previous=read(file);
 if(!currentPlan(plan,coverage)||plan.signal_date<previous.signal_date)return false;
 if(!archive(plan,base)&&!audit(plan,coverage,base))return false;
 fs.writeFileSync(file,JSON.stringify(plan));
 return true;
}

export function sessionDue(tradeDate,now=Date.now()){
 const taipei=new Date(now+8*3600000).toISOString();
 return tradeDate<taipei.slice(0,10)||(tradeDate===taipei.slice(0,10)&&taipei.slice(11,16)>='20:00');
}

export function audit(plan,coverage,base=dir){
 if(!currentPlan(plan,coverage))return false;
 const file=join(base,'plans',plan.trade_date+'.json');
 if(!fs.existsSync(file))return false;
 const saved=read(file);
 return currentPlan(saved,coverage)&&saved.status===plan.status&&
  isDeepStrictEqual(saved.checkpoint_plan?.candidates,plan.checkpoint_plan?.candidates)&&
  isDeepStrictEqual(saved.orders,plan.orders);
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const coverage=read(coverageFile);
 const action=process.argv[2];
 if(action==='publish'){
  const incoming=read('.c26-private/c31-forward.json');
  if(!publish(incoming,coverage))console.warn('::warning::C31 replay incomplete or stale. Retained last usable plan.');
  const folder='.c26-private/c31-plans';
  if(fs.existsSync(folder))for(const name of fs.readdirSync(folder))archive(read(join(folder,name)));
 }else if(action==='check'){
  const plan=read(join(dir,'forward.json'));
  const ok=audit(plan,coverage)&&(!process.argv.includes('--due')||
   (!sessionDue(plan.trade_date)&&coverage.private_storage_verified===true&&
    coverage.private_storage_as_of===plan.signal_date));
  console.log('C31',JSON.stringify({ok,signal:plan.signal_date,session:plan.trade_date,source:coverage.full_market_last_verified,missingMinutes:plan.shadow_replay?.missing_minute_count}));
  if(!ok)process.exitCode=1;
 }else throw Error('Expected check or publish');
}
