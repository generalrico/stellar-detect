import {test} from 'node:test';
import assert from 'node:assert/strict';
import {detectiveReport} from '../public/detective-report.mjs';
const day='2026-12-16',dispatch={day,questions:[{id:'amount-gap',kind:'select'},{id:'diagnosis',kind:'select'},{id:'advanced',kind:'ordered'}]};
const attempt=(correct=[true,false,true])=>({day,score:correct.filter(Boolean).length*100,results:dispatch.questions.map((q,i)=>({id:q.id,correct:correct[i]}))});
test('detective report refuses an active, sealed, missing, inconsistent or pending attempt',()=>{
 assert.equal(detectiveReport(dispatch,attempt()),null);
 assert.equal(detectiveReport(dispatch,{day,sealed:true},{closed:true}),null);
 assert.equal(detectiveReport(dispatch,null,{closed:true}),null);
 assert.equal(detectiveReport(dispatch,{...attempt(),day:'2026-12-15'},{closed:true}),null);
 assert.equal(detectiveReport(dispatch,{day,results:[{id:'amount-gap',correct:true}]},{closed:true}),null);
});
test('revealed report identifies actual successful skills and focused practice without speculating about thinking',()=>{
 const r=detectiveReport(dispatch,attempt(),{closed:true});
 assert.deepEqual(r.strengths,['Exact amount comparison','Payment-path reconstruction']);
 assert.equal(r.missed.length,1);assert.equal(r.missed[0].skill,'Invoice rule checks');assert.match(r.missed[0].guidance,/recipient, asset and issuer/);
 assert.equal(detectiveReport(dispatch,attempt([false,false,false]),{closed:true}).missed.length,3);
 const perfect=detectiveReport(dispatch,attempt([true,true,true]),{closed:true});assert.equal(perfect.missed.length,0);assert.equal(perfect.strengths.length,3);assert.match(perfect.overview,/All investigations correct/);
 assert.deepEqual(detectiveReport(dispatch,attempt(),{sandbox:true}),r);
});
