// Derive an educational, unranked review solely from the already-displayed,
// verified evidence. The server separately grades and stores ranked attempts.
import {assetKey,formatAmount,inspect,parseAmount,solve} from './engine.mjs';
const labels=(ids,options)=>ids.map(id=>options.find(o=>o.id===id)?.label??id);
export function validateSelections(dispatch,answers,{complete=false}={}){
 if(!dispatch?.questions||!answers||typeof answers!=='object'||Array.isArray(answers))return false;
 if(Object.keys(answers).some(id=>!dispatch.questions.some(q=>q.id===id)))return false;
 return dispatch.questions.every(q=>{
  const picked=answers[q.id]??[];
  return Array.isArray(picked)&&picked.length<=q.count&&(!complete||picked.length===q.count)&&new Set(picked).size===picked.length&&picked.every(id=>typeof id==='string'&&q.options.some(o=>o.id===id));
 });
}
function solution(q){
 const records=q.records;
 if(q.id==='incoming-total'){const sum=records.filter(r=>r.to===q.expected.to).reduce((a,r)=>a+parseAmount(r.amount),0n);return {answer:[String(sum)],explanation:'All transfers to the stated destination total '+formatAmount(sum)+' XLM.'};}
 if(q.id==='triage'){const e=q.expected;const answer=records.filter(r=>r.memo!==e.memo||assetKey(r)!==assetKey(e)||(q.rule==='route'?parseAmount(r.amount)!==parseAmount(e.amount):r.to!==e.to)).map(r=>r.hash);return {answer,explanation:'The flagged records break one or more of the specified invoice or trail rules.'};}
 if(q.id==='reference-check')return {answer:records.filter(r=>r.memo===q.reference).map(r=>r.hash),explanation:'The selected payments share the specified memo; this alone does not prove settlement.'};
 if(q.id==='ledger-order'||q.id==='latest-ledger'){
  const earliest=q.id==='ledger-order',sequence=(earliest?Math.min:Math.max)(...records.map(r=>r.ledger));
  return {answer:records.filter(r=>r.ledger===sequence).map(r=>r.hash),explanation:'Ledger '+sequence+' is the '+(earliest?'earliest':'latest')+' recorded inclusion sequence among these payments.'};
 }
 if(q.id==='reconstruct-order'){
  const ordered=[...records].sort((a,b)=>a.ledger-b.ledger);
  if(new Set(ordered.map(r=>r.ledger)).size!==ordered.length)throw Error('Ambiguous ledger order.');
  return {answer:ordered.map(r=>r.hash),explanation:'The ledger numbers increase chronologically: '+ordered.map(r=>r.ledger).join(' → ')+'. This proves inclusion sequence, not causation.'};
 }
 if(q.id==='amount-gap'){
  if(records.some(r=>assetKey(r)!==assetKey(records[0])))throw Error('Amounts use different assets.');
  const values=records.map(r=>parseAmount(r.amount)),max=values.reduce((a,b)=>a>b?a:b),min=values.reduce((a,b)=>a<b?a:b),delta=max-min;
  return {answer:[String(delta)],explanation:formatAmount(max)+' minus '+formatAmount(min)+' equals '+formatAmount(delta)+' '+records[0].asset+'. Stellar supports up to seven decimal places.'};
 }
 if(q.id==='diagnosis'){
  const issues=inspect(records[0],{mode:'single',expected:q.expected,usedHashes:q.redemption?[records[0].hash]:[]});
  if(issues.length!==1)throw Error('Ambiguous invoice discrepancy.');
  const option=q.options.find(o=>o.label===issues[0]);
  if(!option)throw Error('Missing discrepancy option.');
  return {answer:[option.id],explanation:issues[0]+' Confirmation alone does not prove a fictional invoice was settled.'};
 }
 if(q.id==='advanced'){
  const trail=q.kind==='ordered';
  const answer=solve(records,{mode:trail?'trail':'split',expected:q.expected,count:q.count,usedHashes:[]});
  return {answer,explanation:trail?'The selected transactions connect the specified endpoints with matching accounts and increasing ledger numbers. This does not prove the same tokens travelled the entire path.':'The selected installments match the required asset, destination and memo, and total exactly '+q.expected.amount+' '+q.expected.asset+'.'};
 }
 throw Error('Unsupported investigation.');
}
export function reviewDispatch(dispatch,answers){
 if(!validateSelections(dispatch,answers,{complete:true}))throw Error('Complete all investigations before reviewing.');
 const results=dispatch.questions.map(q=>{
  const selected=[...answers[q.id]],{answer,explanation}=solution(q);
  if(answer.length!==q.count||new Set(answer).size!==q.count||answer.some(id=>!q.options.some(o=>o.id===id)))throw Error('Review evidence is incomplete.');
  const correct=q.kind==='ordered'?selected.every((id,i)=>id===answer[i]):selected.every(id=>answer.includes(id));
  return {id:q.id,correct,selected,answer:labels(answer,q.options),selectedLabels:labels(selected,q.options),explanation};
 });
 const correct=results.filter(r=>r.correct).length;
 return {day:dispatch.day,correct,score:correct*100,results};
}
export function readDraft(storage,key,dispatch){
 if(!key)return null;
 try{
  const d=JSON.parse(storage.getItem(key)??'null');
  if(!d||d.day!==dispatch.day||!validateSelections(dispatch,d.answers,{complete:!!d.locked}))return null;
  return {answers:d.answers,locked:!!d.locked,round:Math.max(0,Math.min(dispatch.questions.length-1,Number.isInteger(d.round)?d.round:0))};
 }catch{return null;}
}
export function writeDraft(storage,key,dispatch,answers,round,locked){
 if(!key||!validateSelections(dispatch,answers,{complete:locked}))return false;
 try{storage.setItem(key,JSON.stringify({day:dispatch.day,answers,round,locked}));return true;}catch{return false;}
}
