const fmt=n=>Number(n).toLocaleString('zh-TW',{maximumFractionDigits:3});
export function parse(csv){
 const [head,...lines]=csv.trim().split(/\r?\n/);
 const keys=head.split(',');
 if(keys.length!==13||keys[9]!=='fill_shares')throw Error('欄位錯誤');
 return lines.map(l=>{
   const v=l.split(',');
   if(v.length!==13||!/^\d{4}-\d\d-\d\d$/.test(v[0])||!['BUY','SELL'].includes(v[3]))throw Error('紀錄格式錯誤');
   return Object.fromEntries(keys.map((k,i)=>[k,v[i]]))
 }).reverse()
}
const reasons={prior_momentum:'動能進場',prior_rebound:'反彈進場',concentration_trim:'集中度減碼',prior_close_exit:'收盤條件出場',risk_reduce:'風險減碼'};
const status={filled:'全數成交',partial:'部分成交',locked_down:'跌停未成交',locked_up:'漲停未成交',not_traded_through:'未穿價',invalid_or_missing_bar:'行情缺漏',volume_cap:'量能不足'};
function el(parent,tag,text='',cls=''){
 const node=document.createElement(tag);node.textContent=text;node.className=cls;parent.append(node);return node
}
async function get(path){
 const r=await fetch('./b33/'+path,{cache:'no-store'});if(!r.ok)throw Error('HTTP '+r.status);return r
}
export async function dashboard(main,sel){
 document.title='B33｜策略監控台';document.querySelector('.brand b').textContent='B33';
 main.replaceChildren(sel);sel.value='B33';
 sel.onchange=()=>{const u=new URL(location.href);u.searchParams.set('strategy',sel.value);localStorage.setItem('r1494a-strategy',sel.value);location.assign(u)};
 el(main,'h1','B33 · 模擬帳本');
 el(main,'p','2026/12/16 起算 · 300 萬元 · 無 BTC','muted');
 const now=el(main,'section','讀取中…','panel');
 const log=el(main,'section','','panel');
 el(main,'h2','十年回測委託');
 el(main,'p','2016/11/21 – 2026/11/20 · 日 K 模擬 · 獨立於上方帳本','muted');
 const archive=el(main,'section');
 async function live(){
  const p=await (await get('account.json')).json();
  now.replaceChildren();log.replaceChildren();
  const taipei=new Date(Date.now()+8*3600000).toISOString().slice(0,10)
  if(p.trade_date<taipei)el(now,'strong','歷史計畫，請勿作為今日委託')
  el(now,'b',p.trade_date+' ｜ '+p.state);
  el(now,'p','現金 '+fmt(p.cash)+' 元 · 持股 '+(p.positions||'空手'));
  el(now,'p',p.note,'muted');
  if(p.full_replay)el(now,'small','已從起算日重播 · 動態基準已接續 '+p.benchmark_days+' 日')
  else el(now,'small','僅核對空手進場條件 · 完整帳本待驗證')
  for(const o of p.orders)el(now,'h3',o.symbol+' '+(o.side==='BUY'?'買':'賣')+' '+fmt(o.shares)+' 股 ｜ 限價 '+fmt(o.limit));
  el(log,'b','模擬帳本成交紀錄');
  if(!p.fills.length)el(log,'p','尚無成交');
  for(const o of p.fills.slice().reverse())el(log,'p',[o.date,o.symbol,o.side==='BUY'?'買':'賣',fmt(o.fill_shares)+' 股',fmt(o.fill_price)+' 元'].join(' · '));
 }
 const update=()=>live().catch(()=>now.textContent='模擬帳本讀取失敗，請勿依此下單');
 update();setInterval(()=>{if(!document.hidden)update()},60000);
 try{
  const all=parse(await (await get('backtest.csv')).text());
  if(all.length!==1130)throw Error('筆數不符');
  const inspect=el(archive,'details')
  el(inspect,'summary','分 K 抽查 · 30 筆中 7 筆股數及均價一致')
  el(inspect,'p','31 筆有分 K，1 筆成交量未通過檢查。模擬帳本只計一般交易時段，逐分鐘最多參與 1% 成交量，與日 K 模擬結果會有差異。','muted')
  const exportCheck=el(inspect,'a','下載 31 筆對照 CSV');exportCheck.href='./b33/minute-check.csv'
  const link=el(archive,'a','下載全部 CSV');link.href='./b33/backtest.csv';link.download='B33.csv';
  const form=el(archive,'div');form.style='display:flex;gap:6px;flex-wrap:wrap;margin:12px 0';
  const q=el(form,'input');q.placeholder='股票代號';q.style.width='105px';q.inputMode='numeric';
  function select(options){const s=el(form,'select');s.style.width='auto';for(const label of options)el(s,'option',label);return s}
  const year=select(['全部年份',...new Set(all.map(o=>o.date.slice(0,4)))]);
  const side=select(['買賣','買入','賣出']),state=select(['全部狀態','有成交','部分成交','未成交']);
  const count=el(archive,'p'),box=el(archive,'div'),more=el(archive,'button','再載入 30 筆');
  let limit=30;
  function render(){
   const rows=all.filter(o=>o.symbol.includes(q.value.trim())&&(!year.selectedIndex||o.date.startsWith(year.value))&&(!side.selectedIndex||o.side===['','BUY','SELL'][side.selectedIndex])&&[true,+o.fill_shares>0,o.status==='partial',+o.fill_shares===0][state.selectedIndex]);
   count.textContent=rows.length+' 筆委託 · '+rows.filter(o=>+o.fill_shares>0).length+' 筆有成交';
   box.replaceChildren();more.hidden=rows.length<=limit;
   for(const o of rows.slice(0,limit)){
    const card=el(box,'article','','panel');
    el(card,'b',o.date+'　'+o.symbol+' '+(o.side==='BUY'?'買入':'賣出')+' · '+status[o.status]);
    el(card,'p','委託 '+fmt(o.shares)+' 股 × '+fmt(o.limit)+' 元');
    el(card,'strong',+o.fill_shares?'成交 '+fmt(o.fill_shares)+' 股 × '+fmt(o.fill_price)+' 元 · 費稅 '+fmt(o.fee):'未成交');
    el(card,'div',o.signal_date+' 訊號 · '+reasons[o.reason],'muted')
   }
  }
  form.oninput=()=>{limit=30;render()};more.onclick=()=>{limit+=30;render()};render()
 }catch(e){archive.textContent='回測紀錄讀取失敗 · '+e.message}
}
