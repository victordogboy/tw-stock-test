import {c30FreeToken,c30FreeStatus,updateC30A56Free,stopC30FreeSync} from '../c30/free-sync.mjs';
import {exportC30A56AllArchived} from '../c30/export-all-zip.mjs';
const el=id=>document.getElementById(id);
const pct=n=>(100*n).toLocaleString('zh-TW',{minimumFractionDigits:2,maximumFractionDigits:2})+'%';
const money=n=>Math.round(n).toLocaleString('zh-TW');
const txt=(id,value)=>{el(id).textContent=value};
let data, index,visible=100,quoteDate,sourceMessage='';
let sourceRequest=0;
const chipDatasets=['TaiwanStockInstitutionalInvestorsBuySell','TaiwanStockMarginPurchaseShortSale','TaiwanStockSecuritiesLending'];

async function refreshSharedData(){
 const request=++sourceRequest;
 let message;
 try{
  const status=await c30FreeStatus();
  if(status.needs_token){
   message='共用 FinMind 資料庫｜請使用原監控台已儲存的 FinMind Token';
  }else{
   const complete=(status.days||[]).filter(day=>day.price?.state==='available'&&
    chipDatasets.every(dataset=>day.chips?.[dataset]?.saved_codes?.length===233))
    .map(day=>day.date).sort().at(-1);
   message='共用 FinMind 資料庫｜日 K 更新至 '+(status.latest_price_date||'尚無')+
    '｜日 K 與三類籌碼最後完整日 '+(complete||'尚無')+'｜已保存 '+(status.stored_days||0)+' 日';
  }
 }catch{
  message='共用 FinMind 資料庫｜狀態讀取失敗，請重新讀取';
 }
 if(request===sourceRequest){
  txt('sharedDataStatus',message);
  txt('coverage',message);
 }
}
function table(id,head,rows){
 const t=document.createElement('table'),tr=t.createTHead().insertRow();
 for(const title of head){const h=document.createElement('th');h.textContent=title;tr.append(h)}
 const body=t.createTBody();
 for(const row of rows){const r=body.insertRow();for(const cell of row)r.insertCell().textContent=cell??'—'}
 const wrap=document.createElement('div');wrap.className='scroll';wrap.append(t);el(id).replaceChildren(wrap);
}
function options(id,list){el(id).replaceChildren(...list.map(v=>new Option(v,v)))}
const eventNames={sell_deferred:'跌停售單延後',deferred_sell_filled:'延後賣單成交',buy_cancelled:'漲停買單取消'};
function tradeRows(){
 const day=data.daily[index].date, code=el('stock').value.trim(), filter=el('filter').value;
 const rows=filter==='limit'?[]:data.orders.filter(o=>filter===''||(filter==='yes')===o.filled)
 .map(o=>[o.date,o.signal_date,o.code,o.action==='BUY'?'底層買入':'底層賣出',o.filled?'成交':'未成交',o.level,o.price,o.reason]);
 if(!filter||filter==='limit')for(const e of data.events)rows.push([e.date,null,e.code,'漲跌停處理',eventNames[e.event],null,e.price,null]);
 return rows.filter(r=>r[0]<=day&&r[2].includes(code)).sort((a,b)=>b[0].localeCompare(a[0]));
}
const labels=['日期','訊號日','股票','類別','狀態','觸發價','模型價格','引擎原因'];
function orders(){const rows=tradeRows();table('trades',labels,rows.slice(0,visible));el('more').hidden=visible>=rows.length}
function perf(){
 const daily=data.daily.slice(0,index+1), chosen=el('year').value;
 const years=[...new Set(daily.map(d=>d.date.slice(0,4)))].reverse();options('year',years);if(years.includes(chosen))el('year').value=chosen;
 function periods(n){const periods=new Map();let prev={nav:1,market:1};
 for(const d of daily){const k=d.date.slice(0,n);if(!periods.has(k))periods.set(k,{start:prev,peak:prev.nav,dd:0});
 const p=periods.get(k);p.peak=Math.max(p.peak,d.nav);p.dd=Math.min(p.dd,d.nav/p.peak-1);p.end=d;prev=d}
 return [...periods].reverse().filter(([k])=>k.startsWith(el('year').value)).map(([k,p])=>[k,pct(p.end.nav/p.start.nav-1),pct(p.dd),pct(p.end.market/p.start.market-1)])}
 table('returns',['期間','C31 淨報酬','收盤最大回撤','市場代理報酬'],[...periods(4),...periods(7)]);
 let peak=1,dd=0;for(const d of daily){peak=Math.max(peak,d.nav);dd=Math.min(dd,d.nav/peak-1)}
 txt('totals','截至 '+daily.at(-1).date+'　累積淨報酬 '+pct(daily.at(-1).nav-1)+'　收盤最大回撤 '+pct(dd));
 const canvas=el('curve'),ctx=canvas.getContext('2d'),logs=daily.flatMap(d=>[Math.log(d.nav),Math.log(d.market)]),lo=Math.min(...logs),hi=Math.max(...logs);
 ctx.clearRect(0,0,canvas.width,canvas.height);
 for(const [key,color] of [['market','#83938a'],['nav','#146344']]){ctx.strokeStyle=color;ctx.lineWidth=2;ctx.beginPath();daily.forEach((d,i)=>{const x=5+990*i/Math.max(1,daily.length-1),y=234-228*(Math.log(d[key])-lo)/(hi-lo||1);i?ctx.lineTo(x,y):ctx.moveTo(x,y)});ctx.stroke()}
}
let forwardPlan=null;
function render(){
 const d=data.daily[index],latest=data.daily.at(-1).date;
 txt('status','官方行情日：'+(quoteDate||'尚未取得')+'　｜　C31 帳本核對日：'+latest+'　｜　盤前計畫：'+(forwardPlan?.trade_date||'待核對'));
 txt('flash',sourceMessage);
 txt('plan',d.date+' 的訊號與資金配置已封存。尚無經 C31 完整引擎核對的隔日逐檔委託。');
 if(d.date===latest&&forwardPlan){
  const p=forwardPlan, last=p.breadth.at(-1);
  const closed=p.status==='verified_no_orders'&&p.orders?.length===0&&p.breadth.every(r=>r.eligible>0&&r.above>=0&&r.above/r.eligible<.2);
  txt('plan',closed?p.trade_date+' 盤前計畫｜買入 0 筆、賣出 0 筆，維持空手。'+p.signal_date+' 收盤市場廣度 '+last.above+'／'+last.eligible+'（'+pct(last.above/last.eligible)+'），低於交易開關的 20% 門檻。':p.trade_date+' 盤前計畫待完整選股引擎重播。');
 }
 txt('hold','底層核心 '+d.core_names+' 檔、反轉 '+d.side_names+' 檔。當日調整 '+pct(d.transfer)+'，開盤前配置 '+pct(d.weight_start)+'，收盤配置 '+pct(d.weight_end)+'。');
 const capital=Number(el('capital').value);
 const metrics=[['試算收盤淨資產',capital>0?money(d.nav*capital)+' 元':'—'],['目標配置',pct(d.target)],['收盤配置',pct(d.weight_end)],['當日交易開關',d.prior?'開':'關']];
 el('metrics').replaceChildren(...metrics.map(([name,value])=>{const box=document.createElement('div');box.className='metric';const label=document.createElement('label'),val=document.createElement('div');val.className='value';label.textContent=name;val.textContent=value;box.append(label,val);return box}));
 perf();orders();
}
async function refresh(){
 el('refresh').disabled=true;
 try{
 const r=await fetch('./history.bin',{cache:'no-cache'});if(!r.ok)throw Error('歷史帳本 HTTP '+r.status);
 const h=await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json();
 if(h.model!=='C31'||h.daily.length!==2437||Math.abs(h.daily.at(-1).nav-61.82832602697845)>1e-10)throw Error('C31 帳本校驗失敗');
 forwardPlan=null;
 try{
  const response=await fetch('./forward.json',{cache:'no-store'});
  if(response.ok){
   const p=await response.json();
   if(p.model==='C31'&&p.anchor===h.daily.at(-1).date&&p.breadth?.at(-1)?.date===p.signal_date&&p.trade_date>p.signal_date)forwardPlan=p;
  }
 }catch{}
 const prev=el('date').value;data=h;const dates=h.daily.map(d=>d.date);options('date',[...dates].reverse());if(dates.includes(prev))el('date').value=prev;index=dates.indexOf(el('date').value);render();
 table('rulesTable',['組別','指標','反號','連續天數','啟動門檻','解除門檻','配置'],h.rules.map((r,i)=>[i<2?'85%':'15%',r.feature,r.sign?'是':'否',r.confirm,r.enter,r.recover,pct(r.weight)]));
 const [official]=await Promise.allSettled([fetch('/api/c30/latest',{cache:'no-store',signal:AbortSignal.timeout(65000)}).then(r=>r.json()),refreshSharedData()]);
 const m=official.value;quoteDate=m?.as_of;
 const otcError=m?.errors?.find(error=>error.market==='TPEx')?.error;
 const otcDate=m?.markets?.tpex?.date;
 sourceMessage='官方上市行情 '+(m?.markets?.twse?.date||'暫未取得')+' ｜ 官方上櫃行情 '+
  (otcDate||'暫未取得'+(otcError?'（'+otcError+'）':''));
 render();
 }catch(e){txt('flash','更新失敗：'+e.message)}finally{el('refresh').disabled=false}
}
const progress=msg=>txt('progress',msg);
for(const id of ['sync','download'])el(id).onclick=async()=>{el(id).disabled=true;try{if(id==='sync'){await updateC30A56Free(c30FreeToken(),progress);await refresh()}else await exportC30A56AllArchived({progress})}catch(e){progress(e.message)}finally{el(id).disabled=false}};
el('stop').onclick=stopC30FreeSync;
el('strategy').onchange=()=>{
 const selected=el('strategy').value;
 if(selected!=='C31')location.assign('../?'+new URLSearchParams({strategy:selected}));
};
for(const id of ['c26-token-save','c26-token-clear'])el(id)?.addEventListener('click',refreshSharedData);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshSharedData()});
el('refresh').onclick=refresh;el('date').onchange=()=>{index=data.daily.findIndex(d=>d.date===el('date').value);visible=100;render()};
el('capital').value=localStorage.getItem('c31-capital')||'3000000';
el('capital').onchange=()=>{if(el('capital').valueAsNumber>0)localStorage.setItem('c31-capital',el('capital').value);if(data)render()};
el('year').onchange=perf;el('more').onclick=()=>{visible+=200;orders()};
el('stock').oninput=el('filter').onchange=()=>{visible=100;if(data)orders()};
el('csv').onclick=()=>{if(!data)return;const rows=[labels,...tradeRows()];const link=document.createElement('a');link.href=URL.createObjectURL(new Blob(['\ufeff'+rows.map(r=>r.map(c=>'"'+String(c??'').replaceAll('"','""')+'"').join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));link.download='C31_'+data.daily[index].date+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000)};
for(const b of document.querySelectorAll('[data-tab]'))b.onclick=()=>{document.querySelectorAll('nav button,.tab').forEach(x=>x.classList.remove('active'));b.classList.add('active');el(b.dataset.tab).classList.add('active')};
refresh();setInterval(()=>{if(!document.hidden&&!el('refresh').disabled)refresh()},600000);
