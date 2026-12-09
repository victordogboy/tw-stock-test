const $ = id => document.getElementById(id);
const asset = name => new URL(name, import.meta.url);
const number = value => new Intl.NumberFormat('zh-TW', {maximumFractionDigits: 2}).format(Number(value));
const symbol = code => [names[code], code].filter(Boolean).join(' ');
const scope = {core:'核心', reversal:'反彈', recovery:'恢復'};
const reasons = {filled:'成交',zero_reserved_or_no_inventory:'無可用額度或庫存',market_or_reference_block:'行情或參考價限制',limit_up:'漲停',limit_down:'跌停',sleeve_overlap:'部位重疊'};
let names = {};
const el = (tag, text) => Object.assign(document.createElement(tag), {textContent: text});
function table(target, headers, rows) {
  const t = document.createElement('table');
  const h = t.createTHead().insertRow();
  headers.forEach(s => h.append(el('th',s)));
  const b = t.createTBody();
  for (const row of rows) {
    const tr = b.insertRow();
    row.forEach(v => tr.insertCell().textContent = v ?? '—');
  }
  target.replaceChildren(t);
}
async function fetchOk(path) {
  const res = await fetch(asset(path), {cache:'no-store'});
  if (!res.ok) throw Error('資料讀取失敗（HTTP ' + res.status + '）');
  return res;
}
const json = async path => (await fetchOk(path)).json();
const main = document.querySelector('main.wrap');
const hero = $('strategy').closest('.row');
const section = document.createElement('div');
main.replaceChildren(hero,section);
document.title = 'Guard B 固定預留 R1｜策略監控台';
document.querySelector('.brand b').textContent = 'Guard B 固定預留 R1';
hero.querySelector('.eyebrow').textContent = '獨立模擬帳戶';
hero.querySelector('h1').textContent = 'Guard B 固定預留 R1';
$('heroDescription').textContent = '盤前確定候選與排名，開盤賣出核對後鎖定各股額度。';
$('strategy').value = 'GuardB-FixedReserve-R1';
$('strategy').onchange = event => {
  const url = new URL(location.href);
  url.searchParams.set('strategy',event.target.value);
  localStorage.setItem('r1494a-strategy',event.target.value);
  location.assign(url);
};
section.innerHTML = `<nav aria-label="R1 策略頁面"><button class="active" data-page="plan">盤前策略</button><button data-page="orders">逐筆交易</button><button data-page="ledger">每日帳本</button></nav>
<section id="plan" class="tab active"><div class="panel"><h2 id="session">盤前策略</h2><p id="readiness" role="status">正在核對資料…</p><label>盤前試算本金（元） <input id="r1Capital" type="number" min="1" step="1" inputmode="numeric" value="3000000"></label><p id="r1Sizing" aria-live="polite"></p><ul id="blockers"></ul><p id="coverage"></p><p id="signal"></p></div><div class="panel"><h2>模擬帳戶</h2><p id="account"></p></div></section>
<section id="orders" class="tab"><div class="panel"><h2>R1 模擬逐筆紀錄</h2><p id="paperTrades"></p></div></section>
<section id="ledger" class="tab"><div class="panel"><h2>R1 模擬帳本</h2><div class="scroll" id="balances"></div></div></section>
<div class="panel" id="archive" hidden><h2 id="historyTitle"></h2><p>2016/11/21 至 2026/11/20 封存回放。部分成交採用分鐘價格代理與事後凍結事件。</p>
<div class="controls"><label>盤中路徑 <select id="route"><option value="OLHC">開低高收</option><option value="OHLC">開高低收</option></select></label>
<label>交易日 <select id="day"></select></label></div><p id="counts" role="status"></p><div class="scroll" id="historyRows"></div><div id="annualPanel"><h3>年度績效</h3><div class="scroll" id="annual"></div></div></div>`;
let current = 'plan', history, readSerial = 0;
const entry = (bundle, row) => Object.fromEntries(bundle.columns.map((c,i) => [c,row[i]]));
function drawHistory() {
  if (!history || current === 'plan') return;
  const orders = current === 'orders';
  const rows = history[orders ? 'orders' : 'daily'];
  const today = $('day').value;
  const records = rows.rows.filter(r => r[rows.columns.indexOf('date')] === today).map(r => entry(rows,r));
  $('counts').textContent = today+' 共 '+records.length+' 筆，全期 '+number(rows.rows.length)+' 筆。';
  if (orders) {
    table($('historyRows'),['股票','部位','買賣','委託股數','成交股數','回放價格','費稅','成交狀態'],records.map(r =>
      [symbol(r.code),scope[r.sleeve],r.action==='BUY'?'買入':'賣出',number(r.requested),number(r.filled),number(r.price),number(r.fee),reasons[r.reason]||r.reason]));
  } else {
    table($('historyRows'),['日期','現金','股票市值','淨值','回撤','持有股數'],records.map(r =>
      [r.date,number(r.cash),number(r.stock_value),number(r.nav),number(100*r.drawdown)+'%',Object.entries(r.holdings).map(([c,q])=>symbol(c)+' '+number(q)+' 股').join('、')||'空手']));
    table($('annual'),['年度','策略報酬','大盤報酬','年內最大回撤'],history.annual.rows.map(r=>entry(history.annual,r)).map(r=>
      [r.year,number(r.return_pct)+'%',number(r.benchmark_pct)+'%',number(r.mdd_pct)+'%']));
  }
}
const cache = new Map();
async function showArchive() {
  const serial = ++readSerial;
  $('archive').hidden = current === 'plan';
  if (current === 'plan') return;
  const route = $('route').value;
  const orders = current === 'orders', last = $('day').value;
  $('historyTitle').textContent = orders ? '歷史回放逐筆委託' : '歷史回放帳本';
  $('annualPanel').hidden = orders;
  $('counts').textContent = '正在讀取封存回放…';
  $('historyRows').replaceChildren();
  $('annual').replaceChildren();
  $('day').replaceChildren();
  history = null;
  try {
    if (!cache.has(route)) {
      const res = await fetchOk('history/'+route+'.bin');
      const data = await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).json();
      cache.set(route,data);
    }
    if (serial !== readSerial) return;
    history = cache.get(route);
    const bundle = orders ? history.orders : history.daily;
    const ix = bundle.columns.indexOf('date');
    const days = [...new Set(bundle.rows.map(r=>r[ix]))].reverse();
    $('day').replaceChildren(...days.map(d=>new Option(d,d)));
    if (days.includes(last)) $('day').value = last;
    drawHistory();
  } catch (err) {
    if (serial === readSerial) $('counts').textContent = '封存讀取失敗：'+err.message;
  }
}
for (const b of section.querySelectorAll('nav button')) b.onclick = () => {
  current = b.dataset.page;
  for (const t of section.querySelectorAll('.tab')) t.classList.toggle('active',t.id===current);
  for (const n of section.querySelectorAll('nav button')) n.classList.toggle('active',n===b);
  showArchive();
};
$('route').onchange = showArchive;
$('day').onchange = drawHistory;
const capitalKey = 'fixedReserveR1.sizingCapital';
let sizingPlan = null;
const capitalInput = $('r1Capital');
const storedCapital = Number(localStorage.getItem(capitalKey));
if (Number.isSafeInteger(storedCapital) && storedCapital > 0) capitalInput.value = storedCapital;
function updateSizing() {
  const capital = capitalInput.valueAsNumber;
  const output = $('r1Sizing');
  if (!Number.isSafeInteger(capital) || capital <= 0) {
    output.textContent = '請輸入大於零的整數本金。';
    return;
  }
  localStorage.setItem(capitalKey, String(capital));
  if (!sizingPlan) { output.textContent = '等待已核對的盤前委託。'; return; }
  const orders = sizingPlan.buy_orders;
  if (!Array.isArray(orders)) { output.textContent = '缺少已核對的買入清單。'; return; }
  if (!orders.length) {
    output.textContent = '試算本金 '+number(capital)+' 元，盤前買入 0 股，預留 0 元。';
    return;
  }
  // Each weight must already incorporate the strategy's ranking, seat and name caps.
  if (!orders.every(o => Number.isFinite(o.reserved_weight) && o.reserved_weight >= 0
      && o.reserved_weight <= .30 && Number.isFinite(o.max_order_price) && o.max_order_price > 0
      && Number.isSafeInteger(o.source_max_shares) && o.source_max_shares >= 0)
      || orders.reduce((sum,o)=>sum+o.reserved_weight,0)>1.000000001) {
    output.textContent = '逐檔核准額度或價格未齊，股數待核對。'; return;
  }
  table(output,['標的','預留額度（元）','最高委託價','試算股數'],orders.map(o=>{
    const budget=capital*o.reserved_weight;
    return [symbol(o.code),number(budget),number(o.max_order_price),number(Math.min(o.source_max_shares,Math.floor(budget/(o.max_order_price*1.0014275))))];
  }));
}
capitalInput.oninput = updateSizing;
async function refresh() {
  sizingPlan = null; updateSizing();
  $('refresh').disabled = true;
  $('readiness').textContent = '正在核對資料…';
  for (const k of ['signal','coverage','blockers','paperTrades','account','balances']) $(k).replaceChildren();
  try {
    const [ledger,report,coverage,dictionary] = await Promise.all([json('ledger.json'),json('latest.json'),json('../c26/data/forward-status.json'),json('../c30/stock-names.json')]);
    const opening = ledger.opening;
    if (ledger.strategy !== opening.strategy || opening.strategy !== 'GuardB-FixedReserve-R1' || opening.mode !== 'paper' || report.strategy !== opening.strategy || report.mode !== 'paper') throw Error('帳戶識別不符');
    names = dictionary;
    const openingRow = [opening.effective_trade_date,'盤前期初',number(opening.cash),number(opening.nav),opening.positions.length+' 檔'];
    $('account').textContent = opening.effective_trade_date+' 期初現金 '+number(opening.cash)+' 元，持股 '+opening.positions.length+' 檔。';
    table($('balances'),['起算日','紀錄','現金（元）','淨值（元）','持股'], [openingRow,...ledger.daily.map(d=>[d.date,d.kind==='verified_flat'?'收盤・策略空手':'收盤・訊號缺項暫停',number(d.cash),number(d.nav),d.positions.length+' 檔'])]);
    $('paperTrades').textContent = '尚無已登錄的 R1 模擬成交。';
    const closed = ledger.daily.at(-1);
    if (closed && Array.isArray(closed.journal)) $('paperTrades').textContent = closed.date+' 收盤已登錄模擬成交 '+closed.journal.length+' 筆。';
    $('session').textContent = coverage.next_exchange_trade_date+' 盤前策略';
    if (coverage.next_exchange_trade_date !== report.trade_date || coverage.full_market_last_verified !== report.signal_date || coverage.sha256_gzip !== report.source_sha256) throw Error('共用資料已更新，等待同日期的 R1 計畫。');
    if (!['BLOCKED','PAPER_FLAT'].includes(report.status) || report.orders_published !== false) throw Error('無法識別此版本的計畫');
    $('readiness').textContent = report.status === 'PAPER_FLAT' ? '三路訊號已核對。維持空手，買入 0 股、賣出 0 股。' : (report.sell_shares === 0 ? '賣出 0 股（模擬帳戶空手）。買入股數待核對，暫停產生模擬委託。' : '暫停產生模擬委託。');
    if (report.preopen?.scope === 'confirmed_standing_orders_at_open') {
      $('readiness').textContent = '盤前操作：買入 0 股、賣出 0 股，開盤無掛單。盤中新增委託仍待風控核對。';
      $('paperTrades').textContent = report.trade_date+' 盤前模擬委託 0 筆，盤前成交 0 筆。';
    }
    sizingPlan = report.preopen ?? (report.status === 'PAPER_FLAT' ? {buy_orders:[]} : null);
    updateSizing();
    $('blockers').replaceChildren(...report.reasons.map(r=>el('li',r)));
    $('coverage').textContent = '共用 FinMind 行情日期 '+report.signal_date+'，有效 '+(report.price_valid??'待核對')+'／'+report.universe_count+' 檔。';
    const obs = report.source_observations;
    if (obs) $('signal').textContent = '原 Guard B 訊號：核心新買 '+obs.core_buy.length+' 檔，核心續抱 '+(obs.core_hold.map(symbol).join('、')||'0 檔')+'。反彈篩選'+(obs.reversal_screen===null?'待核對':obs.reversal_screen?'已觸發':'未觸發')+'，恢復訊號'+(obs.recovery?'已觸發':'未觸發')+'。';
    const executions = await json('execution-journal.json');
    for (const day of executions) $('paperTrades').append(el('p',day.date+' 全日已發模擬委託 '+(day.buy_orders.length+day.sell_orders.length)+' 筆，成交 '+day.fills.length+' 筆。'+day.reason));
    drawHistory();
  } catch (err) {
    $('readiness').textContent = '暫停產生模擬委託。'+err.message;
  } finally { $('refresh').disabled = false; }
}
$('refresh').onclick = refresh;
await refresh();
