import {c30FreeStatus} from '../c30/free-sync.mjs';

import {evaluatePreopen} from './preopen.mjs';

const main = document.querySelector('main.wrap');
const hero = document.getElementById('strategy').closest('.row');
const devicePanel = document.getElementById('c26-device-token-panel');
const tokenPanel = document.getElementById('finmind-device-panel');
const section = document.createElement('section');
main.replaceChildren(hero, section);
document.title = 'Guard 10-B｜策略監控台';
document.querySelector('.brand b').textContent = 'Guard 10-B';
hero.querySelector('h1').textContent = 'Guard 10-B';
hero.querySelector('.eyebrow').textContent = 'C31 Alpha & Capital V1';
hero.querySelector('#heroDescription').textContent = '每筆反彈配置前日內層淨值的 12.5%，資金交接最多 10 個交易日。';
hero.querySelector('#strategy').value = 'GuardB';
section.innerHTML = `
<nav id="guardNav"><button class="active" data-guard="guardPlan">持股與隔日計畫</button><button data-guard="guardPerformance">歷史模擬績效</button><button data-guard="guardOrders">交易與未成交</button><button data-guard="guardRules">規則與資料</button></nav>
<section id="guardPlan" class="tab active"><div class="panel"><h2 id="guardPlanTitle">持股與隔日計畫</h2><p id="guardSignals">讀取盤前訊號中…</p><p>Guard B 獨立正式委託尚未通過驗證。下方為12/4截止的條件式重播，非券商成交；每日核對狀態另列。</p><p id="guardFeed" aria-live="polite"></p></div></section>
<section id="guardPerformance" class="tab"><div class="panel"><h2>歷史模擬績效</h2><p>封存期間 2016/11/21 至 2026/11/20，含交易成本。淨值以期初 1 計算。</p>
<label>日內路徑 <select id="guardRoute"><option>OHLC</option><option>OLHC</option></select></label>
<label>交易日 <select id="guardDate"></select></label> <a id="guardDownload" download>下載此路徑完整帳本 CSV</a>
<p id="guardSummary" aria-live="polite"></p><p id="guardDay"></p><h3>年度績效</h3><div class="scroll"><table><thead><tr><th>年度</th><th>報酬</th><th>年末淨值</th></tr></thead><tbody id="guardYears"></tbody></table></div><h3>每月績效</h3><label>年度 <select id="guardYear"></select></label><div class="scroll"><table><thead><tr><th>月份</th><th>報酬</th><th>月末淨值</th></tr></thead><tbody id="guardMonths"></tbody></table></div></div></section>
<section id="guardOrders" class="tab"><div class="panel"><h2>交易與未成交</h2><p>Guard B 的完整整戶逐筆委託及未成交資料尚未重建。封存研究只對部分反彈事件重建買單，無法將 C31 的逐筆委託視為 Guard B 的交易紀錄。</p></div></section>
<section id="guardRules" class="tab"><div class="panel"><h2>規則與資料</h2><p>反彈條件式重建買單每筆配置前日內層淨值 12.5%。原反彈持倉時資金交接目標下限 100%，最多延續 10 個交易日，使用前三日市場報酬確認，Guard 06 過熱轉弱上限優先。</p><p>共用 C31 的 FinMind 行情資料與原 Ratio175 重播。Guard B 歷史帳本截至 2026/11/20。期末後尚需逐筆持股與資金對帳，盤前頁只顯示已核對條件。</p><p id="guardSource"></p></div></section>`;
if (tokenPanel) section.append(tokenPanel);
if (devicePanel) section.append(devicePanel);
const el = id => document.getElementById(id);
document.querySelectorAll('#guardNav button').forEach(button => button.onclick = () => {
 document.querySelectorAll('#guardNav button, section.tab').forEach(node => node.classList.remove('active'));
 button.classList.add('active');
 el(button.dataset.guard).classList.add('active');
});
const pct = value => (100 * value).toFixed(2) + '%';
let rows = [], generation = 0;
function renderPeriods() {
 const annual = new Map(), monthly = new Map();
 for (const row of rows) {
  annual.set(row.date.slice(0,4),row);
  monthly.set(row.date.slice(0,7),row);
 }
 function fill(id,entries) {
  let previous = 1;
  el(id).replaceChildren(...entries.map(([period,row]) => {
   const tr = document.createElement('tr');
   for (const value of [period,pct(Number(row.nav)/previous-1),Number(row.nav).toFixed(4)]) {
    const td = document.createElement('td'); td.textContent = value; tr.append(td);
   }
   previous = Number(row.nav); return tr;
  }));
 }
 fill('guardYears',[...annual]);
 el('guardYear').replaceChildren(...[...annual.keys()].reverse().map(y => new Option(y,y)));
 el('guardYear').onchange = () => {
  const year = el('guardYear').value;
  const first = rows.findIndex(row => row.date.startsWith(year));
  let previous = first ? Number(rows[first-1].nav) : 1;
  el('guardMonths').replaceChildren(...[...monthly].filter(([month])=>month.startsWith(year)).map(([month,row]) => {
   const tr = document.createElement('tr');
   for(const value of [month,pct(Number(row.nav)/previous-1),Number(row.nav).toFixed(4)]) {
    const td = document.createElement('td');td.textContent=value;tr.append(td);
   }
   previous=Number(row.nav);return tr;
  }));
 };
 el('guardYear').onchange();
}
function showDay() {
 const r = rows[el('guardDate').value];
 el('guardDay').textContent = r ? `${r.date}｜淨值 ${Number(r.nav).toFixed(4)}｜回撤 ${pct(r.dd)}｜收盤曝險 ${pct(r.exposure)}｜外層配置目標 ${pct(r.target)}` : '';
}
async function ledger() {
 const id = ++generation;
 const url = new URL(el('guardRoute').value + '.csv', import.meta.url);
 el('guardDownload').href = url;
 rows = [];
 el('guardDate').replaceChildren();
 showDay();
 el('guardSummary').textContent = '讀取帳本中…';
 try {
  const response = await fetch(url);
  if (!response.ok) throw Error();
  const [header,...lines] = (await response.text()).trim().split(/\r?\n/);
  if (id !== generation) return;
  const keys = header.split(',');
  const data = lines.map(line => Object.fromEntries(line.split(',').map((v,i)=>[keys[i],v])));
  if (data.length !== 2437 || data.at(-1).date !== '2026-11-20') throw Error();
  rows = data;
  renderPeriods();
  const dates = rows.map((row, i) => new Option(row.date, String(i))).reverse();
  el('guardDate').replaceChildren(...dates);
  el('guardSummary').textContent = '全期報酬 '+pct(rows.at(-1).nav / rows[0].nav - 1)+'｜最大回撤 '+pct(Math.min(...rows.map(r=>Number(r.dd))));
  showDay();
 } catch { if(id === generation) el('guardSummary').textContent = '此路徑帳本讀取失敗，請重新讀取。'; }
}
async function feed() {
 try {
  const s = await c30FreeStatus();
  el('guardFeed').textContent = s.needs_token ? '共用 FinMind 行情庫需要裝置 Token。' : '共用 FinMind 行情庫｜最新日 K '+(s.latest_price_date || '尚無日期');
  el('guardSource').textContent = el('guardFeed').textContent;
 } catch { el('guardFeed').textContent = '共用 FinMind 行情庫暫時無法讀取。'; el('guardSource').textContent = el('guardFeed').textContent; }
}
el('guardRoute').onchange = ledger;
el('guardDate').onchange = showDay;
async function preopen() {
 try {
  const response = await fetch(new URL('../c31/forward.json',import.meta.url),{cache:'no-store'});
  if (!response.ok) throw Error('共用訊號讀取失敗');
  const p = evaluatePreopen(await response.json());
  el('guardPlanTitle').textContent = p.trade+' 盤前條件｜部分已核對';
  el('guardSignals').textContent = [
   '訊號日 '+p.signal,
   '原核心開關'+(p.gate?'開啟':'關閉')+'，底層新增買進候選 '+p.baseEntries+' 檔',
   '原反彈監看'+(p.reversalWatch?'啟動':'未啟動'),
   'Guard B 的 100% 資金交接下限'+(p.floor?'啟動':'未啟動'),
   '新復甦'+(p.signalGate?'訊號日核心開關已開，無新增訊號':'需比對個股廣度及事件間隔')
  ].join('。')+'。';
 } catch {
  el('guardPlanTitle').textContent = '持股與隔日計畫';
  el('guardSignals').textContent = '共用盤前重播未就緒，無法確認訊號日期及交接狀態。';
 }
}
el('refresh').onclick = () => Promise.all([ledger(),feed(),preopen(),guardAutoCheck()]);
for (const id of ['c26-token-save','c26-token-clear']) el(id)?.addEventListener('click',feed);
el('strategy').onchange = () => {
 const selected = el('strategy').value;
 localStorage.setItem('r1494a-strategy',selected);
 const url = new URL(location.href);
 url.searchParams.set('strategy',selected);
 location.assign(url);
};

