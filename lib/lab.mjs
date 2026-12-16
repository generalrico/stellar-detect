import {Keypair, Account, TransactionBuilder, Networks, Operation, Asset, Memo} from '@stellar/stellar-sdk';
import {HORIZON,fetchReceipt,solve,verdict} from './engine.mjs';
const scenarios=['split','misdirect','replay'];
const randomInt=n=>crypto.getRandomValues(new Uint32Array(1))[0]%n;
const shuffle=x=>{x=[...x];for(let i=x.length-1;i>0;i--){const j=randomInt(i+1);[x[i],x[j]]=[x[j],x[i]];}return x;};
async function read(url,options={},fetcher=fetch){
 const response=await fetcher(url,{...options,signal:AbortSignal.timeout(25000)});
 if(!response.ok)throw Error('Testnet service returned HTTP '+response.status+'.');
 return response.json();
}
export async function generateLabCase(scenario,onPhase=async()=>{},fetcher=fetch){
 const type=scenarios.includes(scenario)?scenario:scenarios[randomInt(3)];
 const source=Keypair.random(),to=Keypair.random().publicKey(),other=Keypair.random().publicKey(),from=source.publicKey();
 const ref='ORBIT-'+crypto.randomUUID().replaceAll('-','').slice(0,12).toUpperCase(),amount=24+randomInt(17);
 const expected={amount:String(amount),asset:'XLM',issuer:null,to,memo:ref};
 let story, title, plan,usedIndex=-1;
 if(type==='split'){
  const part=8+randomInt(5);
  title='The missing installment';story='A merchant received several transfers for one order. Select exactly two payments that settle the invoice. Both must have the correct memo and recipient.';
  plan=[{amount:part,to,memo:ref},{amount:amount-part,to,memo:ref},{amount,to:other,memo:ref},{amount:part+1,to,memo:ref+'-X'}];
 }else if(type==='misdirect'){
  title='The diverted payment';story='The merchant received a payment claim. Only one confirmed transfer matches the full invoice. Investigate amount, destination and memo before accepting it.';
  plan=[{amount,to,memo:ref},{amount,to:other,memo:ref},{amount,to,memo:ref+'-X'},{amount:amount-1,to,memo:ref}];
 }else{
  title='The double redemption';story='Two matching transfers appear in the evidence. The fictional merchant register marks one as already redeemed. Select the unused payment that can settle this new claim.';
  plan=[{amount,to,memo:ref},{amount,to,memo:ref},{amount,to,memo:ref+'-X'},{amount:amount-1,to,memo:ref}];usedIndex=0;
 }
 await onPhase('funding');
 await read('https://friendbot.stellar.org/?addr='+from,{},fetcher);
 const account=await read(HORIZON+'/accounts/'+from,{},fetcher),signer=new Account(from,account.sequence);
 async function submit(ops,memo){
  const builder=new TransactionBuilder(signer,{fee:'1000',networkPassphrase:Networks.TESTNET}).setTimeout(120);
  if(memo)builder.addMemo(Memo.text(memo));
  ops.forEach(op=>builder.addOperation(op));const tx=builder.build();tx.sign(source);
  const hash=tx.hash().toString('hex');
  const response=await read(HORIZON+'/transactions',{method:'POST',body:new URLSearchParams({tx:tx.toXDR()})},fetcher);
  if(response.hash!==hash||response.successful!==true)throw Error('Ledger confirmation was not verified.');
  return hash;
 }
 await onPhase('accounts');
 const setupHash=await submit([to,other].map(destination=>Operation.createAccount({destination,startingBalance:'2'})));
 const hashes=[];
 for(let i=0;i<plan.length;i++){
  await onPhase('payment-'+(i+1));const p=plan[i];
  hashes.push(await submit([Operation.payment({destination:p.to,asset:Asset.native(),amount:String(p.amount)})],p.memo));
 }
 await onPhase('verifying');
 const receipts=shuffle(await Promise.all(hashes.map(h=>fetchReceipt(h,from,fetcher))));
 const c={title,story,scenario:type,mode:type==='split'?'split':'single',count:type==='split'?2:1,expected,usedHashes:usedIndex>=0?[hashes[usedIndex]]:[],hashes:receipts.map(r=>r.hash),receipts,setupHash,verifiedAt:new Date().toISOString()};
 if(solve(receipts,c).length!==c.count)throw Error('Fresh case did not resolve uniquely.');
 return c;
}
const response=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
const fail=(error,status=400)=>response({error},status);
const st=(db,q,...a)=>db.prepare(q).bind(...a);
const row=(db,id,user)=>st(db,'SELECT * FROM orbit_lab_runs WHERE id=? AND user_id=?',id,user).first();
function expose(r){return {id:r.id,phase:r.phase,case:r.payload?JSON.parse(r.payload):null,result:r.result_json?JSON.parse(r.result_json):null,error:r.error,createdAt:r.created_at,updatedAt:r.updated_at};}
const validId=id=>typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id);
export async function handleLab(path,method,db,id,day,body={},generator=generateLabCase,free=false){
 if(!id)return fail('Sign in to generate a fresh case. No wallet connection required.',401);
 if(method==='GET'&&path==='lab/status'){
  if(!validId(body.id))return fail('Invalid run identifier.');
  const r=await row(db,body.id,id);if(!r)return fail('Case run not found.',404);if(!['ready','failed'].includes(r.phase)&&Date.now()-Date.parse(r.updated_at)>300000){await st(db,"UPDATE orbit_lab_runs SET phase='failed',error=? WHERE id=? AND user_id=? AND phase NOT IN ('ready','failed')",'Generation timed out before verification. No unverified case is shown. Start a new run.',body.id,id).run();return response(expose(await row(db,body.id,id)));}return response(expose(r));
 }
 if(path==='lab/generate'&&method==='POST'){
  if(!validId(body.id)||!['surprise',...scenarios].includes(body.scenario))return fail('Choose a valid case type.');
  const existing=await row(db,body.id,id);if(existing)return response(expose(existing));
  const stamp=new Date().toISOString();
  const insert=free?await st(db,"INSERT OR IGNORE INTO orbit_lab_runs(id,user_id,day,phase,created_at,updated_at) VALUES (?,?,?,'funding',?,?)",body.id,id,day,stamp,stamp).run():await st(db,"INSERT OR IGNORE INTO orbit_lab_runs(id,user_id,day,phase,created_at,updated_at) SELECT ?,?,?,'funding',?,? WHERE (SELECT COUNT(*) FROM orbit_lab_runs WHERE user_id=? AND day=?)<3 AND (SELECT COUNT(*) FROM orbit_lab_runs WHERE day=?)<24 AND NOT EXISTS (SELECT 1 FROM orbit_lab_runs WHERE user_id=? AND phase NOT IN ('ready','failed') AND updated_at>?)",
    body.id,id,day,stamp,stamp,id,day,day,id,new Date(Date.now()-300000).toISOString()).run();
  if(!insert.meta?.changes)return fail('Lab limit reached or another run is active. Up to 3 attempts per account each UTC day; try again after the reset.',429);
  try{
   const c=await generator(body.scenario,async phase=>{await st(db,'UPDATE orbit_lab_runs SET phase=?,updated_at=? WHERE id=? AND user_id=?',phase,new Date().toISOString(),body.id,id).run();});
   await st(db,"UPDATE orbit_lab_runs SET phase='ready',payload=?,updated_at=? WHERE id=? AND user_id=?",JSON.stringify(c),new Date().toISOString(),body.id,id).run();
  }catch(e){
   console.error('Testnet case generation failed:',e?.message);
   await st(db,"UPDATE orbit_lab_runs SET phase='failed',error=?,updated_at=? WHERE id=? AND user_id=?", 'Testnet could not confirm every new payment. No unverified case is shown. Try a new case when the service is available.',new Date().toISOString(),body.id,id).run();
  }
  return response(expose(await row(db,body.id,id)));
 }
 if(path==='lab/verdict'&&method==='POST'){
  if(!validId(body.id))return fail('Invalid run identifier.');
  const r=await row(db,body.id,id);if(!r||r.phase!=='ready')return fail('Generate a verified case first.',409);
  if(r.result_json)return response(expose(r));
  const c=JSON.parse(r.payload);
  if(!Array.isArray(body.selected)||body.selected.length!==c.count)return fail('Select the required number of payments.');
  let result;try{result=verdict(c.receipts,c,body.selected);result.selected=body.selected;}catch(e){return fail(e.message);}
  await st(db,'UPDATE orbit_lab_runs SET result_json=? WHERE id=? AND user_id=? AND result_json IS NULL',JSON.stringify(result),body.id,id).run();
  return response(expose(await row(db,body.id,id)));
 }
 return fail('Unknown lab request.',404);
}
