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
<section id="guardPlan" class="tab active"><div class="panel"><h2 id="guardPlanTitle">持股與隔日計畫</h2><p id="guardSignals">讀取盤前訊號中…</p><p>整戶委託待核對。11/20 後 Guard B 核心風控成交與復甦部位仍缺逐股對帳，買賣股數、停損與可用現金待確認。</p><p id="guardFeed" aria-live="polite"></p></div></section>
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
el('refresh').onclick = () => Promise.all([ledger(),feed(),preopen()]);
for (const id of ['c26-token-save','c26-token-clear']) el(id)?.addEventListener('click',feed);
el('strategy').onchange = () => {
 const selected = el('strategy').value;
 localStorage.setItem('r1494a-strategy',selected);
 const url = new URL(location.href);
 url.searchParams.set('strategy',selected);
 location.assign(url);
};
ledger();
feed();
preopen();
