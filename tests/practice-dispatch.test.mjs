import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makePracticeDispatch} from '../public/practice-dispatch.mjs';
import {reviewDispatch} from '../public/dispatch-review.mjs';
import {isHash,isAccount} from '../public/engine.mjs';
test('96 shuffled campaign replicas have unique solvable questions and no live receipt identifiers or explorer links',()=>{
 const variants=new Set(),modes=new Set(),seen=new Set();
 for(let i=0;i<96;i++){
  const d=makePracticeDispatch('2026-12-17',i%8);assert.equal(d.practice,true);assert.equal(d.fresh,false);assert.equal(d.verifiedAt,null);assert.equal(d.questions.length,3);
  variants.add(d.questions[0].id);modes.add(d.questions[2].kind);seen.add(d.questions[0].records[0].hash);
  for(const q of d.questions)for(const r of q.records){assert.ok(r.simulated);assert.match(r.hash,/^SIM-/);assert.equal(isHash(r.hash),false);assert.equal(isAccount(r.from),false);assert.equal(r.url,null);}
  const a=Object.fromEntries(d.questions.map(q=>[q.id,q.answer]));assert.equal(reviewDispatch(d,a).score,300);
 }
 assert.equal(variants.size,4);assert.equal(modes.size,2);assert.ok(seen.size>90);
});
test('campaign mirrors legacy and fresh field formats without importing real receipts or keys',()=>{
 const titles=['Measure the discrepancy','Read the ledger','Match the order reference','Reconstruct the sequence','Read the latest ledger','Audit the incoming balance'];
 const firsts=['amount-gap','ledger-order','reference-check','reconstruct-order','latest-ledger','incoming-total'];
 for(let i=0;i<96;i++){
  const j=i%firsts.length,format=[{id:firsts[j],title:titles[j],kind:j===3?'ordered':'select'},{id:i%4<2?'diagnosis':'triage',title:i%4<2?'Pinpoint the fault':'Quarantine claims',kind:'select'},{id:'advanced',title:i%2?'Trace the payment path':'Reconcile the installments',kind:i%2?'ordered':'select'}];
  const d=makePracticeDispatch('2026-12-17',i%8,format);
  assert.deepEqual(d.questions.map(({id,title,kind})=>({id,title,kind})),format);
  assert.ok(d.questions.every(q=>q.records.every(r=>r.simulated&&r.url===null)));
  assert.equal(reviewDispatch(d,Object.fromEntries(d.questions.map(q=>[q.id,q.answer]))).score,300);
 }
});