// Guard B frozen forward-audit snapshot, signal 2026-12-04, session 2026-12-07.
// Reference: C31_GuardB_20261207_Forward_Audit.zip (conditional replay, not orders).
// No live broker execution. Historical ledger remains separate.
const auditDates=['2026-11-23','2026-11-24','2026-11-25','2026-11-26','2026-11-27','2026-11-30','2026-12-01','2026-12-02','2026-12-03','2026-12-04'];
const auditHoldings=[
 ['2355','敬鵬','核心','2026-12-02',74.2,73.6,63.5,1008.941799,1008.938270,.022565,.022869,-.013886],
 ['1476','儒鴻','核心','2026-12-02',392,375.5,335.5,190.944240,190.943572,.021787,.022081,-.047692],
 ['5457','宣德','核心','2026-12-02',30.25,30.75,25.9,668.749151,668.746812,.006249,.006333,.010586],
 ['3532','台勝科','新復甦','2026-11-27',181,205,164,2482.643871,2482.643871,.154650,.156740,.125975],
 ['2492','華新科','新復甦','2026-11-27',214,261,194,2099.806265,2099.806265,.166534,.168784,.212495],
 ['6173','信昌電','新復甦','2026-11-27',150,181.5,136,2995.723605,2995.723605,.165220,.167452,.202926],
 ['3189','景碩','新復甦','2026-11-27',525,577,475.5,855.921030,855.921030,.150070,0,.092622]
];
// Each daily row: NAV, drawdown, effective exposure, target, outer cash, estimated total cash, count.
const auditDaily={
 'OHLC:frozen_spec':[
 [106.46883521,-.00873241,0,.2,42.59608983,106.46883521,0],[106.46883521,-.00873241,0,.2,63.88985687,106.46883521,0],[106.46883521,-.00873241,0,.15,85.18362391,106.46883521,0],[106.46883521,-.00873241,0,.15,85.18362391,106.46883521,0],[105.50013752,-.01775138,.59632722,.15,21.30232278,42.58753408,4],[111.65140006,0,.61856695,.15,21.30232278,42.58753408,4],[117.10414758,0,.63632771,.15,21.30232278,42.58753408,4],[116.83059559,-.00233597,.68717353,.15,21.30232278,36.54770330,7],[121.85094033,0,.70006220,.15,21.30232278,36.54770330,7],[116.79338544,-.04150608,.68707386,.15,21.30232278,36.54770330,7]],
 'OHLC:max500_sensitivity':[
 [106.46883521,-.00873241,0,.2,42.59608983,106.46883521,0],[106.46883521,-.00873241,0,.2,63.88985687,106.46883521,0],[106.46883521,-.00873241,0,.15,85.18362391,106.46883521,0],[106.46883521,-.00873241,0,.15,85.18362391,106.46883521,0],[105.43177374,-.01838787,.44459002,.15,37.27264806,58.55785936,3],[110.03384473,0,.46781956,.15,37.27264806,58.55785936,3],[114.63605571,0,.48918463,.15,37.27264806,58.55785936,3],[115.18266396,0,.54404572,.15,37.27264806,52.51802858,6],[118.98795649,0,.55862736,.15,37.27264806,52.51802858,6],[115.23658272,-.03152734,.54425906,.15,37.27264806,52.51802858,6]],
 'OLHC:frozen_spec':[
 [106.35168033,-.00827199,0,.2,42.54929281,106.35168033,0],[106.35168033,-.00827199,0,.2,63.81962888,106.35168033,0],[106.35168033,-.00827199,0,.15,85.08996495,106.35168033,0],[106.35168033,-.00827199,0,.15,85.08996495,106.35168033,0],[105.38404857,-.01729515,.59632722,.15,21.27895674,42.54067213,4],[111.52854246,0,.61856695,.15,21.27895674,42.54067213,4],[116.97528995,0,.63632771,.15,21.27895674,42.54067213,4],[116.70203951,-.00233597,.68717335,.15,21.27895674,36.50750848,7],[121.71685930,0,.70006202,.15,21.27895674,36.50750848,7],[116.66487021,-.04150607,.68707368,.15,21.27895674,36.50750848,7]],
 'OLHC:max500_sensitivity':[
 [106.35168033,-.00827199,0,.2,42.54929281,106.35168033,0],[106.35168033,-.00827199,0,.2,63.81962888,106.35168033,0],[106.35168033,-.00827199,0,.15,85.08996495,106.35168033,0],[106.35168033,-.00827199,0,.15,85.08996495,106.35168033,0],[105.31576002,-.01793194,.44459002,.15,37.23170880,58.49342418,3],[109.91276704,0,.46781956,.15,37.23170880,58.49342418,3],[114.50991389,0,.48918463,.15,37.23170880,58.49342418,3],[115.05592121,0,.54404554,.15,37.23170880,52.46026053,6],[118.85702580,0,.55862718,.15,37.23170880,52.46026053,6],[115.10978055,-.03152733,.54425888,.15,37.23170880,52.46026053,6]]
};
const auditPanel=(id,html)=>{ const box=document.createElement('div');box.className='panel';box.innerHTML=html;el(id).append(box); };
const auditTable=(id,heads,data)=>{
 const table=el(id); const head=document.createElement('thead'),hr=document.createElement('tr');head.append(hr);
 for(const h of heads){const th=document.createElement('th');th.textContent=h;hr.append(th);}
 const body=document.createElement('tbody');for(const row of data){const tr=document.createElement('tr');for(const value of row){const td=document.createElement('td');td.textContent=String(value??'—');tr.append(td);}body.append(tr);}
 table.replaceChildren(head,body);
};
auditPanel('guardPlan','<h2>2026/12/07 盤前｜接續重播（非正式委託）</h2><p><strong>資料截止 2026/12/04；這是固定稽核快照，不會隨共用行情更新自動變成最新交易單。</strong></p><label>日內路徑 <select id="auditRoute"><option>OLHC</option><option>OHLC</option></select></label> <label>研究情境 <select id="auditMode"><option value="frozen_spec">原封存規則</option><option value="max500_sensitivity">500元上限（敏感度）</option></select></label><p id="auditSummary"></p><p>核心開關開啟；共用新增核心候選0檔；原反彈未啟動；新復甦無新增訊號；Guard 06上限及Guard 10交接下限未啟動。</p><div class="scroll"><table id="auditHoldTable"></table></div><p>股數僅為11/20淨值重設300萬元的理論小數等效股數，不是券商股數。核心另有提前風控；復甦另有市場失敗或15交易日退出。跌停不保證成交；停利未設定固定價格，依策略退出。</p><button id="auditHoldDownload">下載此情境持股 CSV</button>');
auditPanel('guardOrders','<h2>11/23～12/4 接續模擬逐筆紀錄</h2><p id="auditOrderTitle"></p><p>模擬開盤成交，未核實精確時間、官方漲跌停與歷史股期資格；非券商實際成交。長榮航12/2觸發48.15，分K最高48.00，確認未觸價。其他四個觸價候選未見共用發單紀錄，名額與排名仍待核對。</p><div class="scroll"><table id="auditOrderTable"></table></div><button id="auditOrderDownload">下載此情境逐筆 CSV</button>');
auditPanel('guardPerformance','<h2>11/23～12/4 接續模擬帳本（與十年封存分開）</h2><p id="auditDailyTitle"></p><div class="scroll"><table id="auditDailyTable"></table></div><button id="auditDailyDownload">下載此情境逐日 CSV</button>');
auditPanel('guardRules','<h2>12/7 接續重播待核實項目</h2><p>34組分K已完成OHLC及核心雙路徑重播核對；80組官方參考價與漲跌停、9個交易日歷史股期資格、獨立核心觸發價與完整發單規則、原反彈監看、實盤現金持股及整戶實際股數。資料日期更新不等於交易帳本已重播。</p><p>來源：C31_GuardB_20261207_Forward_Audit.zip；共用C31 checkpoint（blob 047a3b2a81f2c14a53134fb4388444494e822bd8）。兩路徑均未額外模擬賣出。500元情境僅拒絕景碩，不遞補，也未重新驗證十年績效。</p>');
function auditDownload(kind,heads,data){
 const escapeCSV=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
 const content='\uFEFF'+[heads,...data].map(row=>row.map(escapeCSV).join(',')).join('\r\n');
 const url=URL.createObjectURL(new Blob([content],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='GuardB_20261207_'+el('auditRoute').value+'_'+el('auditMode').value+'_'+kind+'_CONDITIONAL.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function renderAudit(){
 const route=el('auditRoute').value, mode=el('auditMode').value, cap=mode==='max500_sensitivity', rows=auditDaily[route+':'+mode], last=rows.at(-1), qty=route==='OHLC'?7:8;
 const modeLabel=cap?'500元上限敏感度':'原封存規則';
 const label=route+'｜'+modeLabel+'｜條件式模擬，非正式委託';
 el('auditSummary').textContent=label+'｜持股 '+last[6]+' 檔｜接續報酬 '+pct(last[0]/rows[0][0]-1)+'｜持股曝險 '+pct(last[2])+'｜估計未形成股票部位 '+pct(last[5]/last[0])+'｜外層現金 '+pct(last[4]/last[0]);
 el('auditOrderTitle').textContent=label;el('auditDailyTitle').textContent=label;
 const hheads=['股票','策略','買入日','買入價','12/4收盤','基礎停損','等效股數(非券商)','權重','淨浮動報酬','12/7條件'];
 const hdata=auditHoldings.filter(h=>!cap||h[0]!=='3189').map(h=>[h[0]+' '+h[1],h[2],h[3],h[4],h[5],h[6],h[qty].toFixed(2),pct(h[cap?10:9]),pct(h[11]),'條件式續抱／風控仍有效']);
 const oheads=['日期','股票','策略','狀態','價格','等效股數(非券商)','原因'];
 const odata=auditHoldings.map(h=>[h[3],h[0]+' '+h[1],h[2],cap&&h[0]==='3189'?'未成交':'模擬買入',h[4],cap&&h[0]==='3189'?'0':h[qty].toFixed(2),cap&&h[0]==='3189'?'超過500元（敏感度）':h[2]==='核心'?'共用核心開盤來源重播':'封存復甦開盤規則']);
 odata.push(['2026-12-02','2618 長榮航','核心','未成交','—','0','原始觸發48.15；分K最高48.00，確認未觸價']);odata.sort((a,b)=>a[0].localeCompare(b[0])||a[1].localeCompare(b[1]));
 const dheads=['日期','淨值','回撤','收盤曝險','外層目標','外層現金(淨值單位)','估計總現金(淨值單位)','持股數'];
 const ddata=rows.map((r,i)=>[auditDates[i],r[0].toFixed(8),pct(r[1]),pct(r[2]),pct(r[3]),r[4].toFixed(8),r[5].toFixed(8),r[6]]);
 for(const [id,heads,data,btn,kind] of [['auditHoldTable',hheads,hdata,'auditHoldDownload','holdings'],['auditOrderTable',oheads,odata,'auditOrderDownload','orders'],['auditDailyTable',dheads,ddata,'auditDailyDownload','daily']]){
  auditTable(id,heads,data);el(btn).onclick=()=>auditDownload(kind,heads,data);
 }
}
el('auditRoute').onchange=renderAudit;el('auditMode').onchange=renderAudit;renderAudit();

auditPanel('guardPlan','<h2>每日自動接續核對</h2><p id="guardAutoStatus" aria-live="polite">正在核對共用行情與獨立帳本日期；未核實前禁止當成正式委託。</p><p id="guardAutoDates"></p><p id="guardAutoIssues"></p><p id="guardMinuteStatus"></p><a href="/c30/stop-audit/?v=guardb20261207">補資料工具</a> · <a id="guardAutoDownload" download>下載自動核對報告 JSON</a>');
auditPanel('guardOrders','<h2>12/2 原始核心候選觸價稽核</h2><p>八檔候選不等於八筆實際委託。無來源委託者不可視為已成交。</p><div class="scroll"><table id="guardCandidateAudit"></table></div>');
const guardIssueNames={
 invalid_checkpoint:'接續點格式異常',invalid_market_calendar:'交易日曆異常',private_market_cache_not_verified:'私有行情快取尚未驗證',
 invalid_market_sessions:'交易日順序或完整性異常',checkpoint_sessions_mismatch:'接續區間交易日不一致',guard_checkpoint_not_current:'Guard B帳本尚未追上行情',
 shared_source_not_current:'共用核心訊號尚未追上行情',shared_source_replay_not_verified:'共用重播驗證未通過',
 minute_audit_not_matched:'分K稽核不一致',archived_trigger_source_missing:'原始觸發價來源缺失',candidate_source_changed_or_mismatch:'候選或委託來源變更',
 candidate_priority_not_reconciled:'觸價但未見委託的候選尚需確認順位與名額',official_limit_prices_missing:'官方參考價與漲跌停未補齊',
 historical_futures_eligibility_missing:'歷史股期資格未補齊',locked_pool_futures_observation_missing:'封存股池股期觀測未齊',dynamic_universe_not_revalidated:'全市場動態股池尚未重驗',independent_guard_engine_missing:'獨立Guard B完整引擎尚未完成',physical_account_not_reconciled:'實際整戶股數與資金尚未對帳'};
let guardAutoGeneration=0;
async function guardAutoCheck(){
 const gen=++guardAutoGeneration;
 el('guardAutoStatus').textContent='核對中｜未驗證為正式委託';
 const reportUrl=new URL('./continuation-status.json',import.meta.url);
 el('guardAutoDownload').href=reportUrl;
 try{
  const read=async url=>{const r=await fetch(url,{cache:'no-store'});if(!r.ok)throw Error('HTTP '+r.status);return r.json()};
  const [report,coverage]=await Promise.all([read(reportUrl),read(new URL('../c26/data/forward-status.json',import.meta.url))]);
  if(gen!==guardAutoGeneration)return;
  if(report.model!=='Guard10-B'||report.execution_ready!==false||report.orders_published!==false||!Array.isArray(report.issues)||!Array.isArray(report.candidate_checks))throw Error('報告格式不符');
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const stale=coverage.full_market_last_verified!==report.guard_checkpoint_as_of||coverage.next_exchange_trade_date!==report.guard_checkpoint_trade_date||today>report.guard_checkpoint_trade_date;
  el('guardAutoStatus').textContent=stale?'帳本落後或盤前快照已過期｜禁止當成最新策略':'條件式接續已稽核｜正式委託仍未通過';
  el('guardAutoDates').textContent='共用行情 '+coverage.full_market_last_verified+'｜下一交易日 '+coverage.next_exchange_trade_date+'｜Guard B條件式帳本 '+report.guard_checkpoint_as_of+'｜歷史正式封存至2026-11-20';
  el('guardAutoIssues').textContent='尚待核對：'+report.issues.map(x=>guardIssueNames[x]||x).join('、')+(report.missing_replay_sessions?.length?'；待重播 '+report.missing_replay_sessions.join('、'):'')+(coverage.full_market_last_verified!==report.market_as_of?'；核對報告尚未同步至最新行情':'');
  el('guardMinuteStatus').textContent='補件分K '+report.minute_audit.ohlc_match+'/'+report.minute_audit.sessions+' 組 OHLC一致｜'+report.minute_audit.bars+' 根｜基礎停損觸發 '+report.minute_audit.base_stop_hits+' 組｜官方價格缺 '+report.missing_official_limit_pairs+' 組、封存233檔股期觀測 '+(report.futures_observation_audit?.complete_observation_days??0)+'/10 日；動態股池仍需另驗。';
  auditTable('guardCandidateAudit',['代碼','原始觸發價','觸價','分K證據','共用來源','觸發價與來源核對'],report.candidate_checks.map(x=>[x.code,x.trigger,x.price_touched?'是':'否',x.minute_evidence?'已取得':'未取得',x.source_status==='BUY_OPEN'?'模擬開盤買入':x.source_status==='NOT_FILLED'?'未觸價':report.priority_reconciliation?.pass&&report.priority_reconciliation.rows.some(y=>y.code===x.code&&y.reason==='below_minimum_notional')?'原公式重建：低於最低委託金額':'未見委託紀錄',x.trigger_ok&&x.source_ok?'一致':'待核對']));
 }catch(e){
  if(gen!==guardAutoGeneration)return;
  el('guardAutoStatus').textContent='自動核對報告無法讀取｜禁止當成最新正式策略';
  el('guardAutoDates').textContent='舊12/7條件式快照只供歷史查閱。';
  el('guardAutoIssues').textContent='';el('guardMinuteStatus').textContent='';
  el('guardCandidateAudit').replaceChildren();
 }
}
auditPanel('guardOrders','<h2>整數股模擬帳本（非券商委託）</h2><p id="guardIntegerStatus">讀取中</p><a id="guardIntegerDownload" download="guard-b-integer-model-ledger.json">下載整數股帳本 JSON</a><div class="scroll"><table id="guardIntegerTable"></table></div>');
async function guardIntegerCheck(){
 const url=new URL('./integer-model-ledger.json',import.meta.url);
 el('guardIntegerDownload').href=url;
 try{
  const r=await fetch(url,{cache:'no-store'});if(!r.ok)throw Error('HTTP '+r.status);
  const a=await r.json();if(a.scope!=='conditional_integer_paper_model'||a.execution_ready!==false)throw Error('格式');
  el('guardIntegerStatus').textContent='截至 '+a.as_of+' 的歷史條件式模擬；300萬元起算，不是實際券商帳戶，不能自動接續為新訊號。';
  auditTable('guardIntegerTable',['規則','日期','股數檔數','現金','持股市值','總資產'],a.models.flatMap(m=>m.daily.map(d=>[m.mode==='frozen_spec'?'封存規則':'500元敏感度',d.date,d.holdings.length,...[d.cash,d.stock_value,d.nav].map(v=>Math.round(v).toLocaleString('zh-TW'))])));
 }catch(e){el('guardIntegerStatus').textContent='帳本尚未發布或無法讀取；不得推定交易狀態。';}
}
guardAutoCheck();
guardIntegerCheck();

ledger();
feed();
preopen();
