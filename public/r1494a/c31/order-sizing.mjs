// This sizes verified candidates. It does not generate signals or place orders.
const isAmount = value => Number.isSafeInteger(value) && value >= 0;
const isCode = value => typeof value === 'string' && /^\d{4,6}$/.test(value);

const buyRate = 14275n, sellRate = 44275n, feeScale = 10000000n;
const fee = (cents, side) => Number((BigInt(cents)*(side==='BUY'?buyRate:sellRate) + feeScale-1n) / feeScale);

export function sizeC31Orders(plan) {
 if (plan?.status !== 'verified_sizing_inputs') throw Error('尚未取得已核對的 C31 逐筆委託輸入');
 const {account, orders, signal_date: signalDate} = plan;
 if (!account || account.as_of !== signalDate || !isAmount(account.navCents) || !account.navCents ||
     !isAmount(account.cashCents) || account.cashCents > account.navCents ||
     !Array.isArray(account.positions) || account.positions.length > 8 ||
     !Array.isArray(orders) || !orders.length) throw Error('帳戶快照或候選委託不完整');
 const positions = new Map();
 for (const p of account.positions) {
  if (!isCode(p.code) || positions.has(p.code) || !isAmount(p.shares) || !p.shares ||
      !isAmount(p.markCents) || !p.markCents || !isAmount(p.markCents*p.shares)) throw Error('庫存資料無法核對');
  positions.set(p.code,p);
 }
 const cap = Number(BigInt(account.navCents)*3n/10n);
 let cash = account.cashCents, occupied = positions.size;
 const seen = new Set();
 return orders.map(order => {
  const {code, sleeve, side, limitCents, upperCents, lowerCents} = order;
  if (!isCode(code) || seen.has(code) || !['BUY','SELL'].includes(side) ||
      !['core','reversal'].includes(sleeve) || ![limitCents,upperCents,lowerCents].every(n=>isAmount(n)&&n>0) ||
      upperCents<=lowerCents || limitCents<lowerCents || limitCents>upperCents) throw Error('標的、委託方向或價格界線無法核對');
  seen.add(code);
  const position = positions.get(code);
  let shares=0, note='';
  if (side==='BUY') {
   if (!isAmount(order.budgetCents)) throw Error('缺少逐筆買入配置');
   const markedValue=position?position.shares*Math.max(position.markCents,limitCents):0;
   const budget=Math.min(cash, order.budgetCents);
   if (limitCents===upperCents) note='漲停價禁止買入';
   else if (!position && occupied>=8) note='已達八檔上限';
   else {
    const affordable=Number(BigInt(budget)*feeScale/(BigInt(limitCents)*(feeScale+buyRate)));
    shares=Math.min(affordable, Math.floor(Math.max(0,cap-markedValue)/limitCents));
    if (!shares) note='可用預算或單檔額度不足一股';
   }
  } else {
   if (!isAmount(order.requestedShares) || order.requestedShares>(position?.shares??0)) throw Error('賣出股數超過已核對庫存');
   if (limitCents===lowerCents) note='跌停價禁止賣出';
   else shares=order.requestedShares;
  }
  const notionalCents=shares*limitCents;
  if (!isAmount(notionalCents)) throw Error('委託金額超出可計算範圍');
  const feeCents=fee(notionalCents,side);
  if (side==='BUY' && shares) {
   cash-=notionalCents+feeCents;
   if (!position) occupied++;
  }
  return {...order,shares,notionalCents,feeCents,netCents:side==='BUY'?notionalCents+feeCents:notionalCents-feeCents,note};
 });
}
