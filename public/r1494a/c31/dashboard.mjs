import {appendReplay} from './continuation.mjs';
import {entryLimit,summarizeSession,yahooBars,observationLabel,officialClose} from '../c30/plan-live.mjs?v=20261203-json2';
import {sizeC31Orders} from './order-sizing.mjs';
import {loadC30ReversalReference} from '../c30/inline-adapter.mjs?v=20261203-json2';
import {c30FreeToken,c30FreeStatus,updateC30A56Free,stopC30FreeSync} from '../c30/free-sync.mjs';
import {exportC30A56AllArchived} from '../c30/export-all-zip.mjs';
const el=id=>document.getElementById(id);
const pct=n=>(100*n).toLocaleString('zh-TW',{minimumFractionDigits:2,maximumFractionDigits:2})+'%';
const money=n=>Math.round(n).toLocaleString('zh-TW');
const txt=(id,value)=>{el(id).textContent=value};
let data, index,visible=100,quoteDate,sourceMessage='';
let sourceRequest=0, sharedPriceDay;
const chipDatasets=['TaiwanStockInstitutionalInvestorsBuySell','TaiwanStockMarginPurchaseShortSale','TaiwanStockSecuritiesLending'];

async function refreshSharedData(){
 const request=++sourceRequest;
 let message;
 try{
  const status=await c30FreeStatus();
  if(request===sourceRequest) sharedPriceDay=status.latest_price_date;
  if(status.needs_token){
   message='共用 FinMind 資料庫｜請使用原監控台已儲存的 FinMind Token';
  }else{
   const complete=(status.days||[]).filter(day=>day.price?.state==='available'&&
    chipDatasets.every(dataset=>day.chips?.[dataset]?.saved_codes?.length===233))
    .map(day=>day.date).sort().at(-1);
   const priceDay=status.days?.find(day=>day.date===status.latest_price_date);
   const count=priceDay?.price?.stock_count;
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
// R18 逐日反轉歸因已與 2,437 筆封存帳本逐日核對，省略零值。
const sideContribution = {
 "2021-05-18": 0.013898366322889447,
 "2021-05-19": 0.029096109817416654,
 "2021-05-20": 0.00496633177646973,
 "2021-05-21": 0.03224590429293219,
 "2021-05-24": 0.0056340013804307715,
 "2021-05-25": 0.0128956218625285,
 "2024-08-06": -0.009819315449702447,
 "2024-08-07": 0.02125057549338733,
 "2024-08-08": -0.0016411430723318084,
 "2024-08-09": 0.0030827446433995746,
 "2024-08-12": 0.0022645830692423984,
 "2024-08-13": -0.00022309451679848111,
 "2026-07-20": -0.0003588908464245,
 "2026-07-21": 0.0004432147189754,
 "2026-07-22": 0.0012772306160825,
 "2026-07-23": -0.00013331200531454407,
 "2026-07-24": -0.00038253162889291173,
 "2026-11-06": 0.007203962224716508,
 "2026-11-09": 0.012772731456636776,
 "2026-11-10": 0.010903597443414256,
 "2026-11-11": 0.016116113939290293,
 "2026-11-12": -0.00037243862047977964,
 "2026-11-13": 0.005682454082226302,
 "2026-11-17": -0.00012258226419007727,
 "2026-11-18": -0.0001385081399941675
};
const reasonNames={new_position:'建立新部位',risk_exit:'風控出場',portfolio_reduce:'組合減碼',no_touch_no_buy:'未觸及買價',a67_small_topup:'小額補倉',no_offer_no_fill:'無賣盤，未成交',target_exposure_full:'已達目標配置',cap16:'單檔配置上限調整',fc17_confirmed_reentry:'重新進場條件確認',topup:'補足部位',protective_stop:'保護停損',no_bid_no_fill:'無買盤，未成交',deferred_locked_exit:'跌停延後出場'};
const featureNames={median1_avg1:'單日報酬中位數',account_drawdown40:'帳戶四十日回撤',positive_share5_avg1:'五日報酬為正的股票占比'};
// Fallback snapshot of the shared 233-name stock dictionary; live refresh below.
let reversalOrders = [], referenceSnapshots = [], stockNames = {"1101":"台泥","1102":"亞泥","1210":"大成","1216":"統一","1301":"台塑","1303":"南亞","1312":"國喬","1314":"中石化","1319":"東陽","1326":"台化","1402":"遠東新","1440":"南紡","1476":"儒鴻","1477":"聚陽","1503":"士電","1504":"東元","1513":"中興電","1536":"和大","1560":"中砂","1565":"精華","1590":"亞德客-KY","1605":"華新","1609":"大亞","1717":"長興","1718":"中纖","1722":"台肥","1795":"美時","1802":"台玻","1904":"正隆","1905":"華紙","1907":"永豐餘","1909":"榮成","2002":"中鋼","2006":"東和鋼鐵","2027":"大成鋼","2049":"上銀","2059":"川湖","2105":"正新","2201":"裕隆","2231":"為升","2301":"光寶科","2303":"聯電","2308":"台達電","2312":"金寶","2313":"華通","2317":"鴻海","2323":"中環","2324":"仁寶","2327":"國巨*","2328":"廣宇","2330":"台積電","2331":"精英","2332":"友訊","2337":"旺宏","2338":"光罩","2340":"台亞","2344":"華邦電","2345":"智邦","2347":"聯強","2352":"佳世達","2353":"宏碁","2354":"鴻準","2355":"敬鵬","2356":"英業達","2357":"華碩","2360":"致茂","2368":"金像電","2371":"大同","2376":"技嘉","2377":"微星","2379":"瑞昱","2382":"廣達","2383":"台光電","2385":"群光","2388":"威盛","2392":"正崴","2393":"億光","2401":"凌陽","2404":"漢唐","2408":"南亞科","2409":"友達","2412":"中華電","2439":"美律","2441":"超豐","2449":"京元電子","2454":"聯發科","2455":"全新","2457":"飛宏","2458":"義隆","2474":"可成","2481":"強茂","2485":"兆赫","2486":"一詮","2489":"瑞軒","2492":"華新科","2498":"宏達電","2515":"中工","2520":"冠德","2542":"興富發","2548":"華固","2603":"長榮","2605":"新興","2606":"裕民","2609":"陽明","2610":"華航","2615":"萬海","2618":"長榮航","2633":"台灣高鐵","2634":"漢翔","2801":"彰銀","2834":"臺企銀","2880":"華南金","2881":"富邦金","2882":"國泰金","2883":"凱基金","2884":"玉山金","2885":"元大金","2886":"兆豐金","2887":"台新新光金","2890":"永豐金","2891":"中信金","2892":"第一金","2913":"農林","2915":"潤泰全","3005":"神基","3006":"晶豪科","3008":"大立光","3017":"奇鋐","3019":"亞光","3034":"聯詠","3035":"智原","3036":"文曄","3037":"欣興","3042":"晶技","3044":"健鼎","3045":"台灣大","3078":"僑威","3081":"聯亞","3105":"穩懋","3152":"璟德","3189":"景碩","3211":"順達","3227":"原相","3231":"緯創","3260":"威剛","3264":"欣銓","3293":"鈊象","3324":"雙鴻","3374":"精材","3376":"新日興","3380":"明泰","3406":"玉晶光","3443":"創意","3481":"群創","3529":"力旺","3532":"台勝科","3533":"嘉澤","3552":"同致","3653":"健策","3661":"世芯-KY","3673":"TPK-KY","3680":"家登","3691":"碩禾","3702":"大聯大","3706":"神達","3711":"日月光投控","3714":"富采","4123":"晟德","4128":"中天","4162":"智擎","4736":"泰博","4743":"合一","4904":"遠傳","4919":"新唐","4938":"和碩","4958":"臻鼎-KY","5009":"榮剛","5269":"祥碩","5274":"信驊","5347":"世界","5388":"中磊","5425":"台半","5457":"宣德","5483":"中美晶","5534":"長虹","5871":"中租-KY","5880":"合庫金","5904":"寶雅*","6005":"群益證","6116":"彩晶","6121":"新普","6139":"亞翔","6147":"頎邦","6153":"嘉聯益","6173":"信昌電","6176":"瑞儀","6182":"合晶","6188":"廣明","6213":"聯茂","6239":"力成","6245":"立端","6257":"矽格","6269":"台郡","6271":"同欣電","6274":"台燿","6278":"台表科","6279":"胡連","6282":"康舒","6285":"啟碁","6414":"樺漢","6443":"元晶","6488":"環球晶","6510":"精測","6547":"高端疫苗","6669":"緯穎","6770":"力積電","8039":"台虹","8044":"網家","8046":"南電","8069":"元太","8086":"宏捷科","8112":"至上","8150":"南茂","8163":"達方","8299":"群聯","8358":"金居","8436":"大江","9904":"寶成","9914":"美利達","9938":"百和","9939":"宏全","9945":"潤泰新","9958":"世紀鋼"};
const stockLabel=code=>stockNames[code]?stockNames[code]+' ('+code+')':String(code);
const reversalReasons = {
 reversal_entry:'反轉進場', dynamic_weak:'反轉轉弱出場', a62_weak:'反轉轉弱出場',
 cycle_expiry:'反轉週期到期', a87_intraday_stop:'反轉盤中停損'
};
const buyFee = 0.0014275, sellFee = 0.0044275;
async function loadTradeDetails(){
 const read = async name => {
  const response = await fetch(new URL('../c30/'+name, import.meta.url), {signal:AbortSignal.timeout(8000)});
  if (!response.ok) throw Error(response.status);
  return response.json();
 };
 const [archive, names] = await Promise.allSettled([loadC30ReversalReference(), read('stock-names.json')]);
 if (names.status === 'fulfilled') stockNames = {...stockNames,...names.value};
 const ledger = archive.value?.ledger;
 if (!Array.isArray(ledger?.orders) || ledger.orders.length !== ledger.order_count) {
  txt('reversalLoad', reversalOrders.length ? '反轉明細更新失敗，顯示上次讀取的封存資料。' : '尚未讀到反轉原引擎封存。');
  return;
 }
 referenceSnapshots = archive.value.snapshots;
 const positions = new Map();
 reversalOrders = ledger.orders.map(order => {
  const lot = positions.get(order.code);
  if (!order.filled) return order;
  if (order.side === 'BUY') {
   positions.set(order.code, {quantity:(lot?.quantity??0)+order.quantity, cost:(lot?.cost??0)+order.notional*(1+buyFee)});
  } else if (lot && order.quantity <= lot.quantity+1e-12) {
   const basis = lot.cost*order.quantity/lot.quantity;
   const net = order.notional*(1-sellFee)-basis;
   if (lot.quantity-order.quantity <= 1e-12) positions.delete(order.code);
   else positions.set(order.code, {quantity:lot.quantity-order.quantity,cost:lot.cost-basis});
   return {...order, net, returnRate:net/basis};
  }
  return order;
 });
 txt('reversalLoad', '');
}
function tradeRows(){
 const rows=[];
 const day=el('date').value, query=el('stock').value.trim(), filter=el('filter').value, month=el('tradeMonth').value;
 const capital=Number(el('capital').value);
 const nav=referenceSnapshots.findLast(snapshot=>snapshot.date<=day)?.nav;
 const referenceScale=capital>0&&nav>0?capital/nav:null;
 const shadowNav=data.daily.findLast(row=>row.date<=day&&row.shadow_nav>0)?.shadow_nav;
 const coreScale=capital>0&&shadowNav>0?capital/shadowNav:null;
 const tradingGate=new Map(data.daily.map(row=>[row.date,row.prior]));
 const matches=o=>o.date<=day&&(!month||o.date.startsWith(month))&&stockLabel(o.code).includes(query);
 for(const o of (data.replay||[]).filter(matches)){
  if(filter==='limit'||(filter==='reversal'&&o.sleeve!=='reversal')||(filter==='yes'&&!o.filled)||(filter==='no'&&o.filled))continue;
  const time=Number.isInteger(o.minute)&&o.minute>=0?String(9+Math.floor(o.minute/60)).padStart(2,'0')+':'+String(o.minute%60).padStart(2,'0'):
   ['MARKET_OPEN','STOP_GAP_OPEN'].includes(o.type)?'開盤':null;
  const shares=o.filled&&coreScale?o.quantity*coreScale:null;
  rows.push([o.date,time,o.signal,stockLabel(o.code),'接續試算・'+(o.sleeve==='core'?'核心':'反轉'),
   o.side==='BUY'?'買入':'賣出',o.filled?'模型成交':'未成交',reasonNames[o.reason]??({topup:'補倉',reversal:'反轉操作'}[o.reason]||'待核對'),
   o.level,o.price,shares?money(shares*o.price):null,shares?shares.toLocaleString('zh-TW',{maximumFractionDigits:3}):null,
   null,null,tradingGate.get(o.date)===1?'開':'關']);
 }
 const status=o=>o.filled?'模型成交':'未成交';
 if (filter!=='limit' && filter!=='reversal') {
  for (const o of data.orders.filter(matches)) {
   if (filter && (filter==='yes')!==o.filled) continue;
   rows.push([o.date,o.type==='MARKET_OPEN'?'開盤':null,o.signal_date,stockLabel(o.code),'C31 底層核心',
    o.action==='BUY'?'買入':'賣出',status(o),reasonNames[o.reason]??'待核對',o.level,o.price,
    o.filled&&coreScale&&Number.isFinite(o.notional)?money(o.notional*coreScale):null,
    o.filled&&coreScale&&Number.isFinite(o.shares)?(o.shares*coreScale).toLocaleString('zh-TW',{maximumFractionDigits:3}):null,
    o.filled&&o.action==='SELL'&&Number.isFinite(o.realized)?pct(o.realized/100):null,null,
    tradingGate.get(o.date)===1?'開':tradingGate.get(o.date)===0?'關':null]);
  }
 }
 if (filter==='reversal'||filter===''||filter==='yes'||filter==='no') {
  for (const o of reversalOrders.filter(matches)) {
   if ((filter==='yes'&&!o.filled)||(filter==='no'&&o.filled)) continue;
   const time=Number.isInteger(o.minute)&&o.minute>=0
    ? String(9+Math.floor(o.minute/60)).padStart(2,'0')+':'+String(o.minute%60).padStart(2,'0') : null;
   rows.push([o.date,time,o.signal,stockLabel(o.code),'反轉（C30 原引擎）',o.side==='BUY'?'買入':'賣出',
    status(o),reversalReasons[o.reason]??'待核對',null,o.price,
    referenceScale?money(o.notional*referenceScale):null,referenceScale?money(o.quantity*referenceScale):null,
    Number.isFinite(o.returnRate)?pct(o.returnRate):null,referenceScale&&Number.isFinite(o.net)?money(o.net*referenceScale):null,null]);
  }
 }
 if (!filter||filter==='limit') {
  for (const e of data.events.filter(matches)) rows.push([e.date,null,null,stockLabel(e.code),'C31 漲跌停處理',null,eventNames[e.event],null,null,e.price,null,null,null,null,null]);
 }
 return rows.sort((a,b)=>b[0].localeCompare(a[0])||String(b[1]??'').localeCompare(String(a[1]??'')));
}
const labels=['成交或委託日','時間','訊號日','標的','部位與來源','動作','狀態','原因','觸發價','模型價格','原引擎試算金額（元）','原引擎試算股數','底層原始／反轉含費稅賣出報酬','反轉原引擎賣出淨損益（元）','C31 外層開關'];
function orders(){
 const select=el('tradeMonth'), selected=select.value;
 const months=[...new Set(data.daily.filter(row=>row.date<=el('date').value).map(row=>row.date.slice(0,7)))].reverse();
 select.replaceChildren(new Option('全部月份',''),...months.map(month=>new Option(month,month)));
 if (months.includes(selected)) select.value=selected;
 const rows=tradeRows();
 if (rows.length) {
  const detail=(...lines)=>lines.filter(Boolean).join('\n');
  const displayRows=rows.slice(0,visible).map(([date,time,signal,stock,source,action,status,reason,level,price,amount,shares,rate,net,gate])=>[
   detail(date+(time?' '+time:''),signal&&'訊號日 '+signal), detail(stock,source),
   detail(action,status,reason,gate&&'外層開關：'+gate), level, price,
   detail(amount&&amount+' 元',shares&&shares+' 股')||null,
   detail(rate,net&&net+' 元')||null
  ]);
  table('trades',['成交或委託日／時間','標的／部位','動作／原因','觸發價','模型價格','原引擎試算金額／股數','底層賣出報酬／反轉淨損益'],displayRows);
 }
 else txt('trades', '此條件下沒有已公開的交易紀錄。');
 el('more').hidden=visible>=rows.length;
}
function perf(){
 const daily=data.daily.slice(0,index+1), chosen=el('year').value;
 const years=[...new Set(daily.map(d=>d.date.slice(0,4)))].reverse();options('year',years);if(years.includes(chosen))el('year').value=chosen;
 function periods(n){const periods=new Map();let prev={nav:1,market:1,shadow_nav:1};
 for(const d of daily){const k=d.date.slice(0,n);if(!periods.has(k))periods.set(k,{start:prev,peak:prev.nav,dd:0,openDays:0,days:0});
 const p=periods.get(k);p.peak=Math.max(p.peak,d.nav);p.dd=Math.min(p.dd,d.nav/p.peak-1);p.openDays+=Number(d.prior===1);p.days++;p.end=d;prev=d}
 return [...periods].reverse().filter(([k])=>k.startsWith(el('year').value)).map(([k,p])=>[k,pct(p.end.nav/p.start.nav-1),pct(p.dd),p.end.shadow_nav&&p.start.shadow_nav?pct(p.end.shadow_nav/p.start.shadow_nav-1):null,p.openDays+'／'+p.days,p.end.market&&p.start.market?pct(p.end.market/p.start.market-1):null])}
 const attributed=daily.filter(row=>!row.estimate);
 let withoutSide=1;
 for(const d of attributed)withoutSide*=1+d.daily_return-(sideContribution[d.date]??0);
 const end=attributed.at(-1),gap=(end.nav-withoutSide)*100;
 txt('sideSummary','截至 '+end.date+'，含反轉累積報酬 '+pct(end.nav-1)+'，扣除反轉貢獻後 '+pct(withoutSide-1)+'，相差 '+gap.toFixed(2)+' 個百分點。');
 const month = end.date.slice(0, 7);
 let monthlyWith = 1, monthlyWithout = 1, contributionDays = 0;
 for (const row of attributed.filter(row => row.date.startsWith(month))) {
  const contribution = sideContribution[row.date] ?? 0;
  monthlyWith *= 1 + row.daily_return;
  monthlyWithout *= 1 + row.daily_return - contribution;
  contributionDays += Number(contribution !== 0);
 }
 const monthSummary = month + ' 截至 ' + end.date + '｜反轉貢獻日 ' + contributionDays +
  ' 天，對當月組合報酬的影響 ' + ((monthlyWith - monthlyWithout) * 100).toFixed(2) + ' 個百分點。';
 txt('sideMonth', monthSummary + ' 含反轉 ' + pct(monthlyWith - 1) + '，扣除反轉貢獻後 ' + pct(monthlyWithout - 1) + '。');
 txt('orderSideMonth', daily.at(-1).estimate?'接續期反轉損益尚未拆分。':monthSummary + ' ');
 const annualSide = new Map();
 for (const day of attributed) {
  const year = day.date.slice(0, 4);
  if (!annualSide.has(year)) annualSide.set(year, {withSide: 1, withoutSide: 1, days: 0});
  const result = annualSide.get(year), contribution = sideContribution[day.date] ?? 0;
  result.withSide *= 1 + day.daily_return;
  result.withoutSide *= 1 + day.daily_return - contribution;
  result.days += Number(contribution !== 0);
 }
 table('sideYears', ['年度','含反轉組合報酬','扣除反轉後','差額（百分點）','有貢獻日數'],
  [...annualSide].reverse().filter(([, result]) => result.days > 0).map(([year, result]) =>
   [year, pct(result.withSide-1), pct(result.withoutSide-1), ((result.withSide-result.withoutSide)*100).toFixed(2), result.days]));
 const sideRows=attributed.filter(d=>d.side_names>0||sideContribution[d.date]).reverse().map(d=>[d.date,d.side_names,pct(sideContribution[d.date]??0)]);
 table('sideDays',['日期','收盤反轉持股檔數','當日組合報酬貢獻'],sideRows);
 table('returns',['期間','C31 淨報酬','收盤最大回撤','底層模擬報酬','外層開啟日／交易日','市場代理報酬'],[...periods(4),...periods(7)]);
 let peak=1,dd=0;for(const d of daily){peak=Math.max(peak,d.nav);dd=Math.min(dd,d.nav/peak-1)}
 txt('totals',(daily.at(-1).estimate?'含接續試算｜':'')+'截至 '+daily.at(-1).date+'　累積淨報酬 '+pct(daily.at(-1).nav-1)+'　收盤最大回撤 '+pct(dd));
 const canvas=el('curve'),ctx=canvas.getContext('2d'),logs=daily.flatMap(d=>d.market?[Math.log(d.nav),Math.log(d.market)]:[Math.log(d.nav)]),lo=Math.min(...logs),hi=Math.max(...logs);
 ctx.clearRect(0,0,canvas.width,canvas.height);
 for(const [key,color] of [['market','#83938a'],['nav','#146344']]){ctx.strokeStyle=color;ctx.lineWidth=2;ctx.beginPath();daily.forEach((d,i)=>{if(!d[key])return;const x=5+990*i/Math.max(1,daily.length-1),y=234-228*(Math.log(d[key])-lo)/(hi-lo||1);i?ctx.lineTo(x,y):ctx.moveTo(x,y)});ctx.stroke()}
}
el('tokenSettings').append(...document.querySelectorAll('#c26-device-token-panel'));
function verifiedBreadth(plan){
 const rows=plan?.breadth;
 return Array.isArray(rows) && rows.length>1 && rows[0].date===plan.anchor &&
  rows.at(-1).date===plan.signal_date &&
  rows.every((r,i)=>/^\d{4}-\d{2}-\d{2}$/.test(r.date) && (!i||r.date>rows[i-1].date) &&
   Number.isInteger(r.eligible) && r.eligible>0 && Number.isInteger(r.above) &&
   r.above>=0 && r.above<=r.eligible);
}
function potentialGate(row,plan){
 if(plan.gate_version!==2)return 5*row.above>=row.eligible;
 if(!Number.isFinite(row.heat110)||!Number.isFinite(row.momentum40)||!Number.isFinite(row.market_index)||row.market_index<=0)return true;
 return 5*row.above>=row.eligible&&row.heat110<=.025&&row.momentum40<=.075;
}
function verifiedFlat(p){
 return p?.status==='verified_no_orders' && Array.isArray(p.orders) && p.orders.length===0 &&
  verifiedBreadth(p) && p.breadth.every(r=>!potentialGate(r,p));
}
function extendFlatHistory(history,plan){
 const last=history.daily.at(-1);
 if (!verifiedBreadth(plan)||plan.anchor!==last.date||last.prior!==0||last.core_names!==0||last.side_names!==0) return history;
 // The prior session's close controls the earliest possible opening of the gate.
 // The first session that closes above the threshold is still a verified flat session.
 const crossing=plan.breadth.findIndex(r=>potentialGate(r,plan));
 const verified=plan.breadth.slice(1,crossing<0?undefined:crossing+1);
 const closes=verified.map(({date,market_index})=>({
  date, nav:last.nav, market:Number.isFinite(market_index)?market_index:null, daily_return:0, prior:0, core_names:0, side_names:0, flatContinuation:true
 }));
 return {...history,daily:[...history.daily,...closes]};
}
function shadowReplayMessage(plan){
 const r=plan?.shadow_replay;
 if(!r)return '正在等候原始 Ratio175 重播結果。';
 if(r.signal_date!==plan.signal_date||r.trade_date!==plan.trade_date)return '底層重播日期不符，待重新執行。';
 const source=r.source_verified?'已自動讀取共用 FinMind 至 '+r.source_last+'，共 '+r.source_days+' 個新增交易日。':'尚未核對共用資料接入。';
 const phases={restore:'私有執行環境',stage_shared_finmind:'共用 FinMind 接續',install_c31_proxy:'原始代理指數接續',run_ratio175:'Ratio175 執行',verify_boundary:'下一交易日界線',compare_frozen_shadow:'歷史帳戶對帳',runtime_or_timeout:'私有環境或執行時間限制'};
 if(r.status==='blocked')return source+'底層重播未通過：'+(phases[r.phase]||'待確認')+'。';
 if(r.status==='replayed_unverified_2016_checkpoint')return source+'Ratio175 已重播至 '+r.replay_last+'，原始帳戶對帳 '+r.reference_days+' 日，持倉差異 '+r.position_mismatch_days+' 日。尚缺 2016 起算帳戶完整一致性，未發出正式委託。';
 return source+'底層重播仍待驗證。';
}
let forwardPlan=null, archivedPlan=null;
const priceText=n=>typeof n==='number'&&Number.isFinite(n)&&n>0?n.toLocaleString('zh-TW',{minimumFractionDigits:2,maximumFractionDigits:2}):'—';
const signedPct=n=>Number.isFinite(n)?(n>=0?'+':'')+(n*100).toFixed(2)+'%':'—';
function completedShadowLedger(plan){
 const f=forwardPlan, q=f?.checkpoint_plan;
 return f?.status==='checkpoint_plan_ready'&&f.signal_date>=plan.trade_date&&
  f.shadow_replay?.source_verified===true&&f.shadow_replay?.missing_minute_count===0&&
  Array.isArray(q?.shadow_orders)?q.shadow_orders:null;
}
function matchingShadowFills(plan,row,side){
 return completedShadowLedger(plan)?.filter(o=>o.date===plan.trade_date&&o.code===row.code&&o.sleeve===row.sleeve&&o.side===side&&o.filled)??[];
}
let quoteTimer;
function attachPlanQuotes(plan,rows,tableRoot,active){
 clearTimeout(quoteTimer);
 const button=document.createElement('button');button.type='button';button.textContent='更新現價／成交';
 const status=document.createElement('span');status.className='sub';status.textContent=' Yahoo 1 分 K（可能延遲）';
 const controls=document.createElement('div');controls.className='row';controls.style.margin='6px 0';controls.append(button,status);tableRoot.prepend(controls);
 const valid=()=>controls.isConnected&&tableRoot.contains(controls);
 const ledger=completedShadowLedger(plan),actual=ledger||[];
 const next=forwardPlan?.signal_date===plan.trade_date?forwardPlan.checkpoint_plan:null;
 const show=(i,result,stale=false)=>{
  if(!valid())return;
  const row=rows[i],tr=tableRoot.querySelectorAll('tbody tr')[i];if(!tr)return;
  const cell=tr.cells[0],actionCell=tr.cells[1],pnlCell=tr.cells[4];
  let quote=cell.querySelector('[data-live-price]');
  if(!quote){quote=document.createElement('small');quote.dataset.livePrice='1';quote.style.cssText='display:block;white-space:normal;color:#52665c;font-variant-numeric:tabular-nums';cell.append(quote)}
  const sameDay=result?.quote?.date===plan.trade_date;
  const holding=plan.checkpoint_plan?.shadow_holdings?.find(h=>h.code===row.code&&h.sleeve===row.sleeve);
  const endHolding=next?.shadow_holdings?.find(h=>h.code===row.code&&h.sleeve===row.sleeve);
  const basisHolding=holding||endHolding;
  const mark=sameDay?result.quote.price:holding?.mark??row.prior;
  quote.textContent=(sameDay?(result.quote.official?'官方收盤價 ':'分K現價 '):'昨收 ')+priceText(mark)+(sameDay?'｜'+(result.quote.official?result.quote.source:result.quote.minute.slice(0,5))+(stale?'（舊）':''):'｜'+plan.signal_date.slice(5));
  if(pnlCell&&basisHolding?.cost_status==='shadow_fills_reconciled'&&basisHolding.cost_basis>0&&mark>0&&(holding||sameDay)){
   pnlCell.textContent=signedPct(mark*(1-.0044275)/basisHolding.cost_basis-1);
   pnlCell.title='估算扣除買入費及賣出費稅；非券商實際損益';
  }
  let message=observationLabel(result,row.method);
  const side=row.method.startsWith('BUY_')?'BUY':row.method.startsWith('SELL_')?'SELL':null;
  const matches=actual.filter(o=>o.date===plan.trade_date&&o.code===row.code&&o.sleeve===row.sleeve&&o.side===side);
  const filled=matches.find(o=>o.filled);
  if(active&&filled){
   const time=Number.isInteger(filled.minute)?' '+String(9+Math.floor(filled.minute/60)).padStart(2,'0')+':'+String(filled.minute%60).padStart(2,'0'):filled.type==='STOP_GAP_OPEN'||filled.type==='MARKET_OPEN'?' 開盤':'';
   message='模型已'+(side==='BUY'?'買入':'賣出')+time+' @ '+priceText(filled.price)+(result?.state==='hit'?'｜Yahoo '+result.minute.slice(0,5)+' 觸價':'');
   if(side==='BUY'&&!holding&&filled.price>0){
    const c=tr.cells[3];
    c.textContent=endHolding?.cost_status==='shadow_fills_reconciled'?priceText(endHolding.first_buy_price)+'（'+endHolding.first_buy_date.slice(5)+'）\n均成本 '+priceText(endHolding.cost_basis):'當日成交 '+priceText(filled.price);
   }
  }else if(active&&matches.length&&matches.every(o=>o.filled===false)){
   message='底層模型未成交'+(result?.state==='hit'?'｜Yahoo 已觸價':'');
  }else if(active&&side==='BUY'&&ledger){
   message='模型無買入紀錄'+(result?.state==='hit'?'｜Yahoo 已觸價':'');
  }else if(active&&side==='BUY'&&next){
   message=(endHolding?'收盤持有':'收盤未持有')+'｜逐筆成交待發布'+(result?.state==='hit'?'｜Yahoo '+result.minute.slice(0,5)+' 觸價':'');
  }
  if(!active&&side==='BUY')message='市場開關關閉，不建新倉';
  let stateCell=actionCell.querySelector('[data-live-state]');
  if(!stateCell){stateCell=document.createElement('small');stateCell.dataset.liveState='1';stateCell.style.cssText='display:block;white-space:normal;color:#52665c;line-height:1.4';actionCell.append(stateCell)}
  if(result?.quote?.official&&result.state==='missing'&&!filled)message+='｜分 K 不足，觸價時間未知';
  if(row.method==='HOLD'&&sameDay&&result?.quote&&!result.quote.official&&row.stop>0&&result.quote.price<=row.stop)message='現價低於停損，成交待核';
  if(row.method==='HOLD'&&result?.state==='pending')message='尚未開盤';
  stateCell.textContent=message+(stale?'（上次行情）':'');
 };
 let running=false;
 async function refreshQuotes(force=false){
  if(!valid()||running||document.hidden)return;
  running=true;button.disabled=true;let done=0;
  try{for(let i=0;i<rows.length;i+=3){
   if(!valid())break;
   await Promise.all(rows.slice(i,i+3).map(async(row,k)=>{
    const today=new Date(Date.now()+28800000).toISOString().slice(0,10);
    let result,stale=false;
    try{const data=await yahooBars(row.code,{force,date:plan.trade_date<=today?plan.trade_date:null});stale=data.stale;result=summarizeSession(data.bars,plan.trade_date,row.code,row.method,row.trigger)}
    catch{result=summarizeSession([],plan.trade_date,row.code,row.method,row.trigger)}
    if(!result.quote||result.quote.date!==plan.trade_date||result.quote.minute<'13:30:00'){
     const official=await officialClose(row.code,plan.trade_date);
     if(official)result={...result,quote:{...official,official:true}};
    }
    show(i+k,result,stale);
    done++;if(valid())status.textContent=' Yahoo '+done+'/'+rows.length+' 檔｜非券商成交';
   }));
  }}finally{running=false;if(valid()){button.disabled=false;const now=new Date(Date.now()+28800000).toISOString();if(now.slice(0,10)===plan.trade_date&&now.slice(11,16)>='09:00'&&now.slice(11,16)<'13:35')quoteTimer=setTimeout(()=>refreshQuotes(true),60000)}}
 }
 button.onclick=()=>{clearTimeout(quoteTimer);refreshQuotes(true)};
 if(rows.length)refreshQuotes();else button.disabled=true;
}
function renderSizedOrders(plan, closed, expired){
 clearTimeout(quoteTimer);
 el('sizedOrders').replaceChildren();
 if (closed && !expired) {
  txt('orderSizingStatus','核心買入 0 股、賣出 0 股。反轉買入 0 股、賣出 0 股。');
  return;
 }
 if(plan?.status==='checkpoint_plan_ready'&&plan.checkpoint_plan?.mode==='rebased_checkpoint_v1'){
  const q=plan.checkpoint_plan, capital=Number(el('capital').value);
  const methods={BUY_STOP_BREAKOUT:'突破買入',BUY_LIMIT_PULLBACK:'回踩買入',BUY_OPEN:'開盤買入',BUY_MOC:'尾盤買入',SELL_OPEN:'開盤賣出',SELL_LIMIT:'限價賣出',SELL_MOC:'尾盤賣出',HOLD:'續抱'};
  const existing=q.shadow_holdings.reduce((v,h)=>v+(h.sleeve==='core'?h.shadow_weight:0),0)*q.outer_opening_weight;
  const room=Math.max(0,q.gross_core_target_fraction-existing)*capital;
  const entryQueue=q.candidates.filter(o=>o.method.startsWith('BUY_'));
  const results=q.candidates.map(o=>{
   const buy=o.method.startsWith('BUY_'),sell=o.method.startsWith('SELL_');
   const ref=o.reference;
   const heldWeight=q.shadow_holdings.filter(h=>h.code===o.code).reduce((v,h)=>v+h.shadow_weight,0);
   const limit=buy&&q.gate_open?entryLimit({capital,remaining:room,price:ref,newFraction:q.new_entry_fraction,stockCap:q.outer_opening_weight*q.stockcap,existing:capital*q.outer_opening_weight*heldWeight,newEntry:o.category==='NEW_ENTRY'}):null;
   const shares=buy?(q.gate_open?limit?.shares??null:0):null;
   const hold=q.shadow_holdings.find(h=>h.code===o.code&&h.sleeve===o.sleeve);
   const modelShares=hold&&hold.mark>0?Math.floor(capital*q.outer_opening_weight*hold.shadow_weight/hold.mark):null;
   const costKnown=hold?.cost_status==='shadow_fills_reconciled'&&hold.cost_basis>0;
   const endHolding=forwardPlan?.signal_date===plan.trade_date?forwardPlan.checkpoint_plan?.shadow_holdings?.find(h=>h.code===o.code&&h.sleeve===o.sleeve):null;
   const fills=buy?matchingShadowFills(plan,o,'BUY'):[];
   const historicalCost=endHolding?.cost_status==='shadow_fills_reconciled'&&endHolding.first_buy_date===plan.trade_date?priceText(endHolding.first_buy_price)+'（'+endHolding.first_buy_date.slice(5)+'）\n均成本 '+priceText(endHolding.cost_basis):fills.length?'當日成交 '+priceText(fills[0].price):'—';
   const cost=hold?(costKnown?priceText(hold.first_buy_price)+'（'+hold.first_buy_date.slice(5)+'）\n均成本 '+priceText(hold.cost_basis):'成本尚未發布'):historicalCost;
   const pnl=costKnown&&hold.mark>0?signedPct(hold.mark*(1-.0044275)/hold.cost_basis-1):'—';
   const qty=buy?(shares===null?'待核':money(shares)+' 股上限'+(limit?'\n'+money(limit.cost)+' 元':'')):(modelShares===null?'—':money(modelShares)+' 股');
   const protection='停損 '+priceText(o.stop)+'\n停利 '+(o.take>0?priceText(o.take):'依策略')+'\nATR '+(o.atr_stop_active?'啟動 '+priceText(o.atr_stop):'未啟動');
   const action=buy?(q.gate_open?(methods[o.method]||o.method)+'候選':'不建新倉'):methods[o.method]||o.method;
   const priority=buy?(o.execution_priority??entryQueue.indexOf(o)+1):null;
   const rankLabel=Number.isInteger(o.signal_rank)&&o.signal_rank<999?'｜選股排名 '+o.signal_rank:'';
   return [(priority!==null?'順位 '+priority+rankLabel+'\n':'')+stockLabel(o.code)+(o.sleeve==='reversal'?'（反轉）':''),action,buy?priceText(o.trigger):'—',cost,pnl,qty,protection];
  });
  const buys=q.candidates.filter(o=>o.method.startsWith('BUY_')&&q.gate_open).length,sells=q.candidates.filter(o=>o.method.startsWith('SELL_')).length,holds=q.candidates.filter(o=>o.method==='HOLD').length;
  const confirmedLedger=completedShadowLedger(plan);
  const buyCount=confirmedLedger?new Set(confirmedLedger.filter(o=>o.date===plan.trade_date&&o.side==='BUY'&&o.filled).map(o=>o.code)).size:null;
  const historicalEnd=forwardPlan?.signal_date===plan.trade_date?forwardPlan.checkpoint_plan?.shadow_holdings?.length:null;
  txt('orderSizingStatus',(expired?'歷史計畫｜':'')+'續抱 '+holds+' 檔｜買入候選 '+buys+' 檔｜預定賣出 '+sells+' 檔。'+
   (buys?'本計畫可新增核心配置共 '+money(room)+' 元；候選額度不能全部同時使用。':'')+
   (buyCount!==null?' 當日模型買入 '+buyCount+' 檔。':historicalEnd!==null?' 當日收盤持有 '+historicalEnd+' 檔，逐筆成交待發布。':'')+
   ' 帳戶 '+money(capital)+' 元（模型試算，非券商庫存）。');
  table('sizedOrders',['標的／行情','今日動作','買入觸發價','首次買入／均成本','估算淨損益','股數','停損／停利'],results);
  if(buys){
   const instructions=document.createElement('p');instructions.className='sub';
   instructions.textContent='原引擎依執行順位逐檔分配共用額度：開盤達突破價以開盤價試算，未達則等盤中突破；無效行情、鎖漲停、未觸價或額度不足則跳過。各檔股數為獨立上限，不是同時掛單股數。注意：回測以整日高點核對觸價，再按順位配資，與即時觸價先後可能不同；尚未驗證等價的盤中委託流程。漲跌停嚴格成交修正與線上增量尚待一致性稽核。';
   el('sizedOrders').prepend(instructions);
  }
  const tab=el('sizedOrders').querySelector('table');
  tab.style.minWidth='650px';tab.style.width='100%';
  for(const tr of tab.rows)for(const cell of tr.cells){cell.style.whiteSpace='pre-line';cell.style.verticalAlign='top';cell.style.padding='8px 6px'}
  const detail=document.createElement('details'),summary=document.createElement('summary'),info=document.createElement('p');
  summary.textContent='配置與試算說明';info.className='sub';info.textContent='剩餘核心額度 '+money(room)+' 元；外層配置 '+pct(q.outer_opening_weight)+'，底層目標 '+pct(q.inner_target)+'，總資產核心目標 '+pct(q.gross_core_target_fraction)+'。候選股數為各檔獨立上限，不可全部同時成交。首次買入為 C31 底層實際模型成交價，均成本含買費，估算淨損益另扣賣出費稅；增量接續並非十年完整重播或券商成交。';
  detail.append(summary,info);el('sizedOrders').append(detail);
  attachPlanQuotes(plan,q.candidates,el('sizedOrders'),q.gate_open);
  return;
 }
 if (expired || plan?.status !== 'verified_sizing_inputs') {
  txt('orderSizingStatus','尚缺當期已核對的 C31 買賣候選、逐檔價格及帳戶快照，股數待確認。');
  return;
 }
 try {
  const rows=sizeC31Orders(plan);
  txt('orderSizingStatus','帳戶快照 '+plan.account.as_of+'｜淨值 '+money(plan.account.navCents/100)+' 元，可用現金 '+money(plan.account.cashCents/100)+' 元。買單按現有現金計算，成交仍依實際盤況。');
  table('sizedOrders',['部位','標的名稱／代號','方向','計算價格（元）','預計股數','含費用試算（元）','備註'],
   rows.map(o=>[o.sleeve==='core'?'核心':'反轉',stockLabel(o.code),o.side==='BUY'?'買入':'賣出',
    o.limitCents/100,o.shares,(o.netCents/100).toFixed(2),o.note]));
 } catch (error) {
  txt('orderSizingStatus','股數待確認｜'+error.message);
 }
}
function selectedIndex(){
 const i=data.daily.findIndex(d=>d.date===el('date').value);
 return i<0?data.daily.length-1:i;
}
function render(){
 const d=data.daily[index],latest=data.daily.at(-1).date;
 const p=archivedPlan||forwardPlan;
 const last=p?.breadth.at(-1);
 const closed=verifiedFlat(p);
 const day=el('date').value, continued=d.flatContinuation===true;
 txt('perfBasis',d.estimate?'原帳本及空手核對至 '+data.frozenThrough+'，其後至 '+day+' 為接續試算，尚未完成十年帳戶逐日對帳。':continued?day+' 已核對交易開關關閉，股票曝險與反轉貢獻均為零。累積策略淨值已接續至本日，市場代理指數'+(d.market?'已核對至 '+day:'仍截至 '+p.anchor)+'。':'完整績效帳本日期 '+d.date);
 txt('orderDay',d.estimate?'截至 '+day+'｜'+data.frozenThrough+' 後為底層模型重播，金額與股數按試算本金換算，非券商成交。':continued?day+' 核對結果：核心與反轉委託均為零。下表列出截至當日的歷史紀錄。':'');
 txt('planSide',p?.status==='checkpoint_plan_ready'?'增量接續版：底層反轉持股 '+p.checkpoint_plan.shadow_holdings.filter(h=>h.sleeve==='reversal').length+' 檔。'+(p.checkpoint_plan.reversal_watch?'反轉盤中觀察條件存在，非已成交。':'反轉依原引擎判斷。'):closed?p.trade_date+' 反轉部位維持空手，反轉買單 0 筆、賣單 0 筆。'+p.anchor+' 之後至 '+p.signal_date+' 的已核對交易日，反轉對組合報酬貢獻為 0%。':'反轉委託與績效待重播核對。');
 const basis=data.daily.filter(row=>!row.estimate);
 const without=basis.reduce((v,row)=>v*(1+row.daily_return-(sideContribution[row.date]??0)),1);
 txt('planSideHistory','截至 '+basis.at(-1).date+'，固定原配置逐日扣除反轉貢獻後，十年累積報酬從 '+pct(basis.at(-1).nav-1)+' 降至 '+pct(without-1)+'。反轉累積影響 '+((basis.at(-1).nav-without)*100).toFixed(2)+' 個百分點。');

 const today=new Date(Date.now()+8*3600e3).toISOString().slice(0,10);
 const expired=p&&(p.trade_date<today||Boolean(sharedPriceDay&&sharedPriceDay>p.signal_date));
 txt('status',expired&&!archivedPlan?'下一交易日計畫待重播｜以下僅供查閱 '+p.trade_date+' 歷史計畫':p?'訊號日 '+p.signal_date+' ｜ '+(p.status==='requires_full_replay'?'委託未產出 ':expired?'歷史計畫日 ':'計畫交易日 ')+p.trade_date:'尚無可核對的盤前計畫');
 renderSizedOrders(p,closed,expired);
 txt('flash',p&&sharedPriceDay>p.signal_date?'FinMind 行情已更新至 '+sharedPriceDay+'，等待 C31 策略重播。'+sourceMessage:sourceMessage);
 txt('plan',closed?(expired?'歷史計畫':'盤前計畫')+' '+p.trade_date+'｜維持空手，股票曝險 0%。買入 0 筆、賣出 0 筆。'+p.signal_date+' 收盤市場廣度 '+last.above+'／'+last.eligible+'（'+pct(last.above/last.eligible)+'）。原版市場開關的至少一項條件未通過。':p?.status==='checkpoint_plan_ready'?(expired?'歷史計畫 ':'盤前計畫 ')+p.trade_date+'｜'+(p.checkpoint_plan.gate_open?'允許策略持股':'停止新建倉')+'。':p?.status==='verified_sizing_inputs'&&!expired?'盤前委託試算 '+p.trade_date+'，請查看下方股數。':p?.status==='requires_full_replay'?'市場廣度 '+pct(last.above/last.eligible)+'。'+p.trade_date+' 的委託尚未產出。'+shadowReplayMessage(p):p?'委託待核對。':'尚未取得 C31 計畫。');
 if(p)table('gateDays',['訊號日期','高於 120 日指數均線','合格檔數','市場廣度','110 日乖離','40 日報酬','市場條件'],[...p.breadth].reverse().map(r=>[r.date,r.above,r.eligible,pct(r.above/r.eligible),Number.isFinite(r.heat110)?pct(r.heat110):null,Number.isFinite(r.momentum40)?pct(r.momentum40):null,p.gate_version===2?(potentialGate(r,p)?'通過，待核對底層空倉':'不通過'):'待補完整條件']));
 else el('gateDays').replaceChildren();
 txt('hold',continued?day+' 核心與反轉均空手。':d.date+' 底層核心 '+d.core_names+' 檔、反轉 '+d.side_names+' 檔。當日調整 '+pct(d.transfer)+'，開盤前配置 '+pct(d.weight_start)+'，收盤配置 '+pct(d.weight_end)+'。');
 const capital=Number(el('capital').value);
 const metrics=continued?[['股票曝險','0.00%'],['反轉貢獻','0.00%'],['核心與反轉委託','0 筆'],['當日交易開關','關']]:[['試算收盤淨資產',capital>0?money(d.nav*capital)+' 元':'—'],['外層目標配置',pct(d.target)],['外層收盤配置',pct(d.weight_end)],['當日交易開關',d.prior?'開':'關']];
 el('metrics').replaceChildren(...metrics.map(([name,value])=>{const box=document.createElement('div');box.className='metric';const label=document.createElement('label'),val=document.createElement('div');val.className='value';label.textContent=name;val.textContent=value;box.append(label,val);return box}));
 perf();orders();
}
async function refresh(){
 el('refresh').disabled=true;txt('loadError','');
 try{
 const r=await fetch(new URL('./history.bin',import.meta.url),{cache:'no-cache'});if(!r.ok)throw Error('歷史帳本 HTTP '+r.status);
 const h=await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json();
 if(h.model!=='C31'||h.daily.length!==2437||Math.abs(h.daily.at(-1).nav-61.82832602697845)>1e-10)throw Error('C31 帳本校驗失敗');
 forwardPlan=null;
 try{
  const response=await fetch(new URL('./forward.json',import.meta.url),{cache:'no-store'});
  if(response.ok){
   const p=await response.json();
   if(p.model==='C31'&&p.anchor===h.daily.at(-1).date&&p.breadth?.at(-1)?.date===p.signal_date&&p.trade_date>p.signal_date)forwardPlan=p;
  }
 }catch{}
 const prev=el('date').value;
 archivedPlan=null;
 const planControls=document.getElementById('c31PlanHistory')||document.createElement('div');
 planControls.id='c31PlanHistory';
 const back=document.createElement('button');const previousDay=forwardPlan?.signal_date>='2026-12-02'?forwardPlan.signal_date:'2026-12-02';back.textContent='查看 '+previousDay.slice(5)+' 當日盤前計畫';back.onclick=async()=>{try{const r=await fetch(new URL('./plans/'+previousDay+'.json',import.meta.url),{cache:'no-store'});if(!r.ok)throw Error('尚未產出');const p=await r.json();if(p.model!=='C31'||p.trade_date!==previousDay)throw Error('日期不符');archivedPlan=p;render()}catch(e){txt('loadError','當日歷史計畫：'+e.message)}};
 const latest=document.createElement('button');latest.textContent='回到最新盤前計畫';latest.onclick=()=>{archivedPlan=null;render()};
 planControls.replaceChildren(back,latest);el('plan').after(planControls);
 const viewingHistory=prev && prev!==data?.daily.at(-1)?.date;
 data=extendFlatHistory(h,forwardPlan);if(verifiedBreadth(forwardPlan))data=appendReplay(data,forwardPlan);const dates=data.daily.map(d=>d.date);options('date',[...dates].reverse());if(viewingHistory && dates.includes(prev))el('date').value=prev;index=selectedIndex();render();
 table('rulesTable',['組別','指標','反號','連續天數','啟動門檻','解除門檻','配置'],h.rules.map((r,i)=>[i<2?'85%':'15%',featureNames[r.feature],r.sign?'是':'否',r.confirm,r.enter,r.recover,pct(r.weight)]));
 const [official]=await Promise.allSettled([fetch('/api/c30/latest',{cache:'no-store',signal:AbortSignal.timeout(65000)}).then(r=>r.json()),refreshSharedData(),loadTradeDetails().then(orders)]);
 const m=official.value;quoteDate=m?.as_of;
 const otcError=m?.errors?.find(error=>error.market==='TPEx')?.error;
 const otcDate=m?.markets?.tpex?.date;
 sourceMessage='交易所直連｜上市 '+(m?.markets?.twse?.date||'暫未取得')+' ｜ 上櫃 '+
  (otcDate||'暫未取得'+(otcError?'（'+otcError+'）':''));
 render();
 }catch(e){txt('loadError','更新失敗：'+e.message)}finally{el('refresh').disabled=false}
}
const progress=msg=>txt('progress',msg);
for(const id of ['sync','download'])el(id).onclick=async()=>{el(id).disabled=true;try{if(id==='sync'){await updateC30A56Free(c30FreeToken(),progress);await refresh()}else await exportC30A56AllArchived({progress})}catch(e){progress(e.message)}finally{el(id).disabled=false}};
el('stop').onclick=stopC30FreeSync;
el('strategy').onchange=()=>{
 const selected=el('strategy').value;
 const url=new URL(location.href);
 url.searchParams.set('strategy',selected);
 localStorage.setItem('r1494a-strategy',selected);
 location.assign(url);
};
for(const id of ['c26-token-save','c26-token-clear'])el(id)?.addEventListener('click',refreshSharedData);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshSharedData()});
el('refresh').onclick=async()=>{
 await refresh();
 if(sharedPriceDay&&forwardPlan&&sharedPriceDay>forwardPlan.signal_date){
  try{
   const response=await fetch('/api/c26/a56/refresh',{method:'POST',signal:AbortSignal.timeout(10000)});
   if(!response.ok)throw Error();
   const job=await response.json();
   txt('status',el('status').textContent+(['queued','running'].includes(job.state)?'｜共用重播已排程，待 C31 驗證':'｜等待下一輪共用重播'));
  }catch{txt('loadError','無法確認共用重播排程，保留歷史計畫。')}
 }
};el('date').onchange=()=>{index=selectedIndex();visible=100;render()};
el('capital').value=localStorage.getItem('c31-capital')||'3000000';
el('capital').onchange=()=>{if(el('capital').valueAsNumber>0)localStorage.setItem('c31-capital',el('capital').value);if(data)render()};
el('year').onchange=perf;el('more').onclick=()=>{visible+=200;orders()};
el('stock').oninput=el('filter').onchange=el('tradeMonth').onchange=()=>{visible=100;if(data)orders()};
el('csv').onclick=()=>{if(!data)return;const rows=[labels,...tradeRows()];const link=document.createElement('a');link.href=URL.createObjectURL(new Blob(['\ufeff'+rows.map(r=>r.map(c=>'"'+String(c??'').replaceAll('"','""')+'"').join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));link.download='C31_'+el('date').value+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000)};
for(const b of document.querySelectorAll('[data-tab]'))b.onclick=()=>{document.querySelectorAll('nav button,.tab').forEach(x=>x.classList.remove('active'));el('historyControls').hidden=!['orders','performance'].includes(b.dataset.tab);b.classList.add('active');el(b.dataset.tab).classList.add('active')};
refresh();setInterval(()=>{if(!document.hidden&&!el('refresh').disabled)refresh()},600000);
