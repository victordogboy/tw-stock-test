// Input is a frozen preopen decision table and separate simulated execution outcomes.
// Quantities, available funds and risk are recomputed chronologically for each account.
function futures(prev,capital,[w,a5,a20,ref,month,open,low,high,close,old],fills){
 const t={...prev.tmf},p=t.q
 let balance=prev.future
 const cap=Math.floor(2.5*capital/(10*ref))
 let q=Math.sign(w)*Math.min(cap,Math.floor(Math.abs(w)*.02*capital/(10*Math.max(1,a5,a20))))
 if(Math.abs(p)<=cap&&Math.sign(q)===Math.sign(p)&&Math.abs(q-p)<Math.max(2,.3*Math.abs(q))-1e-8)q=p
 while(q&&Math.abs(q)*ref*10>2.5*Math.max(1,capital-(2+ref*.0001)*Math.abs(q-p)*10))q-=Math.sign(q)
 function adjust(target,price,reason){
  const n=t.q,delta=target-n
  if(!delta)return
  const fee=Math.abs(delta)*10*(2+price*.0001)
  const closed=n*delta<0?Math.min(Math.abs(n),Math.abs(delta)):0
  const pnl=closed*(price-t.cost)*Math.sign(n)*10-fee
  balance-=fee
  if(n*target<=0)t.cost=target?price:0
  else if(Math.abs(target)>Math.abs(n))t.cost=(Math.abs(n)*t.cost+Math.abs(delta)*price)/Math.abs(target)
  fills.push({symbol:'TMF '+t.month,side:delta>0?'BUY':'SELL',fill_price:price,fill_shares:Math.abs(delta),fee,pnl,reason})
  t.q=target
 }
 if(p){
  const px=t.month===month?open:old
  if(!(px>0))throw Error('轉倉行情缺漏')
  balance+=p*10*(px-t.mark)
  if(t.month!==month)adjust(0,px,'換月平倉')
 }
 t.month=month
 adjust(q,open,'日盤調整')
 const risk={high,low,open,qty:q,openingEquity:balance}
 let exit=close
 const sl=ref-Math.sign(q)*2.5*a20
 if((q>0&&low<=sl)||(q<0&&high>=sl)){
  exit=q>0?Math.min(open,Math.floor(sl)):Math.max(open,Math.ceil(sl))
  adjust(0,exit,'停損')
 }
 balance+=q*10*(exit-open)
 t.mark=close
 return {risk,tmf:t,future:balance,margin:Math.abs(t.q)*close*.75}
}
export function replay([benchmark,tape],capital){
 if(!Number.isSafeInteger(capital)||capital<=0)throw Error('請輸入正整數本金')
 const initial=capital*.7,base={date:'2025-12-26',cash:initial,stock:initial,total:capital,future:capital-initial,benchmark,tmf:{q:0,mark:0,cost:0},holds:[],due:0,dd:0,margin:0}
 const days=[],hold=new Map()
 let cash=initial,nav=initial,peak=capital,due=[],rights=[],prev=base
 for(const [i,[date,weak,scale,rebound,rank,rows,actions,tx,index,original]] of tape.entries()){
  const fills=[],miss=[],orders=[]
  due=due.filter(([day,value])=>{if(day>date)return true;cash+=value;return false})
  for(const [kind,s,x,pay] of actions)if(kind===0&&hold.has(s))due.push([pay||'9999',hold.get(s).q*x])
  rights=rights.filter(([day,s,q])=>{if(day>date)return true;const h=hold.get(s);h.q+=q;h.lock-=q;return false})
  for(const [kind,s,x,pay] of actions){
   const h=hold.get(s);if(!h)continue
   if(kind===1){const n=Math.floor(h.q*x+1e-9);h.lock+=n;rights.push([pay,s,n])}
   if(kind===2){h.q=Math.round(h.q*x);h.mark/=x}
   if(kind>2)throw Error('公司行動待確認')
  }
  const budget=Math.min(cash,Math.max(0,initial-(nav-cash)))
  const risk=weak&&1-nav/Math.max(nav,...days.slice(-20).map(d=>d.stock))>=.1 ? .4 : scale
  const occupied=new Set(hold.keys()),chosen=[]
  for(const s of rank){
   if(occupied.size>=4)break
   if(!occupied.has(s)&&!rows[s][8].some(k=>occupied.has(k))){chosen.push(s);occupied.add(s)}
  }
  function order(s,buy,n,limit,[max,price,error],reason){
   if(!n)return
   const q=Math.min(n,max),value=q*price,fee=value*(buy ? .001425 : .00443)
   let pnl=null
   if(q&&buy){
    cash-=value+fee
    const entry=rows[s][2]*price/rows[s][0]
    hold.set(s,{q,lock:0,amount:value+fee,entry,hi:entry,rev:rebound,start:i,mark:price})
   }else if(q){
    const h=hold.get(s),cost=h.amount*q/(h.q+h.lock)
    pnl=value-fee-cost;h.amount-=cost;h.q-=q
    if(!h.q&&!h.lock)hold.delete(s)
    due.push([tape[i+2]?.[0]||'9999',value-fee])
   }
   const o={symbol:s,side:buy?'BUY':'SELL',shares:n,limit,fill_price:price,fill_shares:q,fee,pnl,reason,status:q===n?'filled':q?'partial':error}
   orders.push(o)
   if(q)fills.push(o)
   if(q<n)miss.push({...o,remaining:n-q})
  }
  for(const s of [...hold.keys()].sort()){
   const h=hold.get(s),[ref,,adj,flags,down,sell]=rows[s]
   const mature=i-h.start>=3
   if(h.rev&&h.q&&mature&&(flags&2)&&adj>=h.entry*1.04&&adj>=h.hi*.9)h.rev=false
   if(adj)h.hi=Math.max(h.hi,adj)
   const exit=h.rev?mature||(adj&&adj<=h.hi*.9):
    (flags&1)||(adj&&((h.hi>=h.entry*1.45&&adj<=h.hi*.89)||((flags&4)&&adj<=h.entry*.83)))
   let n=exit?h.q:0
   if(ref&&risk<1&&h.q*ref>initial*(.27*risk+.025))n=Math.max(n,h.q-Math.floor(initial*.27*risk/ref))
   if(ref)n=Math.max(n,h.q-Math.floor(initial*.32/ref))
   if(down>0)order(s,false,n,down,sell,exit?'出場':'減碼')
  }
  for(const s of chosen){
   const r=rows[s],limit=r[6],allocation=Math.min(budget/chosen.length,initial*.27*risk)
   if(limit>=r[4]&&limit>0)order(s,true,Math.floor(allocation/(limit*1.001425)),limit,r[7],rebound?'反彈':'動能')
  }
  const holds=[];let stale=0
  const receivable=due.reduce((v,r)=>v+r[1],0)
  nav=cash+receivable
  for(const [symbol,h] of hold){
   if(rows[symbol][1]>0)h.mark=rows[symbol][1];else stale++
   nav+=(h.q+h.lock)*h.mark
   holds.push({symbol,q:h.q,locked:h.lock,cost:h.amount/(h.q+h.lock),mark:h.mark})
  }
  const ft=futures(prev,capital,tx,fills),total=nav+ft.future
  if(cash<-.000001||hold.size>4||!Number.isFinite(total)||ft.future<ft.margin)throw Error('資金或行情驗證未通過')
  peak=Math.max(peak,total)
  prev={date,stock:nav,cash,due:receivable,holds,total,dd:total/peak-1,benchmark:index,stale,fills,miss,orders,original,...ft}
  days.push(prev)
 }
 return {days,base,plans:{}}
}
