import {c30FreeStatus} from '../c30/free-sync.mjs';
import {yahooBars,summarizeSession,officialClose} from '../c30/plan-live.mjs?v=20261203-json2';

import {evaluatePreopen} from './preopen.mjs';
import {buildNextSession} from './next-session.mjs';
import {buildOriginalSourceView} from './original-source-view.mjs?v=20261212-3';
import {referenceReversalSizing,originalOpeningReference} from './reference-sizing.mjs?v=20261212-2';
import {observeOriginalMinute} from './original-minute-observation.mjs?v=20261212-2';
import {currentIntegrity} from './current-integrity.mjs';
import {paperIntegrity} from './paper-integrity.mjs?v=20261209';
import {observeBlockedPaper} from './paper-daily.mjs?v=20261211-partial';
import {openingProtection} from './core-opening-risk.mjs';
import {buildBlockedSnapshot} from './blocked-snapshot.mjs?v=20261208-1';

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
hero.querySelector('#heroDescription').textContent = '每日盤前計畫、持股與停損';
hero.querySelector('#strategy').value = 'GuardB';
section.innerHTML = `
<nav id="guardNav"><button class="active" data-guard="guardPlan">持股與隔日計畫</button><button data-guard="guardPerformance">歷史模擬績效</button><button data-guard="guardOrders">交易與未成交</button><button data-guard="guardLedger">每日帳本</button><button data-guard="guardRules">規則與資料</button></nav>
<section id="guardPlan" class="tab active"><div class="panel" id="guardActionPanel"><h3>獨立整數股執行模型（非原始等效帳本）</h3><h2 id="guardActionTitle">今日買賣動作｜尚未核對</h2><p id="guardActionStatus" aria-live="polite">讀取中…</p><p id="guardActionCash"></p><div id="guardActionKpis"></div><div class="row" style="margin:10px 0"><button id="guardQuoteRefresh">更新現價／觸價</button><small id="guardQuoteStatus"></small></div><h3 style="margin:12px 0 6px">今天怎麼操作｜條件觸發才交易</h3><p style="font-size:12px">股數與淨損益以模型持股估算，非券商成交。損益依現價扣除買賣費稅；行情不足時標示昨收估算。核心進階風控尚未核對時，不可把基礎觀察價當成唯一停損單。</p><div class="scroll"><table id="guardQuickTable"></table></div><details style="margin-top:12px"><summary>展開原始持股、成本、風控與停利明細</summary><div class="scroll"><table id="guardActionTable"></table></div></details><details id="guardOriginalCompare" hidden style="margin-top:12px"><summary>原始 Guard B 與網頁整數帳本差異</summary><p id="guardOriginalCompareNote"></p><div class="scroll"><table id="guardOriginalCompareTable"></table></div></details><details id="guardActionDetails"><summary>盤中風控條件與模型限制</summary><p id="guardActionNote"></p><a id="guardActionDownload" download>下載條件動作 JSON</a></details></div><details class="panel" id="guardSharedResearch"><summary>共用訊號與研究稽核（展開查看）</summary><h2 id="guardPlanTitle">持股與隔日計畫</h2><p id="guardSignals">讀取盤前訊號中…</p><p>原規則每日重播與下一交易日條件計畫；等效股數非券商成交，正式委託驗證狀態另列。</p><p id="guardFeed" aria-live="polite"></p></details></section>
<section id="guardPerformance" class="tab"><div class="panel"><h2>歷史模擬績效</h2><p>封存期間 2016/11/21 至 2026/11/20，含交易成本。淨值以期初 1 計算。</p>
<label>日內路徑 <select id="guardRoute"><option>OHLC</option><option>OLHC</option></select></label>
<label>交易日 <select id="guardDate"></select></label> <a id="guardDownload" download>下載此路徑完整帳本 CSV</a>
<p id="guardSummary" aria-live="polite"></p><p id="guardDay"></p><h3>累積淨值（封存期間）</h3><canvas id="guardCurve" width="1000" height="260" style="width:100%;height:auto"></canvas><small>Guard B 原始封存淨值，對數刻度；接續帳本另列，不強行拼接。</small><h3>年度績效</h3><div class="scroll"><table><thead><tr><th>年度</th><th>報酬</th><th>年末淨值</th></tr></thead><tbody id="guardYears"></tbody></table></div><h3>每月績效</h3><label>年度 <select id="guardYear"></select></label><div class="scroll"><table><thead><tr><th>月份</th><th>報酬</th><th>月末淨值</th></tr></thead><tbody id="guardMonths"></tbody></table></div></div></section>
<section id="guardOrders" class="tab"><div class="panel"><h2>交易與未成交</h2><div class="row" style="margin-bottom:12px"><label>檢視日期 <select id="guardTradeDate"></select></label><label>歷史來源試算本金（元） <input id="guardTradeCapital" type="number" value="3000000" min="1" step="10000"></label></div><p id="guardOrderSummary">讀取模型交易紀錄中…</p><div class="controls"><input id="guardTradeSearch" placeholder="股票代碼或名稱"><select id="guardTradeSource"><option value="">全部來源（分別標示）</option><option value="continuation">Guard B 接續帳本</option><option value="core">歷史核心內層</option><option value="side">歷史原反彈</option><option value="recovery">歷史新復甦</option></select><select id="guardTradeYear"><option value="">全部年度</option></select><select id="guardTradeMonth"><option value="">全部月份</option></select><select id="guardTradeFilter"><option value="">全部委託</option><option value="BUY">買入</option><option value="SELL">賣出</option><option value="NOT_FILLED">未成交</option></select><button id="guardTradeCsv">匯出目前篩選 CSV</button></div><p id="guardTradeCount"></p><div class="scroll"><table id="guardTradesMain"></table></div><button id="guardTradeMore" hidden>顯示更多交易</button></div></section>
<section id="guardLedger" class="tab"></section><section id="guardRules" class="tab"><div class="panel"><h2>規則與資料</h2><p>反彈條件式重建買單每筆配置前日內層淨值 12.5%。原反彈持倉時資金交接目標下限 100%，最多延續 10 個交易日，使用前三日市場報酬確認，Guard 06 過熱轉弱上限優先。</p><p>共用 C31 的 FinMind 行情資料與原 Ratio175 重播。Guard B 歷史帳本截至 2026/11/20。期末後尚需逐筆持股與資金對帳，盤前頁只顯示已核對條件。</p><p id="guardSource"></p></div><details class="panel" id="guardPlanResearch"><summary>詳細帳本、訊號與資料核對（研究用）</summary></details></section>`;
const rules=section.querySelector('#guardRules');
rules.append(section.querySelector('#guardSharedResearch'));
if (tokenPanel) rules.prepend(tokenPanel);
if (devicePanel) rules.prepend(devicePanel);

const guardStyle=document.createElement('style');
guardStyle.textContent=`
#guardQuickTable{min-width:0;width:100%;table-layout:fixed;font-size:13px}
#guardQuickTable th,#guardQuickTable td{white-space:pre-line;overflow-wrap:anywhere;vertical-align:top;text-align:left;padding:8px 4px;line-height:1.45}
#guardQuickTable th:nth-child(1){width:16%}#guardQuickTable th:nth-child(2){width:15%}#guardQuickTable th:nth-child(3){width:15%}#guardQuickTable th:nth-child(4){width:9%}#guardQuickTable th:nth-child(5){width:21%}#guardQuickTable th:nth-child(6){width:12%}#guardQuickTable th:nth-child(7){width:12%}
#guardQuickTable td:nth-child(3),#guardQuickTable td:nth-child(5),#guardQuickTable td:nth-child(6){font-weight:650}
#guardQuickTable .guardGain{color:#b42318}#guardQuickTable .guardLoss{color:#067647}
@media(max-width:640px){
 #guardQuickTable,#guardQuickTable tbody{display:block;width:100%}
 #guardQuickTable thead{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
 #guardQuickTable tbody tr{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));border:1px solid #d6dfd9;border-radius:9px;padding:8px;margin:8px 0}
 #guardQuickTable tbody td{display:block;border:0;padding:5px 6px;width:auto}
 #guardQuickTable tbody td::before{content:attr(data-label);display:block;font-size:11px;font-weight:400;color:#64736a;margin-bottom:3px}
 #guardQuickTable tbody td:first-child,#guardQuickTable tbody td:last-child{grid-column:1/-1}
}
#guardActionTable{min-width:650px;width:100%;font-size:13px}
#guardActionTable td,#guardActionTable th{white-space:pre-line;vertical-align:top;padding:8px 6px}
#guardActionTable td:nth-child(2){text-align:left}
#guardActionKpis{margin:10px 0}
#guardActionStatus{font-size:12px;color:#75501e}
#guardActionDetails{margin-top:12px}
#guardTradesMain{min-width:610px}
#guardTradesMain td{white-space:pre-line;vertical-align:top;padding:13px 12px}#guardTradesMain th{padding:11px 12px}
#guardRules details summary{cursor:pointer}
#guardNav{gap:20px;overflow:auto;flex-wrap:nowrap}
#guardNav button{flex-shrink:0}
`;
document.head.append(guardStyle);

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
function drawGuardCurve(){
 const canvas=el('guardCurve'),ctx=canvas.getContext('2d'),v=rows.map(r=>Math.log(Number(r.nav)));
 if(!v.length||v.some(x=>!Number.isFinite(x)))return;
 const lo=Math.min(...v),hi=Math.max(...v);ctx.clearRect(0,0,canvas.width,canvas.height);ctx.beginPath();ctx.strokeStyle='#18694f';ctx.lineWidth=2;
 v.forEach((n,i)=>{const x=10+(canvas.width-20)*i/Math.max(1,v.length-1),y=canvas.height-10-(canvas.height-20)*(n-lo)/Math.max(1e-12,hi-lo);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y)});
 ctx.stroke();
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
  renderPeriods();drawGuardCurve();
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
  el('guardPlanTitle').textContent = '共用訊號 '+p.trade+'｜非 Guard B 獨立策略';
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
el('refresh').onclick = () => Promise.all([ledger(),feed(),preopen(),guardAutoCheck(),guardFrozenBook(),guardRecoverySignal(),guardIntegerBook(),guardActionBook()]);
for (const id of ['c26-token-save','c26-token-clear']) el(id)?.addEventListener('click',feed);
el('strategy').onchange = () => {
 const selected = el('strategy').value;
 localStorage.setItem('r1494a-strategy',selected);
 const url = new URL(location.href);
 url.searchParams.set('strategy',selected);
 location.assign(url);
};

const auditPanel=(id,html)=>{ const box=document.createElement('div');box.className='panel';box.innerHTML=html;el(['guardPlan','guardOrders'].includes(id)?'guardPlanResearch':id).append(box); };
const auditTable=(id,heads,data)=>{
 const table=el(id); const head=document.createElement('thead'),hr=document.createElement('tr');head.append(hr);
 for(const h of heads){const th=document.createElement('th');th.textContent=h;hr.append(th);}
 const body=document.createElement('tbody');for(const row of data){const tr=document.createElement('tr');for(const value of row){const td=document.createElement('td');td.textContent=String(value??'—');tr.append(td);}body.append(tr);}
 table.replaceChildren(head,body);
};

const names={'2355':'敬鵬','1476':'儒鴻','5457':'宣德','3532':'台勝科','2492':'華新科','6173':'信昌電','3189':'景碩','2618':'長榮航'};
const namesReady=fetch(new URL('../c30/stock-names.json',import.meta.url)).then(r=>r.ok?r.json():{}).then(n=>Object.assign(names,n)).catch(()=>{});
const stockLabel=code=>names[code]?names[code]+' ('+code+')':String(code);
const baseStops={'2355':63.5,'1476':335.5,'5457':25.9,'3532':164,'2492':194,'6173':136,'3189':475.5};
auditPanel('guardPlan','<h2 id="guardVerifiedPlanTitle">下一交易日條件計畫</h2><p id="guardVerifiedPlanStatus">讀取中…</p><div class="row" style="margin:8px 0"><label>本次帳戶資產（元） <input id="guardSizingCapital" type="number" min="1" step="10000" value="3000000"></label></div><p id="guardSizingStatus" aria-live="polite"></p><div class="row"><button id="guardOriginalMinuteRefresh" disabled>更新原反彈分K股數限制</button><small id="guardOriginalMinuteStatus" aria-live="polite">等待盤前資料</small></div><a id="guardVerifiedPlanDownload" download>下載當日模型計畫 JSON</a><div class="scroll"><table id="guardVerifiedPlanTable"></table></div><p>基礎停損不等於完整盤中指令；等效股數不應直接作為券商委託股數。</p>');
auditPanel('guardPlan','<h2>Guard B 原封存規則｜接續帳本</h2><p id="guardFrozenStatus">讀取帳本中</p><p id="guardOriginalNext"></p><div class="scroll"><table id="guardFrozenHoldings"></table></div><p>基礎停損是封存模型參考；核心另有提前風控，復甦另有市場失敗或15交易日退出。此帳本為條件式模型，非正式委託。</p>');
auditPanel('guardOrders','<h2>Guard B 原規則逐筆模型交易</h2><p id="guardFrozenOrdersStatus"></p><div class="scroll"><table id="guardFrozenOrders"></table></div>');
auditPanel('guardPerformance','<h2>Guard B 原規則接續每日帳本</h2><p id="guardFrozenDailyStatus"></p><div class="scroll"><table id="guardFrozenDaily"></table></div>');
const cashfmt=n=>Math.round(n).toLocaleString('zh-TW');
// Put the original frozen model first in each relevant tab. The independent
// integer execution account remains visible, but must never replace this feed.
el('guardPlan').prepend(el('guardVerifiedPlanTitle').closest('.panel'));
el('guardOrders').prepend(el('guardFrozenOrdersStatus').closest('.panel'));
el('guardLedger').prepend(el('guardFrozenDailyStatus').closest('.panel'));
el('guardLedger').prepend(el('guardFrozenStatus').closest('.panel'));

// Presentation only: preserve source row order and existing quote/risk writers.
function stockCardKey(label){
 const first=String(label).split('\n')[0].split('｜')[0].trim();
 const match=first.match(/\((\d{4,6})\)$/)||first.match(/^(\d{4,6})(?:\s|$)/);
 return {key:match?match[1]:first,title:first};
}

