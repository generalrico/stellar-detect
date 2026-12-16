export const HORIZON='https://horizon-testnet.stellar.org';
export const isHash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
export const isAccount=v=>typeof v==='string'&&/^G[A-Z2-7]{55}$/.test(v);
export function parseAmount(value){
 if(typeof value!=='string'||!/^\d+(?:\.\d{1,7})?$/.test(value))throw Error('Invalid Stellar amount');
 const [whole,fraction='']=value.split('.');
 return BigInt(whole)*10000000n+BigInt(fraction.padEnd(7,'0'));
}
export function formatAmount(n){const sign=n<0n?'-':'';n=n<0n?-n:n;return sign+(n/10000000n)+((n%10000000n)?'.'+String(n%10000000n).padStart(7,'0').replace(/0+$/,''):'');}
export const cleanAmount=v=>formatAmount(parseAmount(v));
export const assetKey=r=>r.asset==='XLM'&&!r.issuer?'native':r.asset+':'+r.issuer;
export function inspect(receipt,c){
 const e=c.expected, bad=[];
 if(c.mode!=='trail'&&receipt.to!==e.to)bad.push('Destination does not match the invoice.');
 if(assetKey(receipt)!==assetKey(e))bad.push(receipt.asset===e.asset?'Same ticker, different issuer.':'Wrong asset.');
 try{
  const amount=parseAmount(receipt.amount), expected=parseAmount(e.amount);
  if(c.mode==='split'){if(amount>expected||amount<=0n)bad.push('Installment is not a valid partial payment.');}
  else if(amount!==expected)bad.push('Wrong amount.');
 }catch{bad.push('Invalid amount.');}
 if(receipt.memo!==e.memo)bad.push('Different order reference.');
 if(c.usedHashes.includes(receipt.hash))bad.push('Already redeemed in the fictional merchant log.');
 return bad;
}
function combinations(list,k){
 if(k===0)return [[]];if(list.length<k)return [];
 return list.flatMap((r,i)=>combinations(list.slice(i+1),k-1).map(rest=>[r,...rest]));
}
export function solve(receipts,c){
 const eligible=receipts.filter(r=>inspect(r,c).length===0);
 let solutions;
 if(c.mode==='single')solutions=eligible.map(r=>[r.hash]);
 else if(c.mode==='split') solutions=combinations(eligible,c.count).filter(group=>group.reduce((sum,r)=>sum+parseAmount(r.amount),0n)===parseAmount(c.expected.amount)).map(group=>group.map(r=>r.hash));
 else if(c.mode==='trail'){
  function walk(account,path,left){
   if(left===0)return account===c.expected.to?[path]:[];
   return eligible.filter(r=>r.from===account&&!path.some(p=>p.hash===r.hash)&&(!path.length||r.ledger>path.at(-1).ledger)).flatMap(r=>walk(r.to,[...path,r],left-1));
  }
  solutions=walk(c.expected.from,[],c.count).map(group=>group.map(r=>r.hash));
 }else throw Error('Unknown puzzle mechanic.');
 if(solutions.length>1)throw Error('Ambiguous case: multiple valid solutions exist.');
 if(c.mode!=='single'&&solutions.length!==1)throw Error('Missing solution for multi-evidence case.');
 return solutions[0]??[];
}
export function verdict(receipts,c,selected){
 if(!Array.isArray(selected)||new Set(selected).size!==selected.length||selected.some(h=>!receipts.some(r=>r.hash===h)))throw Error('Unknown or duplicate evidence selection.');
 const answer=solve(receipts,c);
 const correct=selected.length===answer.length&&(c.mode==='trail'?selected.every((h,i)=>h===answer[i]):selected.every(h=>answer.includes(h)));
 return {correct,answer,findings:receipts.map(r=>{
  const problems=inspect(r,c);
  const included=answer.includes(r.hash);
  const explanation=included?(c.mode==='trail'?'Valid hop '+(answer.indexOf(r.hash)+1)+' in the recorded path.':c.mode==='split'?'Valid installment in the exact total.':'All invoice checks match.'):problems.join(' ')||(c.mode==='trail'?'This transfer does not complete the specified chronological path.':c.mode==='split'?'This eligible installment does not complete the exact total with the other selected evidence.':'Not a valid receipt.');
  return {hash:r.hash,included,explanation};
 })};
}
export function validateManifest(m){
 if(m?.schema!==2||m.network!=='testnet'||!m.campaignId||!Number.isFinite(Date.parse(m.generatedAt))||!Array.isArray(m.cases)||!m.cases.length)throw Error('Invalid testnet campaign manifest.');
 const hashes=new Set(),ids=new Set();
 let chapter=0;
 for(const c of m.cases){
  const e=c.expected;
  if(!c.id||ids.has(c.id)||!c.title||!c.category||!c.story||!c.shop||!['single','split','trail'].includes(c.mode)||!Number.isInteger(c.chapter)||c.chapter<chapter||c.chapter<1||!Number.isSafeInteger(c.xp)||c.xp<1||!isAccount(e?.to)||!e.asset||typeof e.memo!=='string'||(c.mode==='trail'&&!isAccount(e.from))||!Array.isArray(c.hashes)||!c.hashes.length||c.hashes.length>12||!Array.isArray(c.usedHashes)||!c.sources||(!['single'].includes(c.mode)&&(!Number.isInteger(c.count)||c.count<2||c.count>c.hashes.length)))throw Error('Invalid campaign case.');
  if(e.asset==='XLM'?!(!e.issuer):!isAccount(e.issuer))throw Error('Invalid expected asset.');
  parseAmount(e.amount);chapter=c.chapter;ids.add(c.id);
  for(const h of c.hashes){if(!isHash(h)||hashes.has(h)||!isAccount(c.sources[h]))throw Error('Invalid or duplicate evidence.');hashes.add(h);}
  if(c.usedHashes.some(h=>!c.hashes.includes(h)))throw Error('Invalid fictional redemption log.');
 }
 return m;
}
async function json(url,fetcher){
 const response=await fetcher(url,{signal:AbortSignal.timeout(20000),cache:'no-store'});
 if(!response.ok)throw Error('Horizon returned HTTP '+response.status+'.');return response.json();
}
export async function fetchReceipt(hash,source,fetcher=globalThis.fetch){
 if(!isHash(hash)||!isAccount(source))throw Error('Invalid evidence reference.');
 const url=HORIZON+'/transactions/'+hash;
 const [tx,ops]=await Promise.all([json(url,fetcher),json(url+'/operations',fetcher)]);
 const records=ops?._embedded?.records,op=records?.[0];
 if(tx.hash!==hash||tx.successful!==true||tx.operation_count!==1||tx.source_account!==source||tx.memo_type!=='text'||typeof tx.memo!=='string'||records?.length!==1||op?.type!=='payment'||op.transaction_hash!==hash||op.from!==source||!isAccount(op.to)||!Number.isSafeInteger(tx.ledger)||!Number.isFinite(Date.parse(tx.created_at)))throw Error('Unexpected on-chain payment. Evidence was not verified.');
 let asset,issuer=null;
 if(op.asset_type==='native')asset='XLM';
 else if(['credit_alphanum4','credit_alphanum12'].includes(op.asset_type)&&typeof op.asset_code==='string'&&isAccount(op.asset_issuer)){asset=op.asset_code;issuer=op.asset_issuer;}
 else throw Error('Unexpected asset type.');
 parseAmount(op.amount);
 return {hash,amount:op.amount,memo:tx.memo,to:op.to,from:op.from,asset,issuer,ledger:tx.ledger,createdAt:tx.created_at,url};
}
export async function loadCase(c,fetcher=globalThis.fetch){
 const receipts=await Promise.all(c.hashes.map(h=>fetchReceipt(h,c.sources[h],fetcher)));
 solve(receipts,c);return receipts;
}
