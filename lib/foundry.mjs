// Procedural, first-party Stellar TESTNET evidence. No permanent signing keys.
import {Keypair,Account,TransactionBuilder,Networks,Operation,Asset,Memo} from '@stellar/stellar-sdk';
import {HORIZON,fetchReceipt,parseAmount,formatAmount} from './engine.mjs';
import {assembleDispatch} from '../public/dispatch-template.mjs';
const N=10000000n;
const randomInt=n=>crypto.getRandomValues(new Uint32Array(1))[0]%n;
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
export function assembleFreshDispatch(day,c,verifiedRecords,verifiedAt=new Date().toISOString(),setupHash=null){return assembleDispatch(day,c,verifiedRecords,{verifiedAt,setupHash});}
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
