// Exact structural diagnostic only. Never accepts a revised journal or plan.
export function checkpointDifference(previous,current){
 const paths=[];
 const walk=(a,b,p)=>{
  if(Object.is(a,b))return;
  if(a===null||b===null||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b)){paths.push(p);return;}
  const keys=[...new Set([...Object.keys(a),...Object.keys(b)])].sort();
  for(const k of keys){const child=p+'/'+k.replaceAll('~','~0').replaceAll('/','~1');if(!Object.hasOwn(a,k)||!Object.hasOwn(b,k))paths.push(child);else walk(a[k],b[k],child);}
 };
 walk(previous,current,'');
 const hashes=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
 const journal=x=>x?.status==='paper_day_reconciled'&&x.execution_ready===false&&x.orders_published===false&&hashes(x.source_sha256)&&Array.isArray(x.books)&&x.books.length===2&&['OHLC','OLHC'].every(route=>x.books.filter(b=>b.route===route&&b.market_source_sha256===x.source_sha256&&b.execution_ready===false&&b.orders_published===false).length===1);
 const onlySource=paths.length>0&&paths.every(p=>/^\/(source_sha256|books\/[01]\/market_source_sha256)$/.test(p))&&journal(previous)&&journal(current);
 return {classification:paths.length===0?'serialization_only':onlySource?'source_hash_only':'content_changed',paths,previous_source_sha256:previous?.source_sha256??null,current_source_sha256:current?.source_sha256??null};
}
