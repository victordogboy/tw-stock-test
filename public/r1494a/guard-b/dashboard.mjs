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
<div class="panel"><h2 id="guardPlanTitle">持股與隔日計畫</h2><p id="guardSignals">讀取盤前訊號中…</p><p>整戶委託待核對。11/20 後 Guard B 核心風控成交與復甦部位仍缺逐股對帳，買賣股數、停損與可用現金待確認。</p><p id="guardFeed" aria-live="polite"></p></div>
<div class="panel"><h2>歷史模擬績效與逐日帳本</h2><p>封存期間 2016/11/21 至 2026/11/20，含交易成本。淨值以期初 1 計算。</p>
<label>日內路徑 <select id="guardRoute"><option>OHLC</option><option>OLHC</option></select></label>
<label>交易日 <select id="guardDate"></select></label> <a id="guardDownload" download>下載此路徑完整帳本 CSV</a>
<p id="guardSummary" aria-live="polite"></p><p id="guardDay"></p></div>
<div class="panel"><h2>交易與未成交</h2><p>封存版本只對部分反彈事件重建買單，尚無完整整戶逐筆委託、成交及未成交紀錄。</p></div>`;
if (tokenPanel) section.append(tokenPanel);
if (devicePanel) section.append(devicePanel);
const el = id => document.getElementById(id);
const pct = value => (100 * value).toFixed(2) + '%';
let rows = [], generation = 0;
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
 } catch { el('guardFeed').textContent = '共用 FinMind 行情庫暫時無法讀取。'; }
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
