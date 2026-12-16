import {loadCase,inspect,solve,parseAmount,formatAmount,assetKey} from './engine.mjs';
import {GAME_POLICY,utcDay} from '../public/game-policy.mjs';
export const dayKey=utcDay;
const dayIndex=day=>Math.floor(Date.parse(day+'T00:00:00Z')/86400000);
const cycle=(a,n)=>a[((n%a.length)+a.length)%a.length];
function permute(items,seed){const list=[...items];let x=(seed>>>0)||1;for(let i=list.length-1;i>0;i--){x=(Math.imul(x,1664525)+1013904223)>>>0;const j=x%(i+1);[list[i],list[j]]=[list[j],list[i]];}return list;}
const recordOptions=records=>records.map((r,i)=>({id:r.hash,label:'Record '+String.fromCharCode(65+i)}));
function labels(ids,options){return ids.map(id=>options.find(o=>o.id===id)?.label??id);}
const cleanRecord=r=>({hash:r.hash,amount:r.amount,asset:r.asset,issuer:r.issuer,memo:r.memo,from:r.from,to:r.to,ledger:r.ledger,createdAt:r.createdAt,url:r.url});
export function dispatchPlan(manifest,day){
 const n=dayIndex(day);
 const quickKind=day>='2026-12-17'?((n%4)+4)%4:((n%3)+3)%3;
 const quick=manifest.cases.filter(c=>(quickKind===1?['print-shop','wrong-turn','no-match','split-payment']:['print-shop','wrong-turn','no-match','double-dip']).includes(c.id));
 const diagnostic=manifest.cases.filter(c=>['print-shop','wrong-turn','no-match','double-dip','asset-double'].includes(c.id));
 const advanced=manifest.cases.filter(c=>c.mode==='split'||c.mode==='trail');
 return {n,quick:cycle(quick,n),diagnostic:cycle(diagnostic,n+1),advanced:cycle(advanced,n),quickKind};
}
export async function generateDispatch(manifest,day,loader=loadCase){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(dayIndex(day)))throw Error('Invalid dispatch date.');
 const plan=dispatchPlan(manifest,day),cache=new Map();
 function records(c){if(!cache.has(c.id))cache.set(c.id,loader(c));return cache.get(c.id);}
 const [qr,dr,ar]=await Promise.all([records(plan.quick),records(plan.diagnostic),records(plan.advanced)]);
 const quick=permute(qr,plan.n+11).map(cleanRecord);
 let first, options=recordOptions(quick);
 if(plan.quickKind===0){
  const earliest=Math.min(...quick.map(r=>r.ledger));const firsts=quick.filter(r=>r.ledger===earliest);
  first={id:'ledger-order',title:'Read the ledger',kind:'select',count:firsts.length,prompt:'Which record or records were included in the earliest ledger?',records:quick,options,answer:firsts.map(r=>r.hash),explanation:'Ledger sequence '+earliest+' is the earliest among these confirmed records. Ledger sequence is evidence of inclusion order.'};
 }else if(plan.quickKind===1){
  const values=quick.map(r=>parseAmount(r.amount));const max=values.reduce((a,b)=>a>b?a:b),min=values.reduce((a,b)=>a<b?a:b),delta=max-min;
  if(quick.some(r=>assetKey(r)!==assetKey(quick[0])))throw Error('Amount comparison requires a shared asset.');
  if(delta===0n)throw Error('Amount discrepancy requires different payment amounts.');
  const choices=[delta,delta+1n,delta+1000000n,delta+10000000n].map(v=>({id:String(v),label:formatAmount(v)+' '+quick[0].asset}));
  first={id:'amount-gap',title:'Measure the discrepancy',kind:'select',count:1,prompt:'Compare the individual payment amounts. What is the exact difference between the highest and lowest amount?',records:quick,options:permute(choices,plan.n+5),answer:[String(delta)],explanation:formatAmount(max)+' minus '+formatAmount(min)+' equals '+formatAmount(delta)+' '+quick[0].asset+'. Stellar amounts have up to seven decimal places.'};
 }else if(plan.quickKind===3){
  const memo=cycle(quick,plan.n).memo,matches=quick.filter(r=>r.memo===memo);
  first={id:'reference-check',title:'Match the order reference',kind:'select',count:matches.length,prompt:'The merchant needs every payment bearing the exact memo '+memo+'. Collect the matching records, even if other fields differ.',records:quick,reference:memo,options,answer:matches.map(r=>r.hash),explanation:'These records share the exact memo '+memo+'. A matching memo alone does not prove settlement.'};
 }else{
  const chronological=[...quick].sort((a,b)=>a.ledger-b.ledger);
  if(new Set(chronological.map(r=>r.ledger)).size===chronological.length)
   first={id:'reconstruct-order',title:'Reconstruct the sequence',kind:'ordered',count:quick.length,prompt:'Place all of these confirmed transactions in ascending ledger order.',records:quick,options,answer:chronological.map(r=>r.hash),explanation:'The ledger numbers increase chronologically. This proves inclusion sequence, not that one payment caused another.'};
  else {
   const latest=Math.max(...quick.map(r=>r.ledger));const matches=quick.filter(r=>r.ledger===latest);
   first={id:'latest-ledger',title:'Read the latest ledger',kind:'select',count:matches.length,prompt:'Which record or records were included in the latest ledger?',records:quick,options,answer:matches.map(r=>r.hash),explanation:'The highest ledger sequence in these records is '+latest+'.'};
  }
 }
 const candidates=dr.map(r=>({r,issues:inspect(r,plan.diagnostic)})).filter(x=>x.issues.length===1);
 if(!candidates.length)throw Error('No unambiguous discrepancy in the chosen evidence.');
 const picked=cycle(candidates,plan.n);
 const faults=['Wrong amount.','Different order reference.','Destination does not match the invoice.','Same ticker, different issuer.','Wrong asset.','Already redeemed in the fictional merchant log.'];
 const reasons=permute([picked.issues[0],...faults.filter(f=>f!==picked.issues[0]).slice(0,3)],plan.n+19).map((label,i)=>({id:'reason-'+i,label}));
 const second={id:'diagnosis',title:'Pinpoint the fault',kind:'select',count:1,prompt:'This payment was confirmed on-chain. Which single invoice rule makes it ineligible?',records:[cleanRecord(picked.r)],expected:plan.diagnostic.expected,shop:plan.diagnostic.shop,redemption:plan.diagnostic.usedHashes.includes(picked.r.hash),options:reasons,answer:[reasons.find(r=>r.label===picked.issues[0]).id],explanation:picked.issues[0]+' Confirmation alone does not establish that a fictional invoice was settled.'};
 const adv=permute(ar,plan.n+31).map(cleanRecord);
 const trail=plan.advanced.mode==='trail';
 const third={id:'advanced',title:trail?'Trace the payment path':'Reconcile the installments',kind:trail?'ordered':'select',count:plan.advanced.count,prompt:trail?'Select the transfers in sender-to-recipient order, with increasing ledger numbers, that connect the stated endpoints.':'Select the '+plan.advanced.count+' eligible installments that exactly settle the stated invoice.',records:adv,expected:plan.advanced.expected,shop:plan.advanced.shop,options:recordOptions(adv),answer:solve(adv,plan.advanced),explanation:trail?'The selected transactions form a chronological account path. This does not prove the same tokens travelled across the entire path.':'The selected installments share the expected asset identity, destination and memo, and total the precise expected amount.'};
 const questions=[first,second,third];for(const q of questions){if(q.answer.length!==q.count||new Set(q.answer).size!==q.count||q.answer.some(a=>!q.options.some(o=>o.id===a)))throw Error('Invalid generated answer.');}
 return {day,verifiedAt:new Date().toISOString(),questions,source:'Original Stellar testnet campaign payments'};
}
export function publicDispatch(d){return {...d,questions:d.questions.map(({answer,explanation,...q})=>q)};}
export function gradeDispatch(d,answers){
 if(!answers||typeof answers!=='object'||Array.isArray(answers)||Object.keys(answers).length!==d.questions.length)throw Error('Answer all three questions before filing.');
 const results=d.questions.map(q=>{
  const selected=answers[q.id];
  if(!Array.isArray(selected)||selected.length!==q.count||new Set(selected).size!==selected.length||selected.some(x=>typeof x!=='string'||!q.options.some(o=>o.id===x)))throw Error('Choose the required number of valid options for each question.');
  const correct=q.kind==='ordered'?selected.every((x,i)=>x===q.answer[i]):selected.every(x=>q.answer.includes(x));
  return {id:q.id,correct,selected,answer:labels(q.answer,q.options),selectedLabels:labels(selected,q.options),explanation:q.explanation};
 });
 const correct=results.filter(r=>r.correct).length;
 return {day:d.day,score:correct*GAME_POLICY.dispatchPointsPerCorrect,correct,results};
}