// Compact display uses structured price observations, never treats a touch as a fill.
const compactRoutes=new Map();
function compactActionParts(trigger,held,buy,sell){
 const exit=[],entry=[];
 const noBuy=/^(?:0(?:\s*股)?$|—$|無已發布)/.test(buy);
 for(const raw of String(trigger).split(/[\n；]/)){
  const t=raw.trim();if(!t)continue;
  if(/^(?:原始加碼：|原始加碼分支)/.test(t)){
   if(/未啟用/.test(t))continue;
   entry.push('加碼：開盤後計算');continue;
  }
  if(/^(?:復倉未成立|無待復倉|復倉不成立|目前無待復倉|無配置加碼|無固定停利|先核對|須依|內層|原始內層|非已發布|實際股數)/.test(t))continue;
  if(/^(?:復倉|突破|回踩|開盤買入|收盤買入|尾盤買入|條件買入|開盤條件加碼|加碼|BUY_)/.test(t)){entry.push(t);continue;}
  if(/^(?:來源續抱|核心來源續抱|基礎停損|基礎觀察價|≤|開盤可成交則|收盤可成交則|限價|到期|開盤條件減碼|警戒減碼|核心完整風控|恢復策略風控)/.test(t)){exit.push(t);continue;}
  if(!held&&!noBuy&&/候選|觸發/.test(t))entry.push(t);
 }
 return {exit,buy:entry};
}
function compactRouteState(condition,live,opening){
 if(condition.prior_filter_passed===false)return ['off','不合格'];
 if(condition.route==='A_open'||condition.route==='A61_daily'){
  if(!opening)return ['unknown','待開盤'];
  return opening.price<=condition.price_cap?['hit','開盤價符合']:['off','超價'];
 }
 const e=live?.rows?.find(x=>x.route===condition.route)?.threshold_evidence;
 if(!e)return ['unknown','待分K'];
 if(e.status==='thresholds_observed'){
  if(!e.next_completed_open)return ['wait','待次根'];
  return e.next_completed_open.within_price_cap?['hit','價位符合']:['off','超價'];
 }
 if(e.status==='arm_observed')return ['wait','已下探'];
 if(e.status==='threshold_not_observed')return ['wait','未觸發'];
 return ['unknown','待核'];
}
function installStockCards(){
 const plan=el('guardPlan'),panel=el('guardActionPanel'),original=el('guardVerifiedPlanTitle').closest('.panel');
 const tables=[{id:'guardVerifiedPlanTable',title:'原始等效模型'},{id:'guardQuickTable',title:'整數股模型'}].map(s=>({...s,table:el(s.id)}));
 const node=(tag,value,cls)=>{const e=document.createElement(tag);if(value!=null)e.textContent=value;if(cls)e.className=cls;return e};
 const root=node('div',null);root.id='guardStockCards';
 const bar=node('div',null,'compact-bar'),date=node('span','讀取中','compact-date'),legend=node('span','● 價位符合≠成交','compact-legend');
 const update=el('guardQuoteRefresh'),minute=el('guardOriginalMinuteRefresh');update.textContent='更新現價';minute.textContent='更新ABC';
 bar.append(date,update,minute,legend);
 const brief=node('div','讀取中','compact-brief');brief.setAttribute('aria-live','polite');
 const details=node('details',null,'compact-details');details.append(node('summary','帳本、資金及資料核對'));
 // Preserve original controls, status text and detailed tables, but collapse them.
 for(const child of Array.from(panel.children)){
  if(child===bar||child===root)continue;
  details.append(child);
 }
 details.append(original);
 panel.append(bar,brief,root,details);
 plan.prepend(panel);
 document.body.classList.add('guard-compact');
 const style=document.createElement('style');
 style.textContent=String.raw`
 .guard-compact #guardActionPanel{padding:10px;margin:6px 0}
 #guardStockCards{display:grid;gap:5px;margin:6px 0}
 #guardStockCards .stock-card{border:1px solid var(--line);border-radius:7px;padding:5px 7px;min-width:0}
 #guardStockCards .stock-head{display:flex;align-items:baseline;justify-content:space-between;gap:5px;flex-wrap:wrap;font-size:12px;line-height:1.25;margin-bottom:3px}
 #guardStockCards .stock-head strong{font-size:14px}
 #guardStockCards .stock-quote{font-weight:700;white-space:nowrap}
 #guardStockCards .stock-meta{font-size:11px;line-height:1.25;color:var(--muted);margin:2px 0}
 #guardStockCards .stock-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:3px}
 #guardStockCards .stock-actions.abc{grid-template-columns:repeat(3,minmax(0,1fr))}
 #guardStockCards .action-box{border:1px solid var(--line);border-radius:4px;padding:3px 4px;font-size:11px;line-height:1.25;min-width:0;overflow-wrap:anywhere;white-space:pre-line}
 #guardStockCards .action-title{display:flex;align-items:center;justify-content:space-between;gap:2px;font-size:11px;font-weight:700;margin-bottom:2px}
 #guardStockCards .light{font-size:10px;line-height:1;white-space:nowrap;color:#66756d}
 #guardStockCards .light.hit,.compact-legend{color:#087d35;font-weight:700}
 #guardStockCards .action-box.hit{border-color:#80bc91;background:#edf9ef;color:#135b2a}
 #guardStockCards .light.wait{color:#946718}
 #guardStockCards .light.off{color:#b42318}
 #guardStockCards .guardGain{color:#b42318}#guardStockCards .guardLoss{color:#067647}
 .guard-compact .compact-bar{display:flex;align-items:center;gap:5px;flex-wrap:wrap;font-size:11px}
 .guard-compact .compact-bar button{font-size:11px;padding:3px 6px}
 .guard-compact .compact-date{font-size:13px;font-weight:700}
 .guard-compact .compact-brief{font-size:11px;color:#75501e;line-height:1.25;margin:4px 0}
 .guard-compact .compact-details{font-size:12px;margin-top:8px}
 .guard-compact #guardVerifiedPlanTable,.guard-compact #guardQuickTable{display:table;width:100%;min-width:590px}
 .guard-compact #guardVerifiedPlanTable td,.guard-compact #guardQuickTable td{white-space:pre-line}
 @media(min-width:700px){#guardStockCards{grid-template-columns:repeat(2,minmax(0,1fr))}}
 @media(max-width:640px){
  .guard-compact header{padding:5px 10px}.guard-compact header .brand{font-size:14px}.guard-compact header .tag{display:none}
  .guard-compact main.wrap{padding:4px 6px 20px}.guard-compact main.wrap>.row:first-child{gap:3px}
  .guard-compact main.wrap>.row:first-child>div:first-child{display:none}
  .guard-compact main.wrap>.row:first-child .controls{gap:4px}
  .guard-compact main.wrap>.row:first-child .controls button,.guard-compact main.wrap>.row:first-child .controls select{padding:3px 6px;font-size:12px}
  .guard-compact #guardNav{gap:8px;margin:3px 0}.guard-compact #guardNav button{font-size:11px;padding:5px 2px}
  .guard-compact #guardActionPanel{padding:5px}
  .guard-compact #guardQuickTable tbody{display:table-row-group}.guard-compact #guardQuickTable tbody tr{display:table-row}.guard-compact #guardQuickTable tbody td{display:table-cell}.guard-compact #guardQuickTable tbody td::before{display:none}.guard-compact #guardQuickTable thead{position:static;width:auto;height:auto;clip-path:none}
 }
 `;
 document.head.append(style);
 const num=x=>Number.isFinite(x)?String(Number(x.toFixed(2))):'—';
 const clean=v=>String(v??'').replace(/（[^）]*(?:非委託|模型|試算)[^）]*）/g,'').replace(/；(?:跌停不能確認成交|無固定停利|開盤後核對進階門檻|實際股數受觸發價、資金及來源成交約束).*$/g,'').trim();
 const lines=v=>String(v??'').split('\n').filter(Boolean);
 const quoteFrom=v=>String(v??'').match(/(?:現價|官方收盤|收盤)\s+([\d,.]+)(?:\s*[｜ ]\s*(\d{2}:\d{2}))?/);
 const priorFrom=v=>String(v??'').match(/昨收\s+([\d,.]+)/)?.[1];
 const actionBox=(title,content,state=['unknown','待核'])=>{
  const box=node('div',null,'action-box '+state[0]),head=node('div',null,'action-title');
  head.append(node('span',title),node('span','● '+state[1],'light '+state[0]));
  box.append(head,node('div',content||'—'));return box;
 };
 const render=()=>{
  const groups=new Map();
  for(const s of tables){
   const heads=Array.from(s.table.tHead?.rows[0]?.cells??[],x=>x.textContent);
   for(const tr of Array.from(s.table.tBodies[0]?.rows??[])){
    const cells=Array.from(tr.cells,x=>x.textContent);if(!cells.length)continue;
    const info=stockCardKey(cells[0]);
    if(!groups.has(info.key))groups.set(info.key,{key:info.key,title:info.title,original:[],quick:[]});
    groups.get(info.key)[s.id==='guardQuickTable'?'quick':'original'].push({cells,heads,tr});
   }
  }
  const tradeDate=el('guardVerifiedPlanTitle').textContent.match(/\d{4}-\d{2}-\d{2}/)?.[0]||el('guardActionTitle').textContent.match(/\d{4}-\d{2}-\d{2}/)?.[0];
  const today=new Date(Date.now()+28800000).toISOString().slice(0,10),expired=!!tradeDate&&today>tradeDate;
  date.textContent=(tradeDate||'日期待核')+'｜'+groups.size+' 檔';
  const blocked=/未通過|受阻|未驗證|待核/.test(el('guardActionTitle').textContent+' '+el('guardActionStatus').textContent);
  brief.textContent=expired?'計畫過期｜不可操作':blocked?'交易／股數仍有待核項目，綠燈只代表已觀察價位。':'綠燈＝價位符合；實際成交另核。';
  const fragment=document.createDocumentFragment();
  for(const g of groups.values()){
   const card=node('article',null,'stock-card'),head=node('div',null,'stock-head');
   const live=g.quick.map(x=>quoteFrom(x.cells[0])).find(Boolean)||g.original.map(x=>quoteFrom(x.cells[3])).find(Boolean);
   const source=compactRoutes.get(g.key),fresh=source?.date===tradeDate&&!expired;
   const quote=fresh&&source.quote?source.quote:null;
   const prior=g.quick.map(x=>priorFrom(x.cells[0])).find(Boolean)||g.original.find(x=>/^[\d,.]+$/.test(x.cells[3]))?.cells[3];
   head.append(node('strong',g.title),node('span',live?'現 '+live[1]+' '+(live[2]||''):quote?'現 '+num(quote.price)+' '+quote.minute.slice(0,5):'昨 '+(prior||'—'),'stock-quote'));
   card.append(head);
   const ordinary=g.quick.filter(x=>!/原反彈/.test(x.cells[0]));
   const originals=g.original.filter(x=>!/原反彈/.test(x.cells[0]));
   for(const x of ordinary){
    const a=x.cells,hasHolding=/持有|模型.*股/.test(a[0])&&!/新進場/.test(a[0]);
    if(hasHolding){
     const holding=a[0].match(/(?:持有|模型)\s*([\d,]+)\s*股/)?.[1],pnl=lines(a[2])[0];
     card.append(node('div','持 '+(holding||'—')+'股｜成本 '+clean(a[1]).replace(/\n/g,'／')+'｜損益 '+(pnl||'—'),'stock-meta'));
    }
    const actions=node('div',null,'stock-actions'),trigger=clean(a[4]),sell=clean(a[5]),buy=clean(a[3]);
    const parts=compactActionParts(a[4],hasHolding,buy,sell);
    const exitLines=x.tr.dataset.compactExit!==undefined?lines(x.tr.dataset.compactExit):parts.exit;
    const buyLines=x.tr.dataset.compactBuy!==undefined?lines(x.tr.dataset.compactBuy):parts.buy;
    const observed=!expired&&x.tr.dataset.compactHit==='1';
    const sellObserved=observed&&x.tr.dataset.compactSide==='SELL',buyObserved=observed&&x.tr.dataset.compactSide==='BUY';
    const noSell=/^(?:0|—|未發布|無已發布)/.test(sell),noBuy=/^(?:0|—|無已發布)/.test(buy);
    actions.append(actionBox('退出',([...exitLines,!noSell?sell:''].filter(Boolean).join('\n')||'—'),sellObserved?['hit','價位符合']:expired?['off','過期']:noSell&&!exitLines.length?['off','無']:['unknown','待核']));
    actions.append(actionBox('買入',([...buyLines,!noBuy?buy:''].filter(Boolean).join('\n')||'—'),buyObserved?['hit','價位符合']:expired?['off','過期']:noBuy&&!buyLines.length?['off','無']:['unknown','待核']));
    card.append(actions);
   }
   if(!ordinary.length)for(const x of originals){
    const a=x.cells,actions=node('div',null,'stock-actions'),held=/^[\d,.]+$/.test(a[1]),condition=clean(a[4]);
    if(held)card.append(node('div','等效 '+a[1]+'股｜成本 '+a[2],'stock-meta'));
    actions.append(actionBox('退出',held?condition+'\n停損 '+a[5]:'—',held?['unknown','待核']:['off','無']),actionBox('買入',held?'—':condition+'\n'+clean(a[6]),held?['off','無']:['unknown','待核']));
    card.append(actions);
   }
   const hasABC=g.original.some(x=>/原反彈/.test(x.cells[0]))||g.quick.some(x=>/原反彈/.test(x.cells[0]));
   if(hasABC){
    const abc=node('div',null,'stock-actions abc');
    for(const letter of ['A','B','C']){
     const candidates=fresh?source.routes.filter(x=>letter==='A'?['A_open','A61_daily'].includes(x.route):x.route.endsWith('_'+letter)):[];
     if(!candidates.length){abc.append(actionBox(letter+' 買入','—',['unknown',expired?'過期':'待資料']));continue;}
     for(const x of candidates){
      const state=compactRouteState(x,source.live,source.opening),qty=letter==='A'?source.aShares:source.bcShares;
      const condition=letter==='A'?'開盤 ≤'+num(x.price_cap):letter==='B'?'回升 ≥'+num(x.reclaim_price)+'\n上限 '+num(x.price_cap):'下探 ≤'+num(x.arm_price)+'\n回升 ≥'+num(x.reclaim_price)+'\n上限 '+num(x.price_cap);
      abc.append(actionBox(letter+' '+x.route.replace(/^A(?:55|61)_/,'').replace(/^A_open$/,'開盤').replace(/^A61_daily$/,'日線'),condition+'\n'+(Number.isFinite(qty)?'參考 '+qty.toLocaleString('zh-TW')+'股':'股數待核'),state));
     }
    }
    card.append(abc);
   }
   fragment.append(card);
  }
  if(!groups.size)fragment.append(node('p','尚無已核對標的','stock-meta'));
  root.replaceChildren(fragment);
 };
 const observer=new MutationObserver(render);
 for(const s of tables)observer.observe(s.table,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['class','data-compact-hit','data-compact-side','data-compact-exit','data-compact-buy']});
 for(const id of ['guardActionTitle','guardActionStatus','guardVerifiedPlanTitle'])observer.observe(el(id),{subtree:true,childList:true,characterData:true});
 render();
}

