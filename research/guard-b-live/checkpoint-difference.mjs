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

// A revalidation is a new proof of the same immutable day, not a replacement
// journal. Keep the entire replayed checkpoint so history can verify it again.
export function makeCheckpointRevalidation(previous,current){
 const d=checkpointDifference(previous,current);
 if(d.classification!=='source_hash_only'||previous.as_of!==previous.signal_date||current.as_of!==current.signal_date||!/^\d{4}-\d{2}-\d{2}$/.test(current.as_of??'')||!(current.trade_date>current.as_of)||previous.plan_source_sha256!==current.plan_source_sha256||!/^[0-9a-f]{64}$/.test(current.plan_source_sha256??''))throw Error('checkpoint revalidation requires identical dated economic content');
 return {schema:1,scope:'immutable_paper_journal_source_revalidation',as_of:current.as_of,previous_source_sha256:previous.source_sha256,current_source_sha256:current.source_sha256,execution_ready:false,orders_published:false,revalidated_checkpoint:current};
}
export function verifyCheckpointRevalidation(previous,record){
 if(!record||!previous)throw Error('missing checkpoint revalidation');
 const expected=makeCheckpointRevalidation(previous,record.revalidated_checkpoint);
 if(checkpointDifference(expected,record).classification!=='serialization_only')throw Error('checkpoint revalidation evidence mismatch');
 return expected.current_source_sha256;
}
