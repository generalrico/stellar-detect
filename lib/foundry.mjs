// Procedural, first-party Stellar TESTNET evidence. No permanent signing keys.
import {Keypair,Account,TransactionBuilder,Networks,Operation,Asset,Memo} from '@stellar/stellar-sdk';
import {HORIZON,fetchReceipt,solve,parseAmount,formatAmount} from './engine.mjs';
const N=10000000n;
const randomInt=n=>crypto.getRandomValues(new Uint32Array(1))[0]%n;
const shuffle=items=>{const a=[...items];for(let i=a.length-1;i>0;i--){const j=randomInt(i+1);[a[i],a[j]]=[a[j],a[i]];}return a;};
const dayIndex=day=>Math.floor(Date.parse(day+'T00:00:00Z')/86400000);
const narratives=[
 {title:'The midnight freight manifest',story:'A relief shipment is held while the bureau reconciles its segmented transport payment.'},
 {title:'The silent relay',story:'A courier reports that a payment reached the operations vault. Reconstruct the actual path rather than trusting the claim.'},
 {title:'The observatory reserve',story:'A research station needs its exact reserve amount. Several confirmed deposits are distractions.'},
 {title:'The ghost junction',story:'A dispatch was routed through competing relay accounts. Find the connected chronological trail.'},
 {title:'The fractured invoice',story:'An equipment vendor receives partial payments followed by suspicious duplicates. Reconstruct the valid settlement.'},
 {title:'The blackout courier',story:'A communications outage leaves multiple payment traces. Follow the verified chain to the destination.'}
];
async function json(url,options={},fetcher=fetch){
 const r=await fetcher(url,{...options,signal:AbortSignal.timeout(25000)});
 if(!r.ok)throw Error('Testnet returned HTTP '+r.status+' at '+new URL(url).hostname);
 return r.json();
}
const recordOptions=records=>records.map((r,i)=>({id:r.hash,label:'Record '+String.fromCharCode(65+i)}));
const amountOptions=(value,asset='XLM')=>shuffle([value,value+1n,value+N,value+2n*N].map(v=>({id:String(v),label:formatAmount(v)+' '+asset})));
const expectedMemo=(r,e)=>r.memo===e.memo&&r.asset===e.asset&&!r.issuer;
export function draftFoundryCase(day){
 const n=dayIndex(day);if(!Number.isFinite(n))throw Error('Invalid UTC date.');
 const story=narratives[((n%6)+6)%6],trail=n%2!==0, accounts=Array.from({length:5},()=>Keypair.random());
 const pk=accounts.map(k=>k.publicKey()),memo='ORB-'+crypto.randomUUID().replaceAll('-','').slice(0,12).toUpperCase();
 const count=n%3===0?3:2;
 const amount=(22n+BigInt(randomInt(24)))*N+BigInt(randomInt(99))*100000n;
 const payment=(from,to,units,ref=memo)=>({from,to,amount:formatAmount(units),memo:ref});
 let plan,expected;
 if(trail){
  const path=count===3?[0,1,2,3]:[0,1,3];
  plan=[...path.slice(0,-1).map((from,i)=>payment(from,path[i+1],amount)),payment(0,4,amount),payment(4,3,amount,memo+'X'),payment(0,3,amount-N)];
  expected={from:pk[0],to:pk[3],amount:formatAmount(amount),memo,asset:'XLM',issuer:null};
 }else{
  const parts=Array.from({length:count},(_,i)=>(8n+BigInt(randomInt(9))+BigInt(i))*N+BigInt(randomInt(99))*100000n);
  const total=parts.reduce((a,b)=>a+b,0n);
  plan=[...parts.map((p,i)=>payment(i%2===0?0:2,3,p)),payment(0,4,total),payment(2,3,total,memo+'X'),payment(0,3,1n*N)];
  expected={to:pk[3],amount:formatAmount(total),memo,asset:'XLM',issuer:null};
 }
 return {day,story,accounts,pk,plan,mode:trail?'trail':'split',count,expected};
}
export function assembleFreshDispatch(day,c,verifiedRecords,verifiedAt=new Date().toISOString(),setupHash=null){
 const n=dayIndex(day),e=c.expected,records=shuffle(verifiedRecords);
 if(records.length!==c.plan.length||new Set(records.map(r=>r.hash)).size!==records.length)throw Error('Missing or duplicate confirmed payment evidence.');
 const solution=solve(records,{mode:c.mode,count:c.count,expected:e,usedHashes:[]});
 if(solution.length!==c.count)throw Error('No unique fresh case solution.');
 const opts=recordOptions(records),q1kind=((n%4)+4)%4;
 let first;
 if(q1kind===0){
  const amounts=records.map(r=>parseAmount(r.amount)),hi=amounts.reduce((a,b)=>a>b?a:b),lo=amounts.reduce((a,b)=>a<b?a:b),delta=hi-lo;
  first={id:'amount-gap',title:'Measure the discrepancy',kind:'select',count:1,prompt:'Compare the confirmed payment amounts. What is the exact difference between the largest and smallest amounts?',records,options:amountOptions(delta),answer:[String(delta)],explanation:formatAmount(hi)+' minus '+formatAmount(lo)+' = '+formatAmount(delta)+' XLM. Do not round ledger amounts.'};
 }else if(q1kind===1){
  const earliest=Math.min(...records.map(r=>r.ledger)),matches=records.filter(r=>r.ledger===earliest);
  first={id:'ledger-order',title:'Find the first signal',kind:'select',count:matches.length,prompt:'Which transfer or transfers entered the earliest ledger in this dossier?',records,options:opts,answer:matches.map(r=>r.hash),explanation:'The smallest ledger number is '+earliest+'. Inclusion sequence is not proof of causation.'};
 }else if(q1kind===2){
  const matches=records.filter(r=>r.memo===e.memo);
  first={id:'reference-check',title:'Recover the reference',kind:'select',count:matches.length,prompt:'Gather every confirmed transfer bearing the exact reference '+e.memo+'. Do not reject a matching memo just because another field differs.',reference:e.memo,records,options:opts,answer:matches.map(r=>r.hash),explanation:'These transfers match the reference exactly. The memo alone does not prove settlement.'};
 }else{
  const incoming=records.filter(r=>r.to===e.to),sum=incoming.reduce((a,r)=>a+parseAmount(r.amount),0n);
  first={id:'incoming-total',title:'Audit the incoming balance',kind:'select',count:1,prompt:'Add the amounts of ALL confirmed transfers sent to the destination in the brief, including those with an incorrect reference. What is the gross incoming amount?',records,expected:e,options:amountOptions(sum),answer:[String(sum)],explanation:'Only payments sent to the specified destination count toward the gross total. Their amounts sum to '+formatAmount(sum)+' XLM.'};
 }
 const rule=c.mode==='trail'?'route':'settlement';
 const rejects=records.filter(r=>rule==='route'?(!expectedMemo(r,e)||parseAmount(r.amount)!==parseAmount(e.amount)):(!expectedMemo(r,e)||r.to!==e.to));
 if(!rejects.length||rejects.length===records.length)throw Error('Ambiguous evidence triage.');
 const middle={id:'triage',title:rule==='route'?'Quarantine corrupted signals':'Quarantine ineligible claims',kind:'select',count:rejects.length,rule,prompt:rule==='route'?'Flag every transfer that has the wrong amount, asset or reference for the trail. Ignore the sender and recipient at this stage.':'Flag every transfer with the wrong receiver, asset or order reference. An eligible installment may be smaller than the invoice.',records,expected:e,options:opts,answer:rejects.map(r=>r.hash),explanation:rule==='route'?'These records break the specified amount, asset or reference rule. Valid endpoints are assessed separately.':'These claims fail the destination, asset or reference check. An eligible installment need not settle the entire invoice.'};
 const last={id:'advanced',title:c.mode==='trail'?'Reconstruct the hidden route':'Reconcile the final settlement',kind:c.mode==='trail'?'ordered':'select',count:c.count,prompt:c.mode==='trail'?'Connect the specified starting sender to the destination in exactly '+c.count+' transfers. The ledger numbers must increase, and each transfer must satisfy the amount, memo and asset.':'Pin the exact '+c.count+' genuine installments that total the invoice. All must match the destination, reference and asset.',records,expected:e,options:opts,answer:solution,explanation:c.mode==='trail'?'The verified accounts connect in increasing ledger order. This proves an account path, not that specific tokens traversed it.':'The selected installments match the invoice fields and total '+e.amount+' XLM exactly.'};
 const questions=[first,middle,last];
 for(const q of questions)if(q.answer.length!==q.count||new Set(q.answer).size!==q.count||q.answer.some(x=>!q.options.some(o=>o.id===x)))throw Error('Invalid generated investigation.');
 return {day,verifiedAt,source:'Case Foundry · newly created and verified Stellar testnet payments',fresh:true,caseTitle:c.story.title,caseStory:c.story.story,setupHash,transactionCount:records.length,questions};
}
export async function generateFreshDispatch(day,{fetcher=fetch,onPhase=async()=>{}}={}){
 const c=draftFoundryCase(day),{accounts,pk,plan}=c;
 await onPhase('funding');
 await json('https://friendbot.stellar.org/?addr='+pk[0],{},fetcher);
 const sender=new Account(pk[0],(await json(HORIZON+'/accounts/'+pk[0],{},fetcher)).sequence);
 const accountStates=[sender];
 async function submit(keyIndex,ops,memo){
  const builder=new TransactionBuilder(accountStates[keyIndex],{fee:'1000',networkPassphrase:Networks.TESTNET}).setTimeout(120);
  if(memo)builder.addMemo(Memo.text(memo));ops.forEach(op=>builder.addOperation(op));
  const tx=builder.build();tx.sign(accounts[keyIndex]);const hash=tx.hash().toString('hex');
  const r=await json(HORIZON+'/transactions',{method:'POST',body:new URLSearchParams({tx:tx.toXDR()})},fetcher);
  if(r.hash!==hash||r.successful!==true)throw Error('Payment not confirmed on Stellar testnet.');
  return hash;
 }
 await onPhase('accounts');
 const setupHash=await submit(0,pk.slice(1).map(destination=>Operation.createAccount({destination,startingBalance:'180'})));
 const created=await Promise.all(pk.slice(1).map(address=>json(HORIZON+'/accounts/'+address,{},fetcher)));
 for(let i=1;i<pk.length;i++)accountStates.push(new Account(pk[i],created[i-1].sequence));
 const refs=[];
 for(const p of plan){
  await onPhase('payment-'+(refs.length+1));
  refs.push({hash:await submit(p.from,[Operation.payment({destination:pk[p.to],asset:Asset.native(),amount:p.amount})],p.memo),p});
 }
 await onPhase('verifying');
 const records=await Promise.all(refs.map(async ({hash,p})=>{
  const r=await fetchReceipt(hash,pk[p.from],fetcher);
  if(r.to!==pk[p.to]||r.memo!==p.memo||r.asset!=='XLM'||parseAmount(r.amount)!==parseAmount(p.amount))throw Error('Payment fields differ from signed transaction plan.');
  return r;
 }));
 return assembleFreshDispatch(day,c,records,new Date().toISOString(),setupHash);
}