installStockCards();
let originalViewGeneration=0,originalMinuteTimer;
async function guardOriginalForward(gen){
 await namesReady;
 const read=async p=>{const r=await fetch(new URL(p,import.meta.url),{cache:'no-store'});if(!r.ok)throw Error('HTTP '+r.status);return r.json()};
 const [p,c,r,shared]=await Promise.all([read('./original-forward.json'),read('../c26/data/forward-status.json'),read('./recovery-forward.json'),read('../c31/forward.json').catch(()=>null)]);
 const v=buildOriginalSourceView(p,c,r,shared);
 if(gen!==originalViewGeneration)return;
 const m=v.paths.find(x=>x.route==='OLHC'),last=m.daily.at(-1);
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),stale=today>v.trade_date;
 const fmt=x=>Number.isFinite(x)?x.toLocaleString('zh-TW',{minimumFractionDigits:2,maximumFractionDigits:2}):'—';
 const sleeve=x=>({core:'核心',recovery:'恢復',reversal:'原反彈'})[x]||x;
 const txt='原始 Guard B 接續模型｜截止 '+v.signal_date+'｜OLHC｜300萬元基準｜等效股數，非券商庫存';
 const action=h=>({HOLD:'來源續抱；進階風控及加碼待開盤',SELL_OPEN:'開盤可成交則退出',SELL_LIMIT:'限價 '+fmt(h.source_trigger)+' 可成交則退出',SELL_MOC:'收盤可成交則退出',SELL_OPEN_IF_TRADABLE:'開盤可成交則退出',HOLD_WITH_STOP:'持有／條件停損',SELL_STOP_OR_CLOSE_IF_TRADABLE:'停損或到期收盤退出',SOURCE_CONDITION_UNAVAILABLE:'來源條件未完整取得'})[h.action]||h.action;
 const priceObs=x=>(x.original_price_observations??[]).map(o=>(o.route.endsWith('_C')?'C 先跌至 '+fmt(o.arm_price)+'；回升 '+fmt(o.reclaim_price):o.route.endsWith('_B')?'B 回升 '+fmt(o.reclaim_price):'A 開盤條件')+'；買入上限 '+fmt(o.price_cap)).join('\n');
 const rows=m.holdings.map(h=>[stockLabel(h.code)+'｜'+sleeve(h.sleeve),fmt(h.model_quantity),fmt(h.source_basis??h.entry_price),fmt(h.mark),action(h)+(h.topup_pending?'；原始加碼需開盤計算':''),fmt(h.base_stop),'依條件決定，非固定委託']);
 for(const h of v.core_candidates.filter(h=>String(h.method).startsWith('BUY_')))rows.push([stockLabel(h.code)+'｜核心','未持有','—',fmt(h.prior),h.method+'｜觸發 '+fmt(h.trigger),'—','待原始成交及配置']);
 for(const h of m.recovery_candidates)rows.push([stockLabel(h.code)+'｜恢復','未持有','—',fmt(h.reference_price),m.recovery_inventory_allows?'次日開盤條件':'庫存限制未通過','待成交','待原始配置']);
 for(const h of v.watchlist?.candidates??[])rows.push([stockLabel(h.code)+'｜原反彈','候選','—',fmt(h.prior_mark),priceObs(h)||'原始價格尚未回傳','待成交','原始進場及資金條件待成立']);
 el('guardVerifiedPlanTitle').textContent=v.trade_date+'｜原始 Guard B 盤前條件'+(stale?'（已過期）':'');
 el('guardVerifiedPlanStatus').textContent='資料截至 '+v.signal_date+'｜核心 '+(v.core_gate?'開':'關')+'｜反彈 '+(v.watchlist?v.watchlist.candidates.length+' 檔條件候選':v.reversal_watch?'名單尚待來源驗證':'無來源候選')+'｜恢復新訊號 '+(v.recovery_signal.accepted?'成立':'不成立')+'｜原始模型等效資產 '+cashfmt(m.nav)+' 元、估計現金 '+cashfmt(m.cash)+' 元。'+(stale?'不可沿用過期計畫。':'完整實際股數需開盤及成交條件；下方整數股執行模型另列，不代表原始策略。');
 const liveLimits=new Map(),liveCandidateQuotes=new Map(),liveOpenings=new Map();
 const renderSizing=()=>{
  const capital=Number(el('guardSizingCapital').value);
  try{
   if(stale)throw Error('計畫已過期');
   const sizes=referenceReversalSizing(v,'OLHC',capital),byCode=new Map(sizes.rows.map(x=>[x.code,x]));
   const opening=new Map(originalOpeningReference(v,'OLHC',capital).map(x=>[x.code,x]));
   compactRoutes.clear();
   for(const h of v.watchlist?.candidates??[]){const s=byCode.get(h.code);compactRoutes.set(h.code,{date:v.trade_date,routes:h.original_price_observations??[],quote:liveCandidateQuotes.get(h.code),opening:liveOpenings.get(h.code),live:liveLimits.get(h.code),aShares:opening.get(h.code)?.reference_shares,bcShares:s?.reference_shares});}
   const fixed=rows.map(row=>{
    const found=[...byCode].find(([code])=>row[0]===stockLabel(code)+'｜原反彈');
    if(!found)return row;
    const o=opening.get(found[0]),s=found[1],hasOpen=s.routes.some(x=>x.route==='A_open'||x.route==='A61_daily');
    const intraday=s.routes.filter(x=>/_[BC]$/.test(x.route));
    const labels=[];
    if(hasOpen)labels.push(o?'A 開盤：'+cashfmt(o.reference_shares)+' 股（原數量換算參考）\n最高成本 '+cashfmt(o.worst_case_cost)+' 元':'A 開盤：原股數未核實');
    if(intraday.length){
     const live=liveLimits.get(found[0]);
     labels.push('B/C：'+cashfmt(s.reference_shares)+' 股（歷史比例試算，非委託）');
     if(live?.status==='completed_bars_observed'){
      for(const r of live.rows){
       labels.push(r.route+' '+live.as_of_minute.slice(0,5)+'｜原內層成交量上限 '+cashfmt(r.source_liquidity_share_cap)+' 股（非帳戶買入股數）');
       const e=r.threshold_evidence;
       if(e){
        const summary={prefix_incomplete:'開盤至今分K缺漏',threshold_unavailable:'門檻未取得',threshold_not_observed:'未觀察到門檻',arm_observed:'已觀察下探',same_bar_order_unknown:'同根K先後不明',thresholds_observed:'已觀察門檻（非原引擎判定）'}[e.status]||'待核對';
        labels.push(r.route+'｜'+summary+(e.arm_minute?' 下探 '+e.arm_minute.slice(0,5):'')+(e.reclaim_minute?' 回升 '+e.reclaim_minute.slice(0,5):'')+(e.next_completed_open?' 次根已完成K開盤 '+fmt(e.next_completed_open.price)+(e.next_completed_open.within_price_cap?'（價格上限內）':'（超過價格上限）'):'')+'｜非成交');
       }
      }
      labels.push('原始整戶當下資金／成交順序未核對');
     }else if(live)labels.push('B/C 當日分K限制：'+({not_open:'尚未開盤',expired:'過期',stale_provider:'行情快取過期',missing_completed_bar:'已完成分K不足',duplicate_bar:'分K重複',invalid_bar:'分K格式異常',invalid_input:'資料異常',provider_unavailable:'行情未取得'}[live.status]||'待核對'));
    }
    const projected=[...row.slice(0,6),labels.join('\n')||'原股數待核對'];
     const quote=liveCandidateQuotes.get(found[0]);
     if(quote)projected[3]+='\n現價 '+fmt(quote.price)+'｜'+quote.minute.slice(0,5)+'（當日已完成分K）';
     return projected;
   });
   el('guardSizingStatus').textContent='盤前股數試算（歷史12.5%配置參考，非原版未來委託）｜每檔額度 '+cashfmt(sizes.ticket_budget)+' 元｜共同資金上限 '+cashfmt(sizes.shared_pool_ceiling)+' 元｜最多 '+sizes.maximum_concurrent_candidates+' 檔同時新進場；各候選為替代方案，未實際預留資金。'+(v.source_sizing?' 原始來源本輪額度 '+pct(v.source_sizing.original_tranche_fraction)+'／'+v.source_sizing.original_tranche_slots+' 個內層名額；每名額名目上限 '+pct(v.source_sizing.nominal_per_slot_fraction)+'（非12.5%歷史試算比例）。'+(v.source_sizing.opening_inputs?' 開盤現金限制後每名額上限 '+pct(v.source_sizing.opening_inputs.opening_per_slot_fraction)+'。':' 原始開盤實際資金上限待來源擷取。'):'');
   auditTable('guardVerifiedPlanTable',['標的／策略','持有等效股數','原版成本／買入價','昨收','原始下一日條件','基礎停損','買賣股數／參考額度'],fixed);
  }catch(e){compactRoutes.clear();el('guardSizingStatus').textContent='股數試算不可用：'+String(e.message);auditTable('guardVerifiedPlanTable',['標的／策略','持有等效股數','原版成本／買入價','昨收','原始下一日條件','基礎停損','買賣股數狀態'],stale?[]:rows);}
 };
 el('guardSizingCapital').oninput=renderSizing;
 renderSizing();
 const minuteButton=el('guardOriginalMinuteRefresh'),minuteStatus=el('guardOriginalMinuteStatus');
 const candidateRows=(v.watchlist?.candidates??[]).filter(h=>h.original_price_observations?.length);
 const refreshMinutes=async()=>{
  if(gen!==originalViewGeneration)return;
  clearTimeout(originalMinuteTimer);
  const now=Date.now(),clock=new Date(now+28800000).toISOString();
  if(clock.slice(0,10)!==v.trade_date||clock.slice(11,16)<='09:00'){
   liveLimits.clear();liveCandidateQuotes.clear();liveOpenings.clear();renderSizing();minuteStatus.textContent=clock.slice(0,10)>v.trade_date?'計畫已過期':'交易日尚未開盤；不使用其他日期分K';
   minuteButton.disabled=clock.slice(0,10)>v.trade_date||!candidateRows.length;
   if(clock.slice(0,10)===v.trade_date&&candidateRows.length)originalMinuteTimer=setTimeout(refreshMinutes,60000);
   return;
  }
  minuteButton.disabled=true;minuteStatus.textContent='核對當日已完成分K…';
  const results=await Promise.all(candidateRows.map(async h=>{
   try{const data=await yahooBars(h.code,{force:true,date:v.trade_date});const quote=summarizeSession(data.bars,v.trade_date,h.code,'QUOTE',null,now).quote;return [h.code,observeOriginalMinute({tradeDate:v.trade_date,code:h.code,conditions:h.original_price_observations,bars:data.bars,stale:data.stale,now}),!data.stale&&quote?.date===v.trade_date?quote:null,(()=>{const o=summarizeSession(data.bars,v.trade_date,h.code,'BUY_OPEN',null,now);return !data.stale&&o.state==='hit'&&!o.incomplete?{price:o.observedPrice}:null})()];}
   catch{return [h.code,{status:'provider_unavailable'}];}
  }));
  if(gen!==originalViewGeneration)return;
  liveLimits.clear();liveCandidateQuotes.clear();liveOpenings.clear();for(const [code,r,quote,opening] of results){liveLimits.set(code,r);if(quote)liveCandidateQuotes.set(code,quote);if(opening)liveOpenings.set(code,opening);}
  renderSizing();
  minuteStatus.textContent='已核對 '+results.filter(([,r])=>r.status==='completed_bars_observed').length+'/'+candidateRows.length+' 檔完整分K窗口｜成交量限制僅為原內層觀察，未確認觸價、整戶資金或成交。';
  minuteButton.disabled=!candidateRows.length;
  const current=new Date(Date.now()+28800000).toISOString();
  if(current.slice(0,10)===v.trade_date&&current.slice(11,16)<'13:35'&&candidateRows.length)originalMinuteTimer=setTimeout(refreshMinutes,60000);
 };
 minuteButton.onclick=refreshMinutes;
 minuteButton.disabled=stale||!candidateRows.length;
 if(!stale&&candidateRows.length)refreshMinutes();else minuteStatus.textContent='無當日原反彈分K觀察';
 const dl=el('guardVerifiedPlanDownload');dl.href=new URL('./original-forward.json',import.meta.url);dl.textContent='下載原始接續帳本 JSON（非委託）';
 el('guardFrozenStatus').textContent=txt+'｜'+last.holdings.length+'檔｜估計現金 '+cashfmt(m.cash)+' 元｜總資產 '+cashfmt(m.nav)+' 元';
 el('guardOriginalNext').textContent='原始模型與網頁整數股執行模型各自保留。虛擬資金調整非實際交易。';
 el('guardFrozenOrdersStatus').textContent=el('guardFrozenDailyStatus').textContent=txt;
 auditTable('guardFrozenHoldings',['股票','策略','等效股數','原版成本／買入價','昨收','基礎停損','權重'],m.holdings.map(h=>[stockLabel(h.code),sleeve(h.sleeve),fmt(h.model_quantity),fmt(h.source_basis??h.entry_price),fmt(h.mark),fmt(h.base_stop),pct(h.weight)]));
 auditTable('guardFrozenOrders',['日期','股票','策略','動作','價格','等效股數','時間證據／原因'],m.transactions.slice().reverse().map(o=>[o.date,stockLabel(o.code),sleeve(o.sleeve),o.action==='BUY'?'原版買入':'原版賣出',fmt(o.price),fmt(o.model_quantity),o.model_time===0?'開盤（模型）':o.model_time!=null?'日內順序已核對':o.reason??'原規則']));
 auditTable('guardFrozenDaily',['日期','持股檔數','估計現金','等效市值','總資產','日報酬','回撤'],m.daily.slice().reverse().map((d,i,rev)=>[d.date,d.holdings.length,cashfmt(d.estimated_cash),cashfmt(d.nav_twd-d.estimated_cash),cashfmt(d.nav_twd),pct(d.nav_twd/(rev[i+1]?.nav_twd??3000000)-1),pct(d.drawdown)]));
}
async function guardFrozenBook(){
 const gen=++originalViewGeneration;
 clearTimeout(originalMinuteTimer);el('guardOriginalMinuteRefresh').disabled=true;el('guardOriginalMinuteRefresh').onclick=null;el('guardOriginalMinuteStatus').textContent='核對盤前來源…';
 try{await guardOriginalForward(gen);}catch(e){
  if(gen!==originalViewGeneration)return;
  compactRoutes.clear();el('guardVerifiedPlanTitle').textContent='原始 Guard B 最新來源未通過';
  el('guardVerifiedPlanStatus').textContent=String(e.message)+'；不可推定為無交易，亦不使用整數帳本冒充原版。';
  for(const id of ['guardVerifiedPlanTable','guardFrozenHoldings','guardFrozenOrders','guardFrozenDaily'])el(id).replaceChildren();
  el('guardVerifiedPlanDownload').removeAttribute('href');
  el('guardSizingCapital').oninput=null;el('guardSizingStatus').textContent='';el('guardOriginalMinuteStatus').textContent='原始來源未核對，停止盤中觀察';
  for(const id of ['guardFrozenStatus','guardFrozenOrdersStatus','guardFrozenDailyStatus'])el(id).textContent='原始接續來源未通過日期或帳本校驗';
  el('guardOriginalNext').textContent='';
 }
}
auditPanel('guardPlan','<h2>最新策略與成交核對</h2><p id="guardAutoStatus" aria-live="polite">核對中…</p><p id="guardAutoDates"></p><p id="guardAutoIssues"></p><details><summary>初始接續稽核（歷史）</summary><p id="guardMinuteStatus"></p><a id="guardAutoDownload" download>下載初始稽核 JSON</a></details>');
el('guardPlan').append(el('guardAutoStatus').closest('.panel'));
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
  const [report,coverage,original,integer,plan,action,physical]=await Promise.all([read(reportUrl),read(new URL('../c26/data/forward-status.json',import.meta.url)),...['original-forward.json','integer-continuation.json','next-session.json','action-plan.json','physical-forward.json'].map(p=>read(new URL('./'+p,import.meta.url)).catch(()=>null))]);
  if(gen!==guardAutoGeneration)return;
  if(report.model!=='Guard10-B'||report.execution_ready!==false||report.orders_published!==false||!Array.isArray(report.issues)||!Array.isArray(report.candidate_checks))throw Error('報告格式不符');
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const current=currentIntegrity(coverage,original,integer,plan,action,physical);
  const [paper,history,continuation]=await Promise.all(['paper-plan.json','paper-history.json','paper-continuation.json'].map(p=>read(new URL('./'+p,import.meta.url)).catch(()=>null)));
  if(gen!==guardAutoGeneration)return;
  const daily=paperIntegrity(coverage,paper,history,continuation),fresh=today<=daily.tradeDate;
  el('guardAutoStatus').textContent='每日整數股帳本：'+(daily.ok?(fresh?'已核對｜盤前模型可讀取':'已過盤前有效日'):'核對失敗｜禁止當成新委託')+'｜券商成交：未核實';
  el('guardAutoDates').textContent='共用行情 '+coverage.full_market_last_verified+'｜下一交易日 '+coverage.next_exchange_trade_date+'｜整數股帳本 '+(daily.ok?daily.signalDate:'待核對');
  el('guardAutoIssues').textContent=(daily.ok?'OHLC／OLHC 持股、現金及委託來源已核對；虛擬資金不轉成實股委託。':'整數股模型問題：'+daily.errors.join('、'))+' 原始等效模型完整稽核：'+(current.modelReconciled?'通過':'未通過（'+current.errors.join('、')+'）')+'；完整盤中成交及券商帳戶仍未驗證。';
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
guardAutoCheck();
guardFrozenBook();


auditPanel('guardPlan','<h2>原版新復甦｜每日獨立訊號計算</h2><p id="guardRecoveryStatus" aria-live="polite">讀取中；尚未核對。</p><p id="guardRecoveryDetails"></p><div class="scroll"><table id="guardRecoveryHistory"></table></div>');
async function guardRecoverySignal(){
 try{
  const get=async p=>{const r=await fetch(new URL(p,import.meta.url),{cache:'no-store'});if(!r.ok)throw Error('not ready');return r.json()};
  const [p,c]=await Promise.all([get('./recovery-forward.json'),get('../c26/data/forward-status.json')]);
  if(p.scope!=='frozen_recovery_signal_only'||p.original_checkpoint_parity!==true||p.execution_ready!==false||p.orders_published!==false)throw Error('schema');
  const fresh=p.signal_date===c.full_market_last_verified&&p.trade_date===c.next_exchange_trade_date&&p.source_sha256===c.sha256_gzip;
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  if(!fresh||today>p.trade_date){el('guardRecoveryStatus').textContent='復甦訊號報告過期；保留 '+p.signal_date+' 歷史核對，不可視為最新策略。';}
  else el('guardRecoveryStatus').textContent=p.trade_date+'｜原版復甦條件：'+(p.latest.accepted?'成立，候選 '+p.latest.ranked.join('、'):'不成立，無新增復甦事件')+'｜仍需整戶名額與資金撮合。';
  el('guardRecoveryDetails').textContent='訊號日 '+p.signal_date+'｜當日上漲廣度 '+pct(p.latest.adv)+'｜前日40日回撤 '+pct(p.latest.prior_drawdown40)+'｜前5日最大廣度 '+pct(p.latest.prior5_max_adv)+'｜原11/26事件重現通過。核心開關來自共用重播，非完整獨立交易引擎。';
  auditTable('guardRecoveryHistory',['訊號日','核心開關','上漲廣度','前日回撤','原規則事件','弱勢RS20排名','配置上限'],p.historical_signals.slice(-20).map(s=>[s.date,s.gate?'開':'關',pct(s.adv),pct(s.prior_drawdown40),s.accepted?'成立':'未成立',s.ranked.join('、')||'—',s.accepted?pct(s.allocation_fraction):'—']));
 }catch{el('guardRecoveryStatus').textContent='復甦每日訊號尚未核實或報告讀取失敗；禁止推定為無交易。';el('guardRecoveryDetails').textContent='';el('guardRecoveryHistory').replaceChildren();}
}
guardRecoverySignal();

auditPanel('guardLedger','<h2>整數股接續帳本（模型）</h2><p id="guardIntegerStatus">核對中…</p><div class="scroll"><table id="guardIntegerHoldings"></table></div><a id="guardIntegerDownload" download>下載整數股接續帳本 JSON</a><p>整數股與現金由已核對模型事件重算，並非券商庫存或正式委託。</p>');
auditPanel('guardLedger','<h2>整數股逐筆交易（模型）</h2><p id="guardIntegerOrdersStatus"></p><div class="scroll"><table id="guardIntegerOrders"></table></div>');
auditPanel('guardLedger','<h2>整數股每日資產帳本（模型）</h2><p id="guardIntegerDailyStatus"></p><div class="scroll"><table id="guardIntegerDaily"></table></div>');
let guardTradeOrders=[],guardHistoricalTrades=[],guardTradeDay=null,guardArchiveStatus='讀取中',guardTradeVisible=100;
const guardTradeHeaders=['成交或委託日／時間','標的／部位','動作／原因','觸發價','模型價格','原引擎試算金額／股數','賣出報酬／淨損益'];
const guardReason={not_touched:'未觸價',open:'開盤進場',stop:'停損',time:'持有期限',gap_stop:'跳空停損',slot_guard:'名額保護',market_failure:'市場失敗',locked_limit_down:'跌停待賣'};
const guardSourceLabel={core:'歷史核心內層',side:'歷史原反彈',recovery:'歷史新復甦（AC V1）'};
const guardNum=n=>Number.isFinite(n)?n.toLocaleString('zh-TW',{maximumFractionDigits:2}):'—';
const guardSourceNav={"core":59.01686660535409,"side":54.84869637709646,"recovery":106.450081180164};
const guardOpeningCore={"2377":[0.0010894450092041536,0.08375448992026932],"3005":[0.003496609759107862,0.12187362069478523],"6116":[0.010020914546439195,0.07523493090044954],"8358":[0.0029689314360922974,0.0791073624778881]};
function sourceTradeProjection(rows,referenceNav,openingCore,sideMetadata=[]){
 const map=new Map(Object.entries(openingCore).map(([code,[q,cost]])=>['core:'+code,{q,cost}]));
 const times=m=>Number.isInteger(m)?String(9+Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0'):null;
 const result=rows.map(([date,minute,code,sleeve,action,price,normalizedQuantity,normalizedGross,normalizedNet,reason],index)=>({date,minute,code,sleeve,source:sleeve,action,price,normalizedQuantity,normalizedGross,normalizedNet,reason,index}));
 const chronological=[...result].sort((a,b)=>a.date.localeCompare(b.date)||a.sleeve.localeCompare(b.sleeve)||String(a.minute??'').localeCompare(String(b.minute??''))||a.index-b.index);
 for(const o of chronological){
  const key=o.sleeve+':'+o.code,q=o.normalizedQuantity,gross=q*o.price;
  const cash=Number.isFinite(o.normalizedNet)?o.normalizedNet:gross*(o.action==='BUY'?1.0014275:.9955725);
  const lot=map.get(key);
  o.referenceNav=referenceNav[o.sleeve];o.sourceCash=cash;o.sourceGross=gross;o.sourcePnl=null;o.sourceReturn=null;
  if(o.sleeve==='side'){
   const candidates=sideMetadata.filter(t=>t.date===o.date&&String(t.code)===o.code&&t.side===o.action&&times(t.minute)===o.minute&&Math.abs(t.price-o.price)<1e-6&&Math.abs(t.quantity-q)<1e-10&&t.filled===true);
   if(candidates.length===1){o.signal=candidates[0].signal;o.reason=candidates[0].reason}
  }
  if(o.action==='BUY'){map.set(key,{q:(lot?.q||0)+q,cost:(lot?.cost||0)+cash,unknown:lot?.unknown===true});continue;}
  if(!lot||lot.q+1e-10<q||lot.q<=0||lot.unknown){if(lot&&lot.q>q)map.set(key,{q:lot.q-q,cost:0,unknown:true});else map.delete(key);continue;}
  const basis=lot.cost*Math.min(1,q/lot.q);
  if(basis>0){o.sourcePnl=cash-basis;o.sourceReturn=o.sourcePnl/basis;}
  lot.cost-=basis;lot.q-=q;
  if(lot.q<=1e-10)map.delete(key);
 }
 return result;
}
const guardTrialCapital=()=>{const x=Number(el('guardTradeCapital').value);return Number.isFinite(x)&&x>0?x:null};
const guardExtraReasons={reversal_entry:'反轉進場',dynamic_weak:'反轉轉弱出場',a62_weak:'反轉轉弱出場',cycle_expiry:'反轉週期到期',a87_intraday_stop:'反轉盤中停損'};

function reconcileGuardLots(orders){
 const lots=new Map();
 const trades=orders.map(o=>{
  const key=o.sleeve+':'+o.code,lot=lots.get(key);
  let pnl=null,pnlRate=null;
  if(o.action==='BUY'&&o.shares>0&&Number.isFinite(o.gross)&&Number.isFinite(o.fee)){
   lots.set(key,{
    q:(lot?.q||0)+o.shares,
    cost:(lot?.cost||0)+o.gross+o.fee,
    firstBuy:lot?.firstBuy??o
   });
  }
  if(o.action==='SELL'&&lot&&o.shares>0&&o.shares<=lot.q&&Number.isFinite(o.gross)&&Number.isFinite(o.fee)){
   const cost=lot.cost*o.shares/lot.q;
   pnl=o.gross-o.fee-cost;pnlRate=cost>0?pnl/cost:null;lot.q-=o.shares;lot.cost-=cost;
   if(!lot.q)lots.delete(key);
  }
  return {...o,source:'continuation',pnl,pnlRate};
 });
 return {lots,trades};
}
function guardLiveTradeRows(){
 return reconcileGuardLots(guardTradeOrders).trades;
}
function guardTradeFiltered(){
 const day=el('guardTradeDate').value,q=el('guardTradeSearch').value.trim(),year=el('guardTradeYear').value,month=el('guardTradeMonth').value,filter=el('guardTradeFilter').value,source=el('guardTradeSource').value;
 return [...guardLiveTradeRows(),...guardHistoricalTrades].filter(o=>(!day||o.date<=day)&&(!q||stockLabel(o.code).includes(q))&&(!year||o.date.startsWith(year))&&(!month||o.date.startsWith(month))&&(!filter||o.action===filter)&&(!source||o.source===source))
 .sort((a,b)=>b.date.localeCompare(a.date)||String(b.minute??'').localeCompare(String(a.minute??'')));
}
function guardTradeRows(orders){
 const capital=guardTrialCapital();
 return orders.map(o=>{
  const live=o.source==='continuation',action=o.action==='BUY'?'買入':o.action==='SELL'?'賣出':'未成交';
  const name=live?'Guard B 接續（'+(o.sleeve==='core'?'核心':o.sleeve==='recovery'?'新復甦':'原反彈')+'）':o.sleeve==='core'?'核心（歷史內層）':o.sleeve==='side'?'反轉（Ratio175 原引擎）':'新復甦（AC V1 原引擎）';
  const scale=!live&&capital&&o.referenceNav>0?capital/o.referenceNav:null;
  const gross=live?o.gross:scale?o.sourceGross*scale:null;
  const shares=live?o.shares:scale?o.normalizedQuantity*scale:null;
  const pnl=live?o.pnl:scale&&Number.isFinite(o.sourcePnl)?o.sourcePnl*scale:null;
  const rate=live?o.pnlRate:o.sourceReturn;
  const qty=[Number.isFinite(gross)?cashfmt(gross)+' 元':null,Number.isFinite(shares)?cashfmt(shares)+' 股':null].filter(Boolean).join('\n')||'—';
  const gain=Number.isFinite(pnl)&&Number.isFinite(rate)?pct(rate)+'\n'+cashfmt(pnl)+' 元':'—';
  const why=guardReason[o.reason]||guardExtraReasons[o.reason]||(o.reason?'來源原因未翻譯':'');
  return [o.date+(o.minute?' '+o.minute:'')+(o.signal?'\n訊號日 '+o.signal:''),stockLabel(o.code)+'\n'+name,[action,o.action==='NOT_FILLED'?'未成交':'模型成交',why].filter(Boolean).join('\n'),guardNum(o.trigger??o.level),guardNum(o.price),qty,gain];
 });
}
function renderGuardTrades(){
 const list=guardTradeFiltered();
 auditTable('guardTradesMain',guardTradeHeaders,guardTradeRows(list.slice(0,guardTradeVisible)));
 el('guardTradeCount').textContent='共 '+list.length.toLocaleString('zh-TW')+' 筆｜顯示 '+Math.min(list.length,guardTradeVisible).toLocaleString('zh-TW')+' 筆';
 el('guardTradeMore').hidden=guardTradeVisible>=list.length;
}
function guardTradeOptions(){
 const all=[...guardTradeOrders,...guardHistoricalTrades],date=el('guardTradeDate'),oldDate=date.value,m=el('guardTradeMonth'),y=el('guardTradeYear'),prevM=m.value,prevY=y.value;
 const wasLatest=!oldDate||oldDate===date.options[0]?.value;
 const dates=[...new Set([guardTradeDay,...all.map(o=>o.date)].filter(Boolean))].sort().reverse();
 date.replaceChildren(...dates.map(x=>new Option(x,x)));if(!wasLatest&&dates.includes(oldDate))date.value=oldDate;
 const years=[...new Set(all.map(o=>o.date.slice(0,4)))].sort().reverse(),months=[...new Set(all.filter(o=>!prevY||o.date.startsWith(prevY)).map(o=>o.date.slice(0,7)))].sort().reverse();
 y.replaceChildren(new Option('全部年度',''),...years.map(x=>new Option(x,x)));if(years.includes(prevY))y.value=prevY;
 m.replaceChildren(new Option('全部月份',''),...months.map(x=>new Option(x,x)));if(months.includes(prevM))m.value=prevM;
 el('guardOrderSummary').textContent=(guardTradeDay?'Guard B 接續至 '+guardTradeDay+'：'+guardTradeOrders.length+' 筆。':'最新接續帳本核對中或未通過。')+' 歷史來源：'+guardArchiveStatus+'。歷史金額與股數按各原引擎 2026-11-20 淨值及輸入本金同比換算，賣出損益含費稅；非 Guard B 整戶歷史成交。最新接續帳本維持原300萬元起算，不隨試算本金改變。';
 renderGuardTrades();
}
function updateGuardTrades(orders,day){guardTradeOrders=orders;guardTradeDay=day;guardTradeOptions()}
async function loadGuardHistoricalTrades(){
 try{
  const r=await fetch(new URL('./historical-source-trades.json',import.meta.url),{cache:'no-store'});if(!r.ok)throw Error('HTTP '+r.status);
  const d=await r.json(),counts={core:0,side:0,recovery:0};
  if(d.scope!=='historical_source_transactions_not_guard_whole_account'||d.route!=='OLHC'||d.rows.length!==3057)throw Error('archive schema');
  const orders=d.rows.map(([date,minute,code,sleeve,action,price,normalizedQuantity,normalizedGross,normalizedNet,reason])=>{
   if(!(sleeve in counts)||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^\d{4}$/.test(code)||!['BUY','SELL'].includes(action)||!(price>0)||!(normalizedQuantity>0))throw Error('archive row');counts[sleeve]++;
   return {date,minute,code,sleeve,source:sleeve,action,price,normalizedQuantity,normalizedGross,normalizedNet,reason};
  });
  if(counts.core!==2947||counts.side!==72||counts.recovery!==38)throw Error('archive counts');
  const meta=await fetch(new URL('../c30/reversal-history.json',import.meta.url),{cache:'no-store'}).then(r=>r.ok?r.json():null).catch(()=>null);
  guardHistoricalTrades=sourceTradeProjection(d.rows,guardSourceNav,guardOpeningCore,Array.isArray(meta?.orders)?meta.orders:[]);guardArchiveStatus='3,057 筆（核心 2,947／原反彈 72／新復甦 38）';
 }catch(e){guardHistoricalTrades=[];guardArchiveStatus='讀取失敗：'+e.message}
 guardTradeOptions();
}
const resetGuardTrades=()=>{guardTradeVisible=100;renderGuardTrades()};
el('guardTradeSearch').oninput=el('guardTradeMonth').onchange=el('guardTradeFilter').onchange=el('guardTradeSource').onchange=resetGuardTrades;
el('guardTradeDate').onchange=resetGuardTrades;
el('guardTradeCapital').oninput=()=>{renderGuardTrades()};
el('guardTradeYear').onchange=()=>{guardTradeVisible=100;el('guardTradeMonth').value='';guardTradeOptions()};
el('guardTradeMore').onclick=()=>{guardTradeVisible+=200;renderGuardTrades()};
el('guardTradeCsv').onclick=()=>{const data=[guardTradeHeaders,...guardTradeRows(guardTradeFiltered())].map(r=>r.map(c=>'"'+String(c??'').replaceAll('"','""')+'"').join(',')).join('\r\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+data],{type:'text/csv;charset=utf-8'}));a.download='GuardB_交易紀錄.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
loadGuardHistoricalTrades();
let guardIntegerGeneration=0;
async function guardIntegerBook(){
 const gen=++guardIntegerGeneration;
 const read=async p=>{const r=await fetch(new URL(p,import.meta.url),{cache:'no-store'});if(!r.ok)throw Error('read failed');return r.json()};
 const statuses=['guardIntegerStatus','guardIntegerOrdersStatus','guardIntegerDailyStatus'];
 const tables=['guardIntegerHoldings','guardIntegerOrders','guardIntegerDaily'];
 const clear=()=>{for(const id of tables)el(id).replaceChildren();el('guardIntegerDownload').removeAttribute('href')};
 clear();updateGuardTrades([],null);for(const id of statuses)el(id).textContent='核對中…';
 try{
  const [p,c,paper]=await Promise.all([read('./integer-continuation.json'),read('../c26/data/forward-status.json'),read('./paper-history.json').catch(()=>null)]);
  if(gen!==guardIntegerGeneration)return;
  if(paper?.scope==='independent_integer_paper_history'&&paper.status==='paper_history_ready'&&paper.execution_ready===false&&paper.orders_published===false&&paper.as_of<=c.full_market_last_verified){
   const m=paper.models?.find(x=>x.route==='OLHC'),last=m?.daily?.at(-1);
   if(last&&last.date===paper.as_of&&m.as_of===paper.as_of&&Number.isFinite(last.cash)&&last.cash>=0&&Math.abs(last.cash+last.stock_value-last.nav)<.01&&last.holdings.every(h=>Number.isSafeInteger(h.shares)&&h.shares>0&&Number.isFinite(h.avg)&&h.avg>0)){
    const current=paper.as_of===c.full_market_last_verified&&paper.source_sha256===c.sha256_gzip&&paper.trade_date===c.next_exchange_trade_date;
    const msg='獨立整數股模型帳本截至 '+paper.as_of+'｜'+(current?'已接續最新收盤':'尚未接續最新行情，保留最後有效帳本')+'｜現金 '+cashfmt(last.cash)+' 元｜資產 '+cashfmt(last.nav)+' 元｜非券商成交';
    for(const id of statuses)el(id).textContent=msg;
    auditTable('guardIntegerHoldings',['股票','策略','模型股數','均成本','收盤','市值','權重'],last.holdings.map(h=>[stockLabel(h.code),h.sleeve==='core'?'核心':h.sleeve==='recovery'?'恢復':'反彈',h.shares,h.avg.toFixed(2),h.mark.toFixed(2),cashfmt(h.market_value),pct(h.weight)]));
    updateGuardTrades(m.orders.map(o=>({...o,minute:o.phase==='OPEN'?'09:00（模型）':null})),paper.as_of);
    auditTable('guardIntegerOrders',['日期','股票','策略','狀態','價格','股數','費用','現金'],m.orders.map(o=>[o.date,stockLabel(o.code),o.sleeve==='core'?'核心':o.sleeve==='recovery'?'恢復':'反彈',o.action==='NOT_FILLED'?'未成交':o.action==='BUY'?'模型買入':'模型賣出',o.price??'—',o.shares,cashfmt(o.fee),cashfmt(o.cash_after)]));
    auditTable('guardIntegerDaily',['日期','持股檔數','現金','持股市值','總資產','日報酬','回撤'],m.daily.map(d=>[d.date,d.holdings.length,cashfmt(d.cash),cashfmt(d.stock_value),cashfmt(d.nav),pct(d.daily_return),pct(d.drawdown)]));
    el('guardIntegerDownload').href=new URL('./paper-history.json',import.meta.url);
    el('guardIntegerDownload').textContent='下載獨立整數股帳本 JSON（截至 '+paper.as_of+'）';
    return;
   }
  }
  if(gen!==guardIntegerGeneration)return;
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  if(p.scope!=='conditional_integer_continuation'||p.execution_ready!==false||p.orders_published!==false||p.status!=='conditional_integer_ledger_ready'||p.as_of!==c.full_market_last_verified||p.trade_date!==c.next_exchange_trade_date||p.source_sha256!==c.sha256_gzip||today>p.trade_date)throw Error(p.status==='blocked'?p.reason:'帳本未追上最新行情');
  const m=p.models.find(x=>x.route==='OLHC'),last=m?.daily?.at(-1);
  if(!last||last.date!==p.as_of||!Number.isFinite(last.cash)||last.cash<0||!last.holdings.every(h=>Number.isSafeInteger(h.shares)&&h.shares>0)||Math.abs(last.cash+last.stock_value-last.nav)>.01)throw Error('整數股帳本驗證失敗');
  const msg='資料截至 '+p.as_of+'｜'+p.trade_date+' 盤前｜現金 '+cashfmt(last.cash)+' 元｜資產 '+cashfmt(last.nav)+' 元｜非正式委託';
  for(const id of statuses)el(id).textContent=msg;
  auditTable('guardIntegerHoldings',['股票','策略','模型股數','收盤','市值','權重'],last.holdings.map(h=>[h.code+' '+(names[h.code]||''),h.sleeve==='core'?'核心':h.sleeve==='recovery'?'新復甦':'原反彈',h.shares,Number(h.mark).toFixed(2),cashfmt(h.market_value),pct(h.weight)]));
  // An open timestamp is displayed only when the verified model opening proof agrees.
  const openReport=await read('./physical-forward.json').catch(()=>null);
  if(gen!==guardIntegerGeneration)return;
  const openModel=openReport?.status==='opening_execution_reconciled'&&openReport.as_of===p.as_of&&openReport.source_sha256===p.source_sha256?openReport.models?.find(x=>x.route==='OLHC'):null;
  updateGuardTrades(m.orders.map(o=>({...o,minute:o.action!=='NOT_FILLED'&&openModel?.orders?.some(t=>t.date===o.date&&t.code===o.code&&t.action===o.action&&t.shares===o.shares&&Math.abs(t.price-o.price)<1e-6)?'09:00':null})),p.as_of);
  auditTable('guardIntegerOrders',['日期','股票','策略','狀態','價格','股數','費用','現金'],m.orders.map(o=>[o.date,o.code+' '+(names[o.code]||''),o.sleeve==='core'?'核心':o.sleeve==='recovery'?'新復甦':'原反彈',o.action==='BUY'?'模型買入':o.action==='SELL'?'模型賣出':'未成交',o.price??'—',o.shares,cashfmt(o.fee),cashfmt(o.cash_after)]));
  auditTable('guardIntegerDaily',['日期','持股檔數','現金','持股市值','總資產','日報酬','回撤'],m.daily.map(d=>[d.date,d.holdings.length,cashfmt(d.cash),cashfmt(d.stock_value),cashfmt(d.nav),pct(d.daily_return),pct(d.drawdown)]));
  el('guardIntegerDownload').href=new URL('./integer-continuation.json',import.meta.url);
  el('guardIntegerDownload').textContent='下載整數股接續帳本 JSON';
 }catch(e){
  if(gen!==guardIntegerGeneration)return;clear();for(const id of statuses)el(id).textContent='整數股接續未通過｜'+String(e.message);
  try{
   const saved=await read('./last-verified-integer-continuation.json');
   if(gen!==guardIntegerGeneration)return;
   if(saved.model==='Guard10-B'&&saved.status==='conditional_integer_ledger_ready'&&saved.execution_ready===false&&saved.orders_published===false&&saved.models?.every(m=>m.daily?.at(-1)?.date===saved.as_of)){
    el('guardIntegerDownload').href=new URL('./last-verified-integer-continuation.json',import.meta.url);
    el('guardIntegerDownload').textContent='下載最後有效帳本（'+saved.as_of+'，非今日策略）';
   }
  }catch{}
 }
}
guardIntegerBook();

let guardActionGen=0,guardQuoteTimer;
// A virtual model snapshot is not an inventory or an executable order.
function renderVirtualAllocation(v,c,p,next){
 if(v?.scope!=='virtual_source_allocation_audit'||v.status!=='virtual_model_audit_ready'||v.signal_date!==c.full_market_last_verified||v.trade_date!==c.next_exchange_trade_date||v.source_sha256!==c.sha256_gzip||v.execution_ready!==false||v.orders_published!==false||v.physical_account_verified!==false||v.production_policy_changed!==false||next?.signal_date!==v.signal_date||next.trade_date!==v.trade_date||next.source_sha256!==v.source_sha256||next.status!=='conditional_plan_ready'||next.execution_ready!==false||next.orders_published!==false)return false;
 const last=v.paths?.find(x=>x.route==='OLHC')?.days?.at(-1),plan=next.paths?.find(x=>x.route==='OLHC');
 if(!last||last.date!==v.signal_date||!plan||!Array.isArray(last.holdings)||last.holdings.length!==plan.holdings.length||!Number.isFinite(last.virtual_nav)||!Number.isFinite(last.virtual_cash))return false;
 const fmt=n=>Number.isFinite(n)?n.toLocaleString('zh-TW',{maximumFractionDigits:2}):'—';
 const same=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-5;
 const rows=last.holdings.map(h=>{const q=plan.holdings.find(x=>x.code===h.code&&x.sleeve===h.sleeve);if(!q||!same(q.model_quantity,h.equivalent_shares)||!same(q.mark,h.close_reference))return null;return [stockLabel(h.code)+'\n'+(h.sleeve==='core'?'核心':'恢復'),'原模型目標 '+fmt(h.equivalent_shares)+' 股（非庫存）','不可由虛擬配置估算','未發布','基礎觀察價 '+fmt(q.base_stop),'未發布','來源買入價 '+fmt(q.entry_price)+'｜昨收 '+fmt(h.close_reference)];});
 if(rows.some(r=>!r))return false;
 const headers=['標的','原模型等效股數','實際損益','買入股數','風控參考','賣出股數','來源資料'];
 auditTable('guardQuickTable',headers,rows);
 for(const tr of [...el('guardQuickTable').tBodies[0].rows])for(const [j,td] of [...tr.cells].entries())td.dataset.label=headers[j];
 el('guardActionTitle').textContent=v.trade_date+'｜原模型最新訊號・實際帳本未通過';
 el('guardActionStatus').textContent='原模型有最新資料；整數股持股、成交及買賣股數尚未對帳。';
 el('guardActionCash').textContent='虛擬模型截至 '+v.signal_date+'｜模型總資產 '+fmt(last.virtual_nav)+' 元｜模型現金 '+fmt(last.virtual_cash)+' 元（非可用交易現金）';
 el('guardActionNote').textContent='原模型資金調度與實際股票成交分開記錄。'+(p.integer_blocker?.reason||p.reason||'實際帳本待核對');
 el('guardActionDownload').href=new URL('./virtual-allocation.json',import.meta.url);
 el('guardActionDownload').textContent='下載原模型配置稽核（非委託）';
 el('guardQuoteRefresh').disabled=true;
 return true;
}
function renderBlockedSnapshot(s,p,gen,risk=null,paper=null){
 const fmt=v=>Number.isFinite(v)?v.toLocaleString('zh-TW',{minimumFractionDigits:2,maximumFractionDigits:2}):'—';
 const signed=v=>(v>=0?'+':'')+fmt(v);
 const cost=h=>fmt(h.first)+'／'+fmt(h.avg);
 const label=h=>stockLabel(h.code)+'\n'+(h.sleeve==='core'?'核心':'恢復')+'｜模型 '+cashfmt(h.shares)+' 股';
 const pnl=(h,mark)=>signed((mark*.9955725/h.avg-1)*100)+'%\n'+signed((mark*.9955725-h.avg)*h.shares)+' 元';
 const headers=['標的／現價','首次買入價／均成本','估算淨損益','買入股數','觸發價／動作','賣出股數','狀態'];
 const detailHeaders=['標的／行情','計畫日動作','配置目標（非委託）','首次買入／均成本','估算淨損益','模型持股','停損／停利'];
 const matched=risk?.scope==='partial_holding_risk_observation'&&risk.status==='partial_risk_ready'&&risk.signal_date===s.date&&risk.trade_date===s.trade&&risk.source_sha256===p.source_sha256&&risk.execution_ready===false&&risk.orders_published===false&&risk.allocation_orders_published===false?risk.paths?.find(x=>x.route===s.route):null;
 const decision=h=>matched?.positions?.find(x=>x.code===h.code&&x.sleeve===h.sleeve&&x.shares===h.shares&&x.base_stop===h.base_stop_reference&&x.execution_ready===false&&x.orders_published===false);
 const confirmedRecovery=h=>{const x=decision(h);return h.sleeve==='recovery'&&x?.conditional_sell_shares===h.shares&&['HOLD_WITH_STOP','SELL_OPEN_IF_TRADABLE','SELL_STOP_OR_CLOSE_IF_TRADABLE'].includes(x.action)?x:null;};
 const confirmedCore=h=>{const x=decision(h);return h.sleeve==='core'&&x?.action==='CORE_INITIAL_RISK_OBSERVATION'&&x.source_method==='HOLD'&&x.risk_seed?x:null;};
 const scheduledExit=h=>{const x=confirmedCore(h)?.source_exit;return x&&['SELL_OPEN','SELL_LIMIT','SELL_MOC'].includes(x.method)&&x.conditional_shares===h.shares?x:null;};
 const exitText=h=>{const x=scheduledExit(h);return !x?'':x.method==='SELL_OPEN'?'開盤可成交則退出':x.method==='SELL_MOC'?'收盤可成交則退出':'限價 '+fmt(x.trigger_price)+' 元，觸價且可成交則退出';};
 const coreInfo=h=>{const x=confirmedCore(h);if(!x)return '';return (exitText(h)?exitText(h)+'；':'來源續抱；')+'基礎停損 '+fmt(h.base_stop_reference)+' 元（初始）'+(x.restoration?.reason==='prior_close_below_reduction_price'?'；復倉未成立：昨收低於前次減碼價 '+fmt(x.restoration.prior_sale_price):x.restoration?.status==='none'?'；無待復倉部位':'；復倉待核對')+'；開盤後核對進階門檻';};
 const pp=paper?.scope==='conditional_integer_paper_plan'&&paper.status==='paper_plan_ready'&&paper.policy==='guardb_paper_next_open_v1'&&paper.signal_date===s.date&&paper.trade_date===s.trade&&paper.source_sha256===p.source_sha256&&paper.execution_ready===false&&paper.orders_published===false?paper.paths?.find(x=>x.route===s.route):null;
 const partialOnly=s.partial_observation===true;
 const original=s.original_comparison;
 const compare=el('guardOriginalCompare');compare.hidden=true;el('guardOriginalCompareTable').replaceChildren();el('guardOriginalCompareNote').textContent='';
 if(original?.date===s.date&&Number.isFinite(original.nav_twd)&&Number.isFinite(original.estimated_cash)&&Array.isArray(original.holdings)&&original.holdings.every(h=>typeof h.code==='string'&&Number.isFinite(h.quantity)&&h.quantity>0&&Number.isFinite(h.mark)&&h.mark>0)&&new Set(original.holdings.map(h=>h.code)).size===original.holdings.length){
  const refs=new Map(original.holdings.map(h=>[h.code,h])),physical=new Map(s.rows.map(h=>[h.code,h]));
  const codes=[...new Set([...refs.keys(),...physical.keys()])];
  const rows=codes.map(code=>{const o=refs.get(code),h=physical.get(code);return [stockLabel(code),fmt(o?.quantity??0),cashfmt(h?.shares??0),signed((h?.shares??0)-(o?.quantity??0)),o?fmt(o.mark):'—'];});
  const differing=codes.filter(code=>Math.abs((refs.get(code)?.quantity??0)-(physical.get(code)?.shares??0))>=1).length;
  compare.hidden=false;compare.open=Boolean(differing);
  el('guardOriginalCompareNote').textContent='原始模型截至 '+s.date+'｜等效資產 '+cashfmt(original.nav_twd)+' 元｜估計現金 '+cashfmt(original.estimated_cash)+' 元。'+(differing?'與網頁整數帳本存在 '+differing+' 檔股數差異。':'股數差異均小於 1 股。')+' 原始等效股數包含虛擬風險池換算，不是可下單股數，不自動補買或覆蓋帳本。';
  auditTable('guardOriginalCompareTable',['標的','原始等效股數','網頁模型股數','網頁－原始','原始昨收'],rows);
 }
 const topup=s.original_topup;
 const flag=topup?.pending_flag_evidence,prefix=topup?.compiled_prefix_observations;
 const topupValid=partialOnly&&topup?.signal_date===s.date&&topup.trade_date===s.trade&&topup.execution_ready===false&&topup.orders_published===false&&flag?.status==='flags_captured'&&flag.signal_date===s.date&&flag.trade_date===s.trade&&flag.execution_ready===false&&flag.orders_published===false&&prefix?.status==='observations_captured'&&prefix.signal_date===s.date&&prefix.trade_date===s.trade&&prefix.execution_ready===false&&prefix.orders_published===false&&Array.isArray(prefix.held)&&Array.isArray(flag.held_codes)&&Number.isFinite(flag.target_fraction)&&flag.target_fraction>=0&&flag.target_fraction<=1&&Number.isFinite(flag.stock_cap)&&flag.stock_cap>0&&flag.stock_cap<=1;
 const topupText=h=>{
  if(!topupValid||h.sleeve!=='core'||!flag.held_codes.includes(h.code))return '';
  const x=prefix.held.find(v=>v.code===h.code);
  if(!x||!Number.isFinite(x.prior_weight)||x.prior_weight<0)return '';
  if(!flag.enabled||!flag.rebalance)return '原始加碼分支未啟用';
  return '原始加碼：開盤後計算｜內層昨收權重 '+pct(x.prior_weight)+'／單股上限 '+pct(flag.stock_cap)+'｜原始內層目標 '+pct(flag.target_fraction)+'；須依開盤價、先前退出與可用資金計算，非已發布買單';
 };
 const watch=s.original_watchlist;
 const watchValid=partialOnly&&watch?.scope==='original_runtime_watchlist'&&watch.status==='source_watchlist_captured'&&watch.signal_date===s.date&&watch.trade_date===s.trade&&watch.prior_price_verified===true&&watch.execution_ready===false&&watch.orders_published===false&&watch.exact_entry_verified===false&&watch.quantity_verified===false&&Array.isArray(watch.candidates)&&watch.candidates.every(x=>typeof x.code==='string'&&/^\d{4,6}$/.test(x.code)&&Number.isFinite(x.prior_mark)&&x.prior_mark>0)&&new Set(watch.candidates.map(x=>x.code)).size===watch.candidates.length;
 const watchRows=watchValid?watch.candidates:[];
 const watchRank=x=>[x.original_rank?'原排名 '+x.original_rank:'',x.daily_rank?(watch.old_open_preselected?'日線備援排名 ':'日線排名 ')+x.daily_rank:'',x.intraday_rank?'盤中排名 '+x.intraday_rank:''].filter(Boolean).join('／');
 const watchPrices=x=>{
  const valid=v=>Number.isFinite(v)&&v>0;
  const conditions=Array.isArray(x.original_price_observations)?x.original_price_observations:[];
  return conditions.filter(v=>['A_open','A61_daily','A55_C','A55_B','A61_C','A61_B'].includes(v.route)&&valid(v.price_cap)&&(!('arm_price' in v)||valid(v.arm_price))&&(!('reclaim_price' in v)||valid(v.reclaim_price)&&v.reclaim_price<=v.price_cap)).map(v=>{
   const label=v.route==='A_open'?'原開盤 A':v.route==='A61_daily'?'A61 日線開盤':v.route.endsWith('_B')?'B 回升':'C 跌深回升';
   return label+'：'+(valid(v.arm_price)?'先觸及 '+fmt(v.arm_price)+'；':'')+(valid(v.reclaim_price)?'收復 '+fmt(v.reclaim_price)+'；':'')+'上限 '+fmt(v.price_cap)+' 元'+(v.prior_filter_passed===false?'（前日過濾未通過）':'');
  }).join('\n');
 };
 const accountOK=pp&&Math.abs(pp.opening_cash-s.cash)<.01&&Math.abs(pp.opening_nav-s.nav)<.01&&pp.positions?.length===s.rows.length&&pp.allocation?.length===0&&s.rows.every(h=>h.delta===0)&&s.rows.every(h=>pp.positions.some(x=>x.code===h.code&&x.sleeve===h.sleeve&&x.shares===h.shares&&Math.abs(x.avg-h.avg)<1e-6));
 const allocation=h=>accountOK?pp.allocation.find(x=>x.code===h.code&&x.sleeve==='core'&&x.prior_shares===h.shares&&x.target_shares===h.target&&x.requested_shares===Math.abs(h.delta)&&x.action===(h.delta>0?'BUY':'SELL')&&x.method==='NEXT_SESSION_OPEN_PROXY'&&x.status==='PENDING_MODEL_FILL'&&x.expires===s.trade&&Math.abs(x.reference_price-h.mark)<1e-5):null;
 const allocationText=h=>{const o=allocation(h);return o?'開盤條件'+(o.action==='BUY'?'加碼':'減碼')+'；昨收參考 '+fmt(o.reference_price)+' 元（非限價）；先核對風控及漲跌停，不保證成交':'';};
 const entries=accountOK&&Array.isArray(pp.entries)?pp.entries.filter(e=>e.expires===s.trade&&Number.isFinite(e.max_budget)&&e.max_budget>0&&Number.isSafeInteger(e.estimated_max_shares)&&e.estimated_max_shares>=0&&Number.isFinite(e.reference_price)&&e.reference_price>0):[];
 const entryText=e=>({BUY_OPEN:'開盤買入',BUY_STOP_BREAKOUT:'突破買入',BUY_LIMIT_PULLBACK:'回踩買入',BUY_MOC:'收盤買入',PRIOR_HIGH:'突破前高復倉',MAX_OFFICIAL_REFERENCE_AND_PRIOR_SALE:'突破正式參考價與前次賣出價復倉',OFFICIAL_REFERENCE:'正式參考價復倉'})[e.method]||e.method;
 const entryCondition=e=>entryText(e)+(Number.isFinite(e.trigger_price)?'｜觸發 '+fmt(e.trigger_price)+' 元':'｜參考 '+fmt(e.reference_price)+' 元')+'｜額度 '+cashfmt(e.max_budget)+' 元；實際股數受觸發價、資金及來源成交約束';
 const restore=h=>entries.find(e=>e.code===h.code&&e.sleeve===h.sleeve&&e.kind==='RESTORATION');
 const buy=h=>[allocation(h)?.action==='BUY'?'配置最多 '+cashfmt(allocation(h).requested_shares)+' 股（模型）':'',restore(h)?'復倉參考 '+cashfmt(restore(h).estimated_max_shares)+' 股':''].filter(Boolean).join('\n')||'無已發布買單';
 const state=h=>allocation(h)?'待開盤模型撮合；未成交不增加持股':h.delta?'配置差額 '+cashfmt(h.delta)+' 股（未下單）'+(confirmedCore(h)?'｜初始風控已重建':''):confirmedRecovery(h)?'已重建恢復退出條件｜模型第 '+confirmedRecovery(h).next_holding_session+'/15 日':confirmedCore(h)?'來源續抱；無配置加碼委託':'持股已核對；今日動作待驗';
 const stop=h=>{const x=confirmedRecovery(h);return x?(x.action==='SELL_OPEN_IF_TRADABLE'?'開盤可成交則退出（'+(x.open_reason||'風控')+'）': '≤ '+fmt(h.base_stop_reference)+'｜條件停損'+(x.close_exit_due?'；到期收盤退出':''))+'；跌停不能確認成交；無固定停利':confirmedCore(h)?coreInfo(h):'基礎觀察價 '+fmt(h.base_stop_reference)+'；'+(decision(h)?.source_method==='HOLD'?'核心來源續抱／完整風控待核':h.sleeve==='recovery'?'恢復策略風控待核':'核心完整風控待核對')+'；無固定停利';};
 const sell=h=>scheduledExit(h)?cashfmt(h.shares)+' 股（退出條件成立且可成交）':allocation(h)?.action==='SELL'?'最多 '+cashfmt(allocation(h).requested_shares)+' 股（模型）':confirmedRecovery(h)?cashfmt(h.shares)+' 股（條件成立且可成交）':'未發布';
 const quickRows=s.rows.map(h=>[label(h)+'\n昨收 '+fmt(h.mark),cost(h),pnl(h,h.mark)+'\n昨收估算',buy(h),[allocationText(h),restore(h)?entryCondition(restore(h)):'',stop(h),topupText(h)].filter(Boolean).join('\n'),sell(h),state(h)]);
 const freshEntries=entries.filter(e=>e.kind==='NEW_ENTRY');
 for(const e of freshEntries)quickRows.push([stockLabel(e.code)+'\n'+(e.sleeve==='core'?'核心新進場':'恢復新進場'),'尚未買入','—','參考 '+cashfmt(e.estimated_max_shares)+' 股',entryCondition(e),'—','待來源觸發（非成交）']);
 for(const x of watchRows)quickRows.push([stockLabel(x.code)+'\n原反彈觀察｜昨收 '+fmt(x.prior_mark),'—','—','待原引擎計算',[watchRank(x),watchPrices(x),'開盤／盤中資格及成交量待確認'].filter(Boolean).join('\n'),'—',x.already_held?'來源已持有；非新買單':'候選觀察；非委託']);
 auditTable('guardQuickTable',headers,quickRows);
 const detailRows=s.rows.map(h=>[label(h)+'\n昨收 '+fmt(h.mark),(confirmedRecovery(h)?stop(h)+'；條件賣出 '+cashfmt(h.shares)+' 股（模型）':'僅持股與風控觀察，禁止當成正式買賣指令'),allocation(h)?allocationText(h)+'；最多 '+cashfmt(allocation(h).requested_shares)+' 股':h.delta?cashfmt(h.target)+' 股（差額 '+cashfmt(h.delta)+'）':'—',cost(h),pnl(h,h.mark),cashfmt(h.shares)+' 股',[stop(h),restore(h)?entryCondition(restore(h)):''].filter(Boolean).join('\n')]);
 for(const e of freshEntries)detailRows.push([stockLabel(e.code),entryCondition(e),'參考 '+cashfmt(e.estimated_max_shares)+' 股','—','—','0 股','來源進場後重新計算']);
 for(const x of watchRows)detailRows.push([stockLabel(x.code)+'｜原反彈',[watchRank(x),watchPrices(x),'待當日原引擎驗證'].filter(Boolean).join('\n'),'未授權','—','—','—','非正式買入訊號']);
 auditTable('guardActionTable',detailHeaders,detailRows);
 for(const [i,row] of [...el('guardQuickTable').tBodies[0].rows].entries()){
  for(const [j,cell] of [...row.cells].entries())cell.dataset.label=headers[j];
  if(s.rows[i]){
   const h=s.rows[i],a=allocation(h),r=restore(h),top=topupText(h),cr=confirmedCore(h),rec=confirmedRecovery(h),exit=scheduledExit(h);
   const out=exit?[exitText(h)]:rec?[rec.action==='SELL_OPEN_IF_TRADABLE'?'開盤退出（'+(rec.open_reason==='market_failure'?'市場失敗':rec.open_reason||'風控')+'）':'≤ '+fmt(h.base_stop_reference)+' 停損',rec.close_exit_due?'到期收盤退出':'']:cr?['續抱','基礎停損 '+fmt(h.base_stop_reference)+'（觀察）','進階風控待開盤']:['基礎觀察價 '+fmt(h.base_stop_reference),'退出待核'];
   if(a?.action==='SELL')out.push(allocationText(h));
   const ins=[];
   if(a?.action==='BUY')ins.push(allocationText(h));
   if(r)ins.push(entryCondition(r));
   if(!a&&!r&&top.startsWith('原始加碼：'))ins.push('開盤後計算加碼','價位／股數待核');
   row.dataset.compactExit=out.filter(Boolean).join('\n');
   row.dataset.compactBuy=ins.join('\n');
   row.cells[2].classList.add(h.net_pnl>=0?'guardGain':'guardLoss');
  }
 }
 el('guardActionTitle').textContent=s.trade+(accountOK?'｜整數股條件模型計畫（開盤待撮合）':'｜盤前持股已核對・交易計畫受阻');
 el('guardActionStatus').textContent=accountOK?'獨立整數股模型｜依最近帳本持股及明確來源訊號；虛擬風險池調整不產生加碼。非券商委託；完整盤中接續尚未驗收。':partialOnly?'最新帳本已核對｜原反彈／加碼分支未完整驗證；下表僅為持股及條件風控觀察，非完整交易計畫。':'部分資料可用｜外層配置與成交帳本尚未一致，正式買賣股數未發布。';
 el('guardActionCash').textContent='模型帳本截至 '+s.date+'｜總資產 '+cashfmt(s.nav)+' 元｜現金 '+cashfmt(s.cash)+' 元';
 el('guardActionKpis').textContent='已核對持股 '+s.rows.length+' 檔｜未執行配置差額 '+s.rows.filter(h=>h.delta!==0).length+' 檔｜'+(partialOnly?'新進場與加碼尚未驗證':s.source_no_new_entry?'來源無新進場訊號（不等於無需操作）':'新進場候選 '+freshEntries.length+' 檔')+'｜復倉候選 '+entries.filter(e=>e.kind==='RESTORATION').length+' 檔'+(partialOnly?'｜原反彈觀察 '+(watchValid?watchRows.length+' 檔（非買單；原始內層名額 '+watch.slots+'，仍受整戶限制）':'待原引擎回傳'):'');
 el('guardActionNote').textContent='部分帳本由前日整數持股及當日已核對模型事件接續；非券商成交。'+s.events.map(e=>e.date+' '+stockLabel(e.code)+' '+(e.status==='NOT_FILLED'?'模型未成交':e.action==='BUY'?'模型買入':'模型賣出')+' '+e.shares+' 股、價格 '+fmt(e.price)+'（非券商成交）').join('；')+'。核心配置增加是目標差額，沒有成交，不可當作買入股數。原模型／實際模型關係：'+p.reason;
 el('guardActionDownload').href=new URL(accountOK?'./paper-plan.json':partialOnly?'./paper-ledger.json':'./candidate-ratio175/'+s.trade+'.json',import.meta.url);
 el('guardActionDownload').textContent=accountOK?'下載整數股條件模型計畫 JSON（非委託）':partialOnly?'下載最新已核對帳本 JSON（非委託）':'下載部分帳本稽核 JSON（非委託）';
 const btn=el('guardQuoteRefresh');
 el('guardQuoteStatus').textContent='昨收估算；開盤後更新現價及初始風控觀察';
 btn.disabled=false;
 const refresh=async()=>{
  if(gen!==guardActionGen||btn.disabled||document.hidden)return;
  const clock=new Date(Date.now()+28800000).toISOString().slice(0,16);
  if(clock<s.trade+'T09:00'){el('guardQuoteStatus').textContent='計畫日尚未開盤；顯示昨收估算';if(clock.slice(0,10)===s.trade)guardQuoteTimer=setTimeout(refresh,60000);return;}
  clearTimeout(guardQuoteTimer);btn.disabled=true;let count=0;const bars=new Map();
  try{
   for(const [i,h] of s.rows.entries()){
    if(gen!==guardActionGen)return;
    const previousRow=el('guardQuickTable').tBodies[0]?.rows[i];if(previousRow)previousRow.dataset.compactHit='0';
    let q;
    try{const data=await yahooBars(h.code,{force:true,date:s.trade});bars.set(h.code,data);q=summarizeSession(data.bars,s.trade,h.code,'SELL_STOP',h.base_stop_reference).quote;}catch{}
    if(!q||q.date!==s.trade||q.minute<'13:30:00'){const close=await officialClose(h.code,s.trade).catch(()=>null);if(close)q={...close,official:true};}
    if(gen!==guardActionGen)return;
    if(q?.date!==s.trade||!Number.isFinite(q.price)||q.price<=0)continue;
    const row=el('guardQuickTable').tBodies[0]?.rows[i],detail=el('guardActionTable').tBodies[0]?.rows[i];
    if(!row||!detail)continue;
    const markText=label(h)+'\n'+(q.official?'收盤 ':'現價 ')+fmt(q.price)+' '+(q.minute||'');
    row.dataset.compactHit='0';row.dataset.compactSide='SELL';
    const verified=confirmedRecovery(h),b=bars.get(h.code);if(verified&&b&&!b.stale){const hit=summarizeSession(b.bars,s.trade,h.code,verified.action==='SELL_OPEN_IF_TRADABLE'?'SELL_OPEN':'SELL_STOP',h.base_stop_reference);row.dataset.compactHit=String(Number(hit.state==='hit'&&!hit.incomplete));}
    row.cells[0].textContent=detail.cells[0].textContent=markText;
    row.cells[2].textContent=pnl(h,q.price)+'\n現價估算';detail.cells[4].textContent=pnl(h,q.price);
    row.cells[2].classList.remove('guardGain','guardLoss');row.cells[2].classList.add(q.price*.9955725>=h.avg?'guardGain':'guardLoss');count++;
   }
   if(gen!==guardActionGen)return;
   el('guardQuoteStatus').textContent='計畫日現價 '+count+'/'+s.rows.length+' 檔；未取得者保留昨收估算，非成交確認';
   const cores=s.rows.filter(h=>h.sleeve==='core');
   const positions=cores.map(confirmedCore);
   if(!cores.length||positions.some(x=>!x))return;
   const token=globalThis.C26DeviceFinMind?.activeToken?.()||globalThis.TWFinMindTokens?.activeToken?.()||'';
   const opens=cores.map(h=>{const d=bars.get(h.code);if(!d||d.stale)return null;const o=summarizeSession(d.bars,s.trade,h.code,'SELL_OPEN',null);return o.state==='hit'&&!o.incomplete&&o.minute==='09:00:00'&&Number.isFinite(o.observedPrice)?o.observedPrice:null;});
   if(!token||opens.some(x=>x===null)){el('guardQuoteStatus').textContent+='｜核心初始風控等待正式參考價及開盤資料';return;}
   const market=await Promise.all(cores.map(async(h,i)=>{try{const res=await fetch('/api/c26/private-feed/finmind',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({dataset:'TaiwanStockPriceLimit',data_id:h.code,date:s.trade}),cache:'no-store',signal:AbortSignal.timeout(22000)});if(!res.ok)return null;const q=await res.json();if(q.code!==h.code||q.date!==s.trade)return null;return {...q,open:opens[i],open_source:'dated_open_observation'};}catch{return null;}}));
   if(gen!==guardActionGen)return;
   if(market.some(x=>!x))return;
   const initial=openingProtection({positions,market,tradeDate:s.trade});
   if(initial.status!=='conditional_levels_ready')return;
   const names={warning_partial:'警戒減碼',hard_stop:'基礎停損',cycle_stop:'週期風控',tail:'尾端保護',restored_guard:'復倉風控',early_gap:'早期跳空保護',group:'群組減碼'};
   for(const x of initial.initial){
    const i=s.rows.findIndex(h=>h.code===x.code),row=el('guardQuickTable').tBodies[0]?.rows[i],detail=el('guardActionTable').tBodies[0]?.rows[i];
    if(!row||!detail)continue;
    const b=bars.get(x.code),hit=b&&!b.stale?summarizeSession(b.bars,s.trade,x.code,'SELL_STOP',x.level):null;row.dataset.compactHit=String(Number(hit?.state==='hit'&&!hit.incomplete&&!x.opening_locked&&!x.level_at_or_below_limit));row.dataset.compactSide='SELL';
    row.dataset.compactExit=[allocation(s.rows[i])?.action==='SELL'?allocationText(s.rows[i]):'',exitText(s.rows[i]),'≤ '+fmt(x.level)+' '+names[x.kind]+'（初始觀察）'].filter(Boolean).join('\n');
    row.cells[4].textContent=[allocationText(s.rows[i]),exitText(s.rows[i]),'≤ '+fmt(x.level)+' '+names[x.kind]+'（初始觀察）',topupText(s.rows[i])].filter(Boolean).join('\n');
    row.cells[5].textContent=scheduledExit(s.rows[i])?sell(s.rows[i])+'；初始風控約 '+cashfmt(x.illustrative_shares)+' 股':'約 '+cashfmt(x.illustrative_shares)+' 股（條件試算，非委託）';
    row.cells[6].textContent=state(s.rows[i])+(x.opening_locked?'｜開盤跌停，成交不能確認':'｜後續風控須依成交重算');
    detail.cells[6].textContent=stop(s.rows[i])+'；開盤初始 '+names[x.kind]+' '+fmt(x.level)+' 元；非正式委託';
   }
   el('guardQuoteStatus').textContent+='｜核心初始觀察門檻已計算';
  }finally{if(gen===guardActionGen){btn.disabled=false;const now=new Date(Date.now()+28800000).toISOString().slice(0,16);if(now.slice(0,10)===s.trade&&now.slice(11)>='09:00'&&now.slice(11)<'13:35')guardQuoteTimer=setTimeout(refresh,60000);}}
 };
 btn.onclick=refresh;refresh();
}
async function guardActionBook(){
 await namesReady;
 clearTimeout(guardQuoteTimer);el('guardQuoteRefresh').disabled=true;el('guardQuoteStatus').textContent='';
 const gen=++guardActionGen,read=async p=>{const r=await fetch(new URL(p,import.meta.url),{cache:'no-store'});if(!r.ok)throw Error('讀取失敗');return r.json()};
 el('guardActionTitle').textContent='今日買賣動作｜核對中';
 el('guardActionStatus').textContent='正式交易指令尚未驗證';
 el('guardActionCash').textContent='';el('guardActionNote').textContent='';
 el('guardOriginalCompare').hidden=true;el('guardOriginalCompareTable').replaceChildren();el('guardQuickTable').replaceChildren();el('guardActionTable').replaceChildren();el('guardActionKpis').replaceChildren();el('guardActionDownload').removeAttribute('href');el('guardActionDownload').textContent='下載條件動作 JSON';
 try{
  const [p,c,book,next]=await Promise.all([read('./action-plan.json'),read('../c26/data/forward-status.json'),read('./integer-continuation.json').catch(()=>null),read('./next-session.json').catch(()=>null)]);
  if(gen!==guardActionGen)return;
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  // The paper account is primary once its independently reconciled journal
  // agrees with the frozen plan. Legacy virtual/physical parity is diagnostic.
  try{
   const [paper,history,continuation]=await Promise.all([read('./paper-plan.json'),read('./paper-history.json'),read('./paper-continuation.json')]);
   if(gen!==guardActionGen)return;
   const fresh=x=>x?.source_sha256===c.sha256_gzip&&x.trade_date===c.next_exchange_trade_date&&x.execution_ready===false&&x.orders_published===false;
   if(today<=c.next_exchange_trade_date&&paperIntegrity(c,paper,history,continuation).ok){
    const route='OLHC',m=paper.paths.find(x=>x.route===route),b=history.models.find(x=>x.route===route),last=b?.daily?.at(-1);
    const same=(x,y)=>Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<.01;
    if(m&&last?.date===paper.signal_date&&same(last.cash,m.opening_cash)&&same(last.nav,m.opening_nav)&&same(last.cash+last.stock_value,last.nav)&&m.positions.length===last.holdings.length&&m.positions.every(h=>last.holdings.some(x=>x.code===h.code&&x.sleeve===h.sleeve&&x.shares===h.shares&&same(x.avg,h.avg)&&same(x.mark,h.mark)))){
     const snapshot={date:paper.signal_date,trade:paper.trade_date,route,cash:last.cash,nav:last.nav,rows:m.positions,events:b.orders.filter(e=>e.date===last.date),source_no_new_entry:paper.no_new_entry_signal};
     const risk={scope:'partial_holding_risk_observation',status:'partial_risk_ready',signal_date:paper.signal_date,trade_date:paper.trade_date,source_sha256:paper.source_sha256,execution_ready:false,orders_published:false,allocation_orders_published:false,paths:[{route,positions:m.positions.map(h=>h.risk)}]};
     renderBlockedSnapshot(snapshot,{source_sha256:paper.source_sha256,reason:'原始等效模型與整數股帳本分開運作'},gen,risk,paper);return;
    }
   }
   if(today<=c.next_exchange_trade_date&&continuation.status==='blocked'&&fresh(continuation)){
    const [ledger,prior,source,shared,recovery]=await Promise.all([read('./paper-ledger.json'),read('./paper-plans/'+c.full_market_last_verified+'.json'),read('./original-forward.json'),read('../c31/forward.json'),read('./recovery-forward.json')]);
    if(gen!==guardActionGen)return;
    const observation=observeBlockedPaper(prior,ledger,history,c,next,shared,source,recovery,continuation);
    const route='OLHC',m=observation.paths.find(x=>x.route===route);
    const snapshot={date:observation.signal_date,trade:observation.trade_date,route,cash:m.opening_cash,nav:m.opening_nav,rows:m.positions,events:m.previous_events.map(e=>({...e,date:observation.signal_date})),partial_observation:true,source_no_new_entry:false,original_watchlist:shared.checkpoint_plan?.guard_reversal_source?.original_runtime_watchlist,original_topup:shared.checkpoint_plan?.guard_topup_source,original_comparison:source.original_checkpoint_parity===true&&source.signal_date===observation.signal_date&&source.trade_date===observation.trade_date&&source.source_sha256===observation.source_sha256?source.paths.find(x=>x.route===route)?.rows?.at(-1):null};
    const risk={scope:'partial_holding_risk_observation',status:'partial_risk_ready',signal_date:observation.signal_date,trade_date:observation.trade_date,source_sha256:observation.source_sha256,execution_ready:false,orders_published:false,allocation_orders_published:false,paths:[{route,positions:m.positions.map(h=>h.risk)}]};
    renderBlockedSnapshot(snapshot,{source_sha256:observation.source_sha256,reason:continuation.reason},gen,risk,null);return;
   }
  }catch(e){if(gen!==guardActionGen)return;console.warn('Guard B primary paper account unavailable',e);}
  if(p.status==='blocked'&&p.scope==='conditional_action_plan'&&p.signal_date===c.full_market_last_verified&&p.trade_date===c.next_exchange_trade_date&&p.source_sha256===c.sha256_gzip){
   const last=p.last_verified_replay;
   el('guardActionNote').textContent='目前不產生新委託；既有封存交易資料保留。'+(last?' 最後有效重播：'+last.signal_date+'，適用交易日 '+last.trade_date+'（不是今日策略）。':'');
   if(p.blocker?.code==='original_reversal_policy_undefined')throw Error('原反彈於 '+p.blocker.first_event_date+' 出現新事件，但未來配置規則尚未正式定義；已阻擋整戶新委託。'+(last?' 最後有效資料：'+last.signal_date+'。':''));
   if(today<=p.trade_date&&p.blocker==null){
    try{
     const [paper,ledger,continuation]=await Promise.all([read('./paper-plan.json'),read('./paper-ledger.json'),read('./paper-continuation.json')]);
     if(gen!==guardActionGen)return;
     const fresh=x=>x?.signal_date===p.signal_date&&x.trade_date===p.trade_date&&x.source_sha256===p.source_sha256&&x.execution_ready===false&&x.orders_published===false;
     if(fresh(paper)&&fresh(ledger)&&fresh(continuation)&&paper.status==='paper_plan_ready'&&paper.continuation_from==='paper_day_reconciled'&&ledger.status==='paper_day_reconciled'&&continuation.status==='paper_next_plan_ready'&&ledger.as_of===p.signal_date&&ledger.plan_source_sha256===paper.prior_plan_source_sha256){
      const route='OLHC',m=paper.paths.find(x=>x.route===route),b=ledger.books.find(x=>x.route===route);
      const same=(x,y)=>Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<.01;
      if(m&&b&&b.as_of===p.signal_date&&b.market_source_sha256===p.source_sha256&&b.execution_ready===false&&b.orders_published===false&&same(b.cash,m.opening_cash)&&same(b.nav,m.opening_nav)&&same(b.cash+b.stock_value,b.nav)&&m.positions.length===b.holdings.length&&m.positions.every(h=>b.holdings.some(x=>x.code===h.code&&x.sleeve===h.sleeve&&x.shares===h.shares&&same(x.avg,h.avg)&&same(x.mark,h.mark)))){
       const snapshot={date:p.signal_date,trade:p.trade_date,route,cash:b.cash,nav:b.nav,rows:m.positions,events:b.events.map(e=>({...e,date:b.as_of})),source_no_new_entry:paper.no_new_entry_signal};
       const risk={scope:'partial_holding_risk_observation',status:'partial_risk_ready',signal_date:p.signal_date,trade_date:p.trade_date,source_sha256:p.source_sha256,execution_ready:false,orders_published:false,allocation_orders_published:false,paths:[{route,positions:m.positions.map(h=>h.risk)}]};
       renderBlockedSnapshot(snapshot,p,gen,risk,paper);return;
      }
     }
    }catch(e){if(gen!==guardActionGen)return;console.warn('Guard B paper daily checkpoint unavailable',e);}
   }
   if(today<=p.trade_date&&p.blocker==null){
    try{
     const [prior,candidate,risk,paper]=await Promise.all([read('./last-verified-integer-continuation.json'),read('./candidate-ratio175/'+p.trade_date+'.json'),read('./partial-risk.json').catch(()=>null),read('./paper-plan.json').catch(()=>null)]);
     if(gen!==guardActionGen)return;
     const snapshot=buildBlockedSnapshot(c,p,prior,candidate,next);
     renderBlockedSnapshot(snapshot,p,gen,risk,paper);
     return;
    }catch(e){if(gen!==guardActionGen)return;console.warn('Guard B partial ledger unavailable',e);}
   }
   if(today<=p.trade_date&&p.blocker==null){
    const v=await read('./virtual-allocation.json').catch(()=>null);
    if(gen!==guardActionGen)return;
    if(renderVirtualAllocation(v,c,p,next))return;
   }
   throw Error('本次重播未驗證完成：'+(p.integer_blocker?.reason||p.reason||'原因待核對'));
  }
  if(p.scope!=='conditional_action_plan'||p.status!=='conditional_actions_ready'||p.execution_ready!==false||p.orders_published!==false||p.signal_date!==c.full_market_last_verified||p.trade_date!==c.next_exchange_trade_date||p.source_sha256!==c.sha256_gzip||today>p.trade_date)throw Error(p.reason||'資料過期或未完成');
  const m=p.paths.find(x=>x.route==='OLHC');
  const model=book?.status==='conditional_integer_ledger_ready'&&book.as_of===p.signal_date&&book.trade_date===p.trade_date&&book.source_sha256===p.source_sha256
   ?book.models.find(x=>x.route===m.route&&x.as_of===p.signal_date):null;
  const lots=model?reconcileGuardLots(model.orders.filter(o=>o.date<=p.signal_date)).lots:new Map();
  const sells=m.positions.filter(h=>h.action==='SELL_OPEN_IF_TRADABLE');
  const closes=m.positions.filter(h=>h.action==='SELL_STOP_OR_CLOSE_IF_TRADABLE');
  const holds=m.positions.filter(h=>['CORE_CONDITIONAL_HOLD','HOLD_WITH_STOP'].includes(h.action));
  const coreConditional=m.positions.filter(h=>h.action==='CORE_LIFECYCLE_CONDITIONAL');
  const incomplete=m.positions.length-sells.length-closes.length-holds.length-coreConditional.length;
  const buys=p.core_candidates.filter(h=>String(h.method).startsWith('BUY_')).length+p.recovery_candidates.length;
  el('guardActionTitle').textContent=p.trade_date+'｜今日買賣計畫';
  el('guardActionStatus').textContent='盤前計畫 '+p.trade_date+'｜模型試算，非券商庫存；正式交易驗收尚未完成。';
  el('guardActionCash').textContent='行情截至 '+p.signal_date+'｜帳戶 '+cashfmt(m.model_nav)+' 元｜可用模型現金 '+cashfmt(m.model_cash)+' 元';
  el('guardActionKpis').textContent='條件續抱 '+(holds.length+coreConditional.length)+' 檔｜來源新進場候選 '+(p.no_new_entry_signal?(p.original_reversal_screen?.status==='screen_available'?'0 檔（來源預檢）':'0 檔已知候選；原反彈待核'):buys?buys+' 檔':'待確認')+'｜固定開盤賣出 '+sells.length+' 檔'+(closes.length?'｜到期退出 '+closes.length+' 檔':'')+(coreConditional.length?'｜開盤後計算進階風控 '+coreConditional.length+' 檔':'')+(incomplete?'｜來源待核對 '+incomplete+' 檔':'');
  const fmt=v=>Number.isFinite(v)?v.toLocaleString('zh-TW',{minimumFractionDigits:2,maximumFractionDigits:2}):'—';
  const methods={BUY_STOP_BREAKOUT:'突破買入候選',BUY_LIMIT_PULLBACK:'回踩買入候選',BUY_OPEN:'開盤買入候選',BUY_MOC:'尾盤買入候選',SELL_OPEN:'開盤賣出候選',SELL_LIMIT:'限價賣出候選',SELL_MOC:'尾盤賣出候選'};
  const label={CORE_CONDITIONAL_HOLD:'續抱（有條件）',CORE_LIFECYCLE_CONDITIONAL:'核心訊號續抱｜風控條件已重建',HOLD_WITH_STOP:'續抱（有條件）',SELL_OPEN_IF_TRADABLE:'開盤可成交則賣',SELL_STOP_OR_CLOSE_IF_TRADABLE:'停損或到期收盤賣',SOURCE_HOLD_CORE_RISK_INCOMPLETE:'核心訊號續抱／風控待核',CORE_ACTION_REQUIRES_RECONCILIATION:'核心動作待確認'};
  const positions=[...m.positions].sort((a,b)=>Number(!a.action.startsWith('SELL'))-Number(!b.action.startsWith('SELL')));
  const views=positions.map(h=>{
   const lot=lots.get(h.sleeve+':'+h.code);
   const matched=lot?.q===h.shares;
   const first=matched?lot.firstBuy:null;
   const cost=matched?lot.cost/lot.q:null;
   const firstLabel=first?fmt(first.price)+'（'+first.date.slice(5)+'）':'首次買入待對帳';
   const costLabel=cost?'含買費均成本 '+fmt(cost):'均成本待對帳';
   const riskIncomplete=['SOURCE_HOLD_CORE_RISK_INCOMPLETE','CORE_ACTION_REQUIRES_RECONCILIATION','CORE_LIFECYCLE_CONDITIONAL'].includes(h.action);
   const stopLabel=riskIncomplete?'基礎停損觀察價 ':'基礎停損 ';
   const actionLabel=label[h.action]||'待核對';
   const guards=h.core_preopen?.guards;
   const branchText=guards?Object.entries(guards).filter(([key,value])=>['warning_partial','early_gap','tail','group'].includes(key)&&value).map(([key,value])=>{
     const formulas={warning_partial:'含費均成本×0.92÷賣出淨收係數',early_gap:'min(官方參考價×0.96, 含費均成本×0.92÷賣出淨收係數)',tail:'min(含費均成本×0.90÷賣出淨收係數, 官方跌停價×1.01)',group:'開盤價×0.99'};
     return '觸發才減碼 '+Math.round(value.fraction*100)+'%（按目前股數約 '+Math.round(h.shares*value.fraction)+' 股，非委託股數）｜'+value.requires+'｜原始價位公式：'+formulas[key];
   }).join('\n'):'';
   const restore=h.restoration;
   const restorationText=restore?.reason==='prior_close_below_reduction_price'?'復倉不成立：昨收 '+fmt(restore.prior_close)+' 低於前次減碼價 '+fmt(restore.prior_sale_price):
    restore?.status==='conditional'?'復倉條件候選｜'+(restore.trigger_rule==='MAX_OFFICIAL_REFERENCE_AND_PRIOR_SALE'?'需向上觸及官方參考價與前次減碼價的較高者':'需向上突破昨高')+'；實際股數仍須原目標及當時現金核對':
    restore?.status==='unverified'?'復倉狀態待核對，不視為無訊號':
    restore?.status==='ineligible'?'目前復倉條件未成立':restore?.status==='none'?'目前無待復倉部位':'復倉狀態尚未發布';
   const actionText=guards
    ? [actionLabel,'盤前｜沒有固定開盤賣單；先按模型續抱 '+h.shares+' 股',
     branchText||'目前無額外的盤前減碼訊號',
     restorationText,
     '基礎停損：'+fmt(h.base_stop)+' 元；若先觸發減碼，剩餘股數及後續風控須依時序重算',
     '開盤後須取得官方參考價與時序；尚未驗證整戶盤中執行，不可視為正式委託'].filter(Boolean).join('\n')
    :riskIncomplete
    ? [actionLabel,h.source_method==='HOLD'?'盤前｜沒有已確認的固定開盤賣單':'盤前｜來源動作待核對',
     Number.isFinite(h.base_stop)?'盤中｜'+fmt(h.base_stop)+' 元或以下為基礎停損觀察價':'盤中｜停損觀察價待確認',
     '原策略減碼／停損條件與賣出股數尚未完整重建'].join('\n')
    : h.sleeve==='recovery'
    ? [actionLabel,'模型持股 '+h.shares+' 股；基礎停損 '+fmt(h.base_stop)+' 元',
      h.action==='SELL_OPEN_IF_TRADABLE'?'開盤退出原因：'+({market_failure:'市場失敗',slot_guard:'名額風控',stop:'前次停損待賣',time:'前次到期待賣'}[h.open_reason]||'待核對'):'若開盤低於或等於停損價，按開盤可成交價觀察；否則盤中觸價觀察',
      '第 '+h.next_holding_session+'/15 交易日'+(h.close_exit_due?'｜本日到期，未先停損則收盤退出':'｜第15交易日收盤退出（未提前退出時）'),
      '無固定價格停利；市場失敗或名額風控亦可提前退出。跌停不可成交時保留待賣。'].join('\n')
    : actionLabel;
   const validMark=mark=>Number.isFinite(cost)&&cost>0&&Number.isFinite(mark)&&mark>0;
   const pnl=mark=>validMark(mark)?((mark*.9955725/cost-1)*100).toFixed(2)+'%':'—';
   const pnlAmount=mark=>validMark(mark)?(mark*.9955725-cost)*h.shares:null;
   const quickPnl=(mark,source)=>{
    const amount=pnlAmount(mark);
    if(!Number.isFinite(amount))return '待核對';
    return (amount>0?'+':'')+pnl(mark)+'\n'+(amount>0?'+':'')+cashfmt(amount)+' 元\n'+source;
   };
   const extra=h.core_preopen?.group_candidate?'\n群組條件成立減碼25%':h.sleeve==='recovery'&&h.next_holding_session?'\n第 '+h.next_holding_session+'/15 交易日':'';
   return {code:h.code,method:h.action==='SELL_OPEN_IF_TRADABLE'?'SELL_OPEN':'SELL_STOP',level:h.base_stop,pnl,pnlAmount,quickPnl,priorClose:h.prior_close,holding:true,riskIncomplete,row:[stockLabel(h.code)+'\n'+(h.sleeve==='core'?'核心':'新復甦')+'｜昨收 '+fmt(h.prior_close),actionText,'—',firstLabel+'\n'+costLabel,pnl(h.prior_close),Number.isSafeInteger(h.shares)?cashfmt(h.shares)+' 股':'待核對',stopLabel+fmt(h.base_stop)+'\n'+(h.sleeve==='recovery'?'無固定價格停利｜依條件／到期退出':'無固定價格停利｜依核心訊號與風控退出')+extra]};
  });
  for(const h of [...p.core_candidates,...p.recovery_candidates])views.push({code:h.code,method:h.method||'BUY_OPEN',level:h.trigger,holding:false,row:[stockLabel(h.code),methods[h.method]||'條件候選',fmt(h.trigger),'—','—','待撮合','停損 '+fmt(h.stop)+'\n停利 依策略']});
  const qty=n=>Number.isSafeInteger(n)&&n>0?cashfmt(n)+' 股':'待核對';
   const quickRows=positions.map((h,i)=>{
    const core=h.sleeve==='core', guards=h.core_preopen?.guards, restore=h.restoration;
    const openSell=h.action==='SELL_OPEN_IF_TRADABLE', closeSell=h.action==='SELL_STOP_OR_CLOSE_IF_TRADABLE'||h.close_exit_due;
    const riskPending=['CORE_LIFECYCLE_CONDITIONAL','SOURCE_HOLD_CORE_RISK_INCOMPLETE','CORE_ACTION_REQUIRES_RECONCILIATION'].includes(h.action);
    const partials=guards?['warning_partial','early_gap','tail','group'].filter(k=>guards[k]).map(k=>({k,v:guards[k]})):[];
    const branchNames={warning_partial:'警戒減碼',early_gap:'跳空保護',tail:'尾端保護',group:'群組減碼'};
    const buy=core?(restore?.status==='conditional'?'待核對':restore?.status==='none'||restore?.status==='ineligible'?'0':'待核對'):'0';
    const canStop=Number.isFinite(h.base_stop);
    let trigger=openSell?'開盤可成交則賣出':(canStop?'≤ '+fmt(h.base_stop)+(riskPending?' 基礎觀察價':' 停損'):'停損價待核對');
    let sell=qty(h.shares)+(riskPending?'（基礎試算）':'');
    if(!openSell&&partials.length){trigger+='\n'+partials.map(({k})=>branchNames[k]+'：價位待核').join('\n');sell+='\n'+partials.map(({v})=>'約 '+cashfmt(Math.floor(h.shares*v.fraction))+' 股').join('\n');}
    if(!openSell&&closeSell)trigger+='\n到期收盤賣出';
    if(restore?.status==='conditional')trigger+='\n復倉：'+(restore.trigger_rule==='MAX_OFFICIAL_REFERENCE_AND_PRIOR_SALE'?'向上觸及官方參考與前次減碼價較高者':'向上突破昨高')+'；價量待核';
    const status=openSell?'開盤退出待核':riskPending?'初始風控待核':closeSell?'今日到期／停損':'未觸發則續抱';
    return [stockLabel(h.code)+'\n持有 '+qty(h.shares)+'\n昨收 '+fmt(h.prior_close),views[i].row[3],views[i].quickPnl(h.prior_close,'昨收估算'),buy,trigger,sell,status];
   });
   for(const h of [...p.core_candidates,...p.recovery_candidates]){
    const method=h.method||'BUY_OPEN',isSell=method.startsWith('SELL_');
    const prefix=method==='BUY_STOP_BREAKOUT'?'≥ ':method==='BUY_LIMIT_PULLBACK'?'≤ ':'';
    quickRows.push([stockLabel(h.code),'尚未買入','—',isSell?'0':'待核對',(methods[method]||'條件候選')+'\n'+(Number.isFinite(h.trigger)?prefix+fmt(h.trigger):'價格待核對'),isSell?'待核對':'0','候選，非委託']);
   }
   const quickHeaders=['標的／現價','首次買入價／均成本','估算淨損益','買入股數','觸發價／動作','賣出股數','狀態'];
   auditTable('guardQuickTable',quickHeaders,quickRows);
   const paintQuickPnl=(cell,v,mark,source)=>{
    const amount=v.holding?v.pnlAmount(mark):null;
    cell.classList.remove('guardGain','guardLoss');
    cell.textContent=v.holding?v.quickPnl(mark,source):'—';
    if(Number.isFinite(amount)&&amount!==0)cell.classList.add(amount>0?'guardGain':'guardLoss');
   };
   for(const [i,row] of [...el('guardQuickTable').tBodies[0].rows].entries()){
    for(const [j,cell] of [...row.cells].entries())cell.dataset.label=quickHeaders[j];
    paintQuickPnl(row.cells[2],views[i],views[i].priorClose,'昨收估算');
   }
   const actionHeaders=['標的／行情','計畫日動作','買入觸發價','首次買入／均成本','估算淨損益','模型持股','停損／停利'];
  auditTable('guardActionTable',actionHeaders,views.map(v=>v.row));
  const actionTable=el('guardActionTable');
  actionTable.setAttribute('role','table');
  for(const section of actionTable.children){
   section.setAttribute('role','rowgroup');
   for(const row of section.rows){
    row.setAttribute('role','row');
    for(const [i,cell] of [...row.cells].entries()){
     cell.setAttribute('role',cell.tagName==='TH'?'columnheader':'cell');
     if(cell.tagName==='TD')cell.dataset.label=actionHeaders[i];
    }
   }
  }
  const btn=el('guardQuoteRefresh');
  const marketClock=()=>new Date(Date.now()+28800000).toISOString().slice(0,16);
  const marketOpen=()=>marketClock()>=p.trade_date+'T09:00';
  btn.disabled=!views.length;
  el('guardQuoteStatus').textContent='Yahoo 分K｜僅觀察觸價，非成交';
  clearTimeout(guardQuoteTimer);
  const corePositions=m.positions.filter(h=>h.sleeve==='core'),limitCache=new Map();
  let lastLimitAttempt=0;
  const refreshInitialProtection=async(barsByCode)=>{
   if(!corePositions.length||!p.no_new_entry_signal||p.core_candidates.length||p.reversal_watch||corePositions.some(h=>!h.risk_seed||h.source_method!=='HOLD'))return;
   const token=globalThis.C26DeviceFinMind?.activeToken?.()||globalThis.TWFinMindTokens?.activeToken?.()||'';
   const opens=new Map();
   for(const h of corePositions){
    const data=barsByCode.get(h.code);
    if(!data||data.stale)continue;
    const o=summarizeSession(data.bars,p.trade_date,h.code,'SELL_OPEN',null);
    if(o.state==='hit'&&!o.incomplete&&o.minute==='09:00:00'&&Number.isFinite(o.observedPrice))opens.set(h.code,o.observedPrice);
   }
   if(opens.size!==corePositions.length){el('guardQuoteStatus').textContent+='｜等待全部核心開盤資料';return}
   if(!token){el('guardQuoteStatus').textContent+='｜進階風控需既有 FinMind 授權';return}
   if(limitCache.size<corePositions.length&&Date.now()-lastLimitAttempt>180000){
    lastLimitAttempt=Date.now();
    await Promise.all(corePositions.filter(h=>!limitCache.has(h.code)).map(async h=>{
     try{
      const response=await fetch('/api/c26/private-feed/finmind',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({dataset:'TaiwanStockPriceLimit',data_id:h.code,date:p.trade_date}),cache:'no-store',signal:AbortSignal.timeout(22000)});
      if(!response.ok)return;
      const x=await response.json();
      if(x.code===h.code&&x.date===p.trade_date&&x.reference_source==='FinMind TaiwanStockPriceLimit')limitCache.set(h.code,x);
     }catch{}
    }));
   }
   if(gen!==guardActionGen)return;
   const market=corePositions.map(h=>({...limitCache.get(h.code),code:h.code,open:opens.get(h.code),open_source:'dated_open_observation'}));
   const result=openingProtection({positions:corePositions,market,tradeDate:p.trade_date});
   if(result.status!=='conditional_levels_ready'){el('guardQuoteStatus').textContent+='｜正式參考價／初始風控仍待核對';return}
   const names={warning_partial:'警戒減碼',hard_stop:'基礎停損',cycle_stop:'週期風控',tail:'尾端保護',restored_guard:'復倉風控',early_gap:'早期跳空保護',group:'群組減碼'};
   for(const x of result.initial){
    const i=views.findIndex(v=>v.code===x.code&&v.holding);
    const tr=el('guardActionTable').tBodies[0]?.rows[i];if(!tr)continue;
    const hit=summarizeSession(barsByCode.get(x.code).bars,p.trade_date,x.code,'SELL_STOP',x.level);
    const quick=el('guardQuickTable').tBodies[0]?.rows[i];
     if(quick){quick.dataset.compactExit='≤ '+fmt(x.level)+' '+names[x.kind]+'（初始）'+(x.fraction<1?'\n後續停損須重算':'');quick.dataset.compactHit=String(Number(hit.state==='hit'&&!hit.incomplete&&!x.opening_locked&&!x.level_at_or_below_limit&&barsByCode.get(x.code)?.stale===false));quick.dataset.compactSide='SELL';quick.cells[4].textContent='≤ '+fmt(x.level)+' '+names[x.kind]+'（初始）'+(x.fraction<1?'\n後續停損須重算':'');quick.cells[5].textContent='約 '+cashfmt(x.illustrative_shares)+' 股';quick.cells[6].textContent=(hit.state==='hit'?'已觀察觸價，成交待核':hit.state==='not_seen'?'尚未觀察觸價':'等待有效分K')+(x.opening_locked?'\n開盤跌停，不能確認賣出':x.level_at_or_below_limit?'\n門檻不高於跌停價':'')+'\n非正式委託';}
     tr.cells[6].textContent=views[i].row[6]+'\n開盤初始 '+names[x.kind]+' '+fmt(x.level)+' 元｜'+Math.round(x.fraction*100)+'%（約 '+x.illustrative_shares+' 股）'+(x.opening_locked?'｜開盤跌停，不能確認賣出':'')+(x.level_at_or_below_limit?'｜門檻不高於跌停價':'');
    tr.cells[1].textContent=views[i].row[1]+'\n初始風控觀察：'+(hit.state==='hit'?(hit.incomplete?'分K不完整，曾觀察到觸價':'於 '+hit.minute.slice(0,5)+' 觀察觸價')+'；後續股數與成交須重播':hit.state==='not_seen'?'已取得開盤門檻，尚未觀察到觸價':'等待有效分K')+'。非目前委託、非成交。';
   }
   el('guardQuoteStatus').textContent+='｜核心開盤初始風控已計算（群組跌幅市值 '+(result.group_opening_breadth*100).toFixed(2)+'%）';
  };
  const refreshQuotes=async(force=false)=>{
   if(gen!==guardActionGen||btn.disabled||document.hidden)return;
   clearTimeout(guardQuoteTimer);
   if(!marketOpen()){
    el('guardQuoteStatus').textContent='計畫日尚未開盤';
    if(marketClock().slice(0,10)===p.trade_date)guardQuoteTimer=setTimeout(()=>refreshQuotes(true),60000);
    return;
   }
   btn.disabled=true;let count=0;const barsByCode=new Map();
   try{
    for(let k=0;k<views.length;k+=3){
     await Promise.all(views.slice(k,k+3).map(async(v,j)=>{
      let q;try{const data=await yahooBars(v.code,{force,date:p.trade_date<=today?p.trade_date:null});barsByCode.set(v.code,data);q=summarizeSession(data.bars,p.trade_date,v.code,v.method,v.level)}catch{q=summarizeSession([],p.trade_date,v.code,v.method,v.level)}
      if(!q.quote||q.quote.date!==p.trade_date||q.quote.minute<'13:30:00'){const close=await officialClose(v.code,p.trade_date).catch(()=>null);if(close)q={...q,quote:{...close,official:true}}}
      if(gen!==guardActionGen)return;
      const tr=el('guardActionTable').tBodies[0]?.rows[k+j];if(!tr)return;
      // Reset derived intraday cells before attempting fresh protection evidence.
      tr.cells[6].textContent=v.row[6];
      const same=q.quote?.date===p.trade_date;
      tr.cells[0].textContent=v.row[0]+(same?'\n'+(q.quote.official?'官方收盤 ':'現價 ')+fmt(q.quote.price)+'｜'+(q.quote.minute||''):'');
      tr.cells[1].textContent=v.row[1]+'\n'+(q.state==='pending'?'尚未開盤':q.state==='hit'?'Yahoo '+q.minute.slice(0,5)+(v.riskIncomplete?' 觸及觀察價｜賣出動作待確認':' 觸價，成交待核'):q.state==='missing'?'分K尚未取得':q.state==='not_seen'?(v.riskIncomplete?'基礎觀察價尚未觸及':'尚未觀察到觸價'):'行情觀察中');
      tr.cells[4].textContent=same&&v.holding?v.pnl(q.quote.price):v.row[4];
      const quick=el('guardQuickTable').tBodies[0]?.rows[k+j];
       if(quick){
        const base=quickRows[k+j];
         quick.dataset.compactHit=String(Number(q.state==='hit'&&!q.incomplete&&!v.riskIncomplete&&barsByCode.get(v.code)?.stale===false));quick.dataset.compactSide=v.method.startsWith('SELL')?'SELL':'BUY';
        quick.cells[0].textContent=base[0]+(same?'\n'+(q.quote.official?'收盤 ':'現價 ')+fmt(q.quote.price)+' '+(q.quote.minute||'').slice(0,5):'');
        paintQuickPnl(quick.cells[2],v,same?q.quote.price:v.priorClose,same?(q.quote.official?'收盤估算':'現價估算'):'昨收估算');
        quick.cells[4].textContent=base[4];quick.cells[5].textContent=base[5];
        quick.cells[6].textContent=(q.state==='hit'?(v.riskIncomplete?'基礎價觸及，動作待核':'已觀察觸價，成交待核'):q.state==='not_seen'?(v.riskIncomplete?'基礎價未觸及，初始風控待核':base[6]):q.state==='pending'?'尚未開盤':q.state==='missing'?'分K待補':base[6]);
       }
       if(same)count++;
      el('guardQuoteStatus').textContent='計畫日行情 '+count+'/'+views.length+' 檔｜含 Yahoo 與官方收盤資料';
     }));
     if(gen!==guardActionGen)return;
    }
    await refreshInitialProtection(barsByCode);
   }finally{if(gen===guardActionGen){btn.disabled=!views.length;const now=new Date(Date.now()+28800000).toISOString();if(now.slice(0,10)===p.trade_date&&now.slice(11,16)>='09:00'&&now.slice(11,16)<'13:35')guardQuoteTimer=setTimeout(()=>refreshQuotes(true),60000)}}
  };
  btn.onclick=()=>refreshQuotes(true);refreshQuotes();
  const nextFresh=next?.signal_date===p.signal_date&&next?.trade_date===p.trade_date&&next?.source_sha256===p.source_sha256;
  const latestBook=model?.daily?.at(-1);
  const pct=x=>Number.isFinite(x)?(x*100).toFixed(2)+'%':'待核對';
  const coreValue=m.positions.filter(h=>h.sleeve==='core').reduce((v,h)=>v+h.shares*h.prior_close,0);
  const recoveryValue=m.positions.filter(h=>h.sleeve==='recovery').reduce((v,h)=>v+h.shares*h.prior_close,0);
  const diagnostic='模型曝險：核心 '+pct(coreValue/m.model_nav)+'｜恢復 '+pct(recoveryValue/m.model_nav)+'｜現金 '+pct(m.model_cash/m.model_nav)+'｜目前回撤 '+pct(latestBook?.drawdown)+'。'+
   (nextFresh?' 核心來源開關 '+(p.core_gate?'開':'關')+'；來源買入候選 '+p.core_candidates.filter(h=>String(h.method).startsWith('BUY_')).length+'；原反彈觀察 '+(p.reversal_watch?'有':p.original_reversal_screen?.status==='screen_available'?'來源預檢無訊號':'待核對')+'；恢復廣度 '+pct(next.recovery_signal?.adv)+'（原規則至少85%），恢復新訊號 '+(next.recovery_signal?.accepted?'有':'無')+'。來源候選非獨立 Guard B 選股驗證。':' 隔日訊號診斷來源尚未核對。');
  const alloc=m.allocation;
  const allocationText=alloc?.scope==='prior_close_indicative_not_next_open_order'?' 外層風險池 '+pct(alloc.outer_risk_fraction)+'；池內實際核心持股 '+pct(alloc.inner_core_fraction)+'；核心來源池內目標 '+pct(alloc.source_inner_target)+'；依昨收試算並扣除恢復部位及5%共存預留後，外層參考目標 '+pct(alloc.indicative_outer_target)+'，換算股票參考目標 '+pct(alloc.indicative_stock_target)+'（不是開盤委託或強制補足目標）。':' 外層配置拆解尚未隨最新盤前計畫發布。';
  el('guardActionNote').textContent=diagnostic+allocationText+' 群組減碼：至少50%核心市值的股票開盤較官方參考價跌1.5%以上；原本虧損且符合跳空條件者，再跌開盤價1%且保護價高於基礎停損時減碼25%。新復甦依市場失敗、名額、15交易日及停損規則退出。未成交不得假定成交。原反彈與整戶盤中撮合尚未完成驗收。均成本以整數股模型的逐筆買入加權，部分賣出按均成本扣除，淨損益含費稅，不代表券商帳戶。';
  el('guardActionDownload').href=new URL('./action-plan.json',import.meta.url);
 }catch(e){if(gen!==guardActionGen)return;el('guardActionTitle').textContent='今日買賣動作｜未通過';el('guardOriginalCompare').hidden=true;el('guardOriginalCompareTable').replaceChildren();el('guardQuickTable').replaceChildren();el('guardActionTable').replaceChildren();el('guardActionStatus').textContent='最新計畫尚未通過：'+String(e.message);el('guardQuoteRefresh').disabled=true;}
}
guardActionBook();

ledger();
feed();
preopen();
