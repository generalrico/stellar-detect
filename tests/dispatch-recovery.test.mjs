import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import {generateDispatch,publicDispatch,gradeDispatch} from '../lib/dispatch.mjs';
import {snapshotLoader} from '../lib/evidence.mjs';
import {handleOrbit} from '../lib/orbit-api.mjs';
import {reviewDispatch,readDraft,writeDraft,validateSelections} from '../public/dispatch-review.mjs';
const manifest=JSON.parse(await readFile(new URL('../lib/manifest.json',import.meta.url)));
const snapshot=JSON.parse(await readFile(new URL('../lib/verified-evidence.json',import.meta.url)));
const loader=snapshotLoader(manifest,snapshot);
const now=new Date('2026-12-16T12:00:00Z');
const date=now.toISOString().slice(0,10);
const correctFor=d=>Object.fromEntries(d.questions.map(q=>[q.id,q.answer]));
test('local review matches server grade and labels for 60 rotations, including incorrect answers',async()=>{
 for(let i=0;i<60;i++){
  const d=await generateDispatch(manifest,new Date(+now+i*86400000).toISOString().slice(0,10),loader),p=publicDispatch(d);
  const correct=correctFor(d);
  if(d.questions[0].id==='amount-gap'){assert.ok(new Set(d.questions[0].records.map(r=>r.amount)).size>1);assert.ok(BigInt(correct['amount-gap'][0])>0n);}
  const altered=Object.fromEntries(d.questions.map(q=>[q.id,q.options.slice(0,q.count).map(o=>o.id)]));
  for(const choices of [correct,altered]){
   const actual=reviewDispatch(p,choices),expected=gradeDispatch(d,choices);
   assert.equal(actual.score,expected.score);assert.equal(actual.correct,expected.correct);
   for(let i=0;i<3;i++){const a=actual.results[i],b=expected.results[i];assert.deepEqual(a.answer,b.answer);assert.deepEqual(a.selectedLabels,b.selectedLabels);assert.equal(a.correct,b.correct);assert.ok(a.explanation);}
  }
  assert.throws(()=>reviewDispatch(p,{}));
 }
});
test('drafts survive refresh, reject invalid and expired choices, and preserve original locked answers',async()=>{
 const d=await generateDispatch(manifest,date,loader),p=publicDispatch(d),choices=correctFor(d);
 const map=new Map(),storage={setItem:(k,v)=>map.set(k,v),getItem:k=>map.get(k)};
 assert.ok(writeDraft(storage,'account-draft',p,{[p.questions[0].id]:choices[p.questions[0].id]},0,false));
 assert.equal(readDraft(storage,'account-draft',p).locked,false);
 assert.ok(writeDraft(storage,'account-draft',p,choices,2,true));
 const restored=readDraft(storage,'account-draft',p);
 assert.equal(restored.locked,true);assert.deepEqual(restored.answers,choices);assert.equal(reviewDispatch(p,restored.answers).score,300);
 assert.equal(readDraft(storage,'another-account',p),null);
 assert.equal(readDraft(storage,'account-draft',{...p,day:'2026-12-17'}),null);
 assert.equal(validateSelections(p,{...choices,garbage:[]},{complete:true}),false);
 assert.equal(writeDraft(storage,'account-draft',p,{},0,true),false);
 assert.deepEqual(readDraft(storage,'account-draft',p).answers,choices);
});
test('form submission uses authenticated same-origin POST, records once, and reconciles on GET',async()=>{
 const sql=new DatabaseSync(':memory:');
 sql.exec(await readFile(new URL('../drizzle/0000_orbit_dispatch.sql',import.meta.url),'utf8'));
 sql.exec(await readFile(new URL('../drizzle/0001_orbit_field_assists.sql',import.meta.url),'utf8'));
 const db={prepare(query){let params=[];return {bind(...v){params=v;return this;},async first(){return sql.prepare(query).get(...params)??null;},async all(){return {results:sql.prepare(query).all(...params)};},async run(){return {meta:{changes:Number(sql.prepare(query).run(...params).changes)}};}};}};
 const request=async(path,id,data,{origin='https://example.test',site='same-origin',form=true}={})=>{
  const headers={...(id?{'oai-authenticated-user-id':id}:{}),...(data===undefined?{}:{'Content-Type':form?'application/x-www-form-urlencoded':'application/json','Origin':origin,'Sec-Fetch-Site':site})};
  return handleOrbit(new Request('https://example.test/api/orbit/'+path,{method:data===undefined?'GET':'POST',headers,...(data===undefined?{}:{body:form?new URLSearchParams({payload:JSON.stringify(data)}):JSON.stringify(data)})}),db,manifest,{loader,verifiedAt:snapshot.verifiedAt,now});
 };
 assert.equal((await request('profile','player',{alias:'Tester'},{origin:'https://other.test',site:'cross-site'})).status,403);
 assert.equal((await request('profile',null,{alias:'Tester'})).status,401);
 assert.equal((await request('profile','player',{alias:'Tester'})).status,200);
 const opened=await (await request('daily','player')).json();
 assert.ok(/^[a-f0-9]{64}$/.test(opened.draftScope));assert.equal(opened.attempt,null);assert.equal(opened.hint,null);
 assert.notEqual((await (await request('daily','different-player')).json()).draftScope,opened.draftScope);
 const firstQuestion=opened.dispatch.questions[0].id,secondQuestion=opened.dispatch.questions[1].id;
 assert.equal((await request('daily/hint',null,{day:date,questionId:firstQuestion})).status,401);
 assert.equal((await request('daily/hint','player',{day:'2026-12-15',questionId:firstQuestion})).status,409);
 assert.equal((await request('daily/hint','player',{day:date,questionId:'invalid'})).status,400);
 const unlocked=(await (await request('daily/hint','player',{day:date,questionId:firstQuestion})).json()).hint;
 assert.equal(unlocked.questionId,firstQuestion);assert.ok(unlocked.plain);assert.equal(unlocked.steps.length,3);assert.ok(unlocked.format);
 assert.ok(!('answer' in unlocked));
 assert.deepEqual((await (await request('daily/hint','player',{day:date,questionId:secondQuestion})).json()).hint,unlocked);
 assert.deepEqual((await (await request('daily','player')).json()).hint,unlocked);
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM orbit_field_assists').get().n,1);
 assert.equal((await (await request('daily','different-player')).json()).hint,null);
 const d=JSON.parse(sql.prepare('SELECT payload FROM orbit_days WHERE day=?').get(date).payload),answers=correctFor(d);
 // Incorrect client score is ignored. A lost response is recoverable by a read.
 assert.equal((await request('daily/submit','player',{day:date,answers,score:9000})).status,200);
 const recovered=await (await request('daily','player')).json();
 assert.equal(recovered.attempt.score,300);assert.equal(recovered.attempt.results.length,3);assert.equal((await request('daily/hint','player',{day:date,questionId:secondQuestion})).status,409);
 const repeated=await (await request('daily/submit','player',{day:date,answers:{}})).json();
 assert.equal(repeated.alreadyFiled,true);assert.deepEqual(repeated.attempt,recovered.attempt);
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM orbit_attempts').get().n,1);
});
test('mobile-client state renders a real review when POST returns HTML; retry records rank',async()=>{
 const d=await generateDispatch(manifest,date,loader),dispatch=publicDispatch(d),correct=correctFor(d);
 const events=new Map(),elements=new Map(),map=new Map();
 const element=id=>{if(!elements.has(id))elements.set(id,{hidden:true,innerHTML:'',textContent:'',querySelectorAll:()=>[],scrollIntoView(){},open:false,showModal(){this.open=true},close(){this.open=false}});return elements.get(id);};
 const status={dispatch,profile:{alias:'Tester'},signedIn:true,draftScope:'fixture',attempt:null};
 // A minimal DOM event harness tests the actual rendered strings and fetch contract,
 // without creating any real player or writing to a production leaderboard.
 const old={};
 const install=(key,value)=>{old[key]=Object.getOwnPropertyDescriptor(globalThis,key);Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});};
 let fail=true,submitted=0,hints=0,release;
 install('document',{getElementById:element,querySelectorAll:()=>[],addEventListener:(name,cb)=>events.set(name,cb)});
 install('window',{localStorage:{setItem:(k,v)=>map.set(k,v),getItem:k=>map.get(k),removeItem:k=>map.delete(k)},addEventListener(){},scrollTo(){}});
 install('location',{hash:'#daily',search:'',origin:'https://example.test'});
 install('history',{pushState(){},replaceState(){}});
 install('requestAnimationFrame',cb=>cb());
 install('matchMedia',()=>({matches:true}));
 install('fetch',async(path,config)=>{
  if(path.endsWith('/daily'))return Response.json(status);
  if(path.endsWith('/daily/hint')){hints++;const payload=JSON.parse(config.body.get('payload'));assert.equal(payload.questionId,dispatch.questions[0].id);status.hint={questionId:payload.questionId,plain:'Compare the evidence',steps:['Inspect amounts','Subtract','Choose matching amount'],format:'One amount in XLM.'};return Response.json({hint:status.hint});}
  if(path.endsWith('/daily/submit')){
   submitted++;assert.equal(config.method,'POST');
   const payload=JSON.parse(config.body.get('payload'));assert.deepEqual(payload.answers,correct);
   if(fail){await new Promise(r=>{release=r});return new Response('<html>Service unavailable</html>',{status:503,headers:{'Content-Type':'text/html'}});}
   status.attempt=gradeDispatch(d,payload.answers);return Response.json({attempt:status.attempt});
  }
  throw Error('Unexpected API request '+path);
 });
 const settle=()=>new Promise(r=>setImmediate(r));
 const click=async(dataset)=>{await events.get('click')({target:{closest:()=>({dataset,disabled:false})}});await settle()};
 try{
  await import('../public/social-v052.mjs?test=dispatch-recovery');await settle();
  const ui=element('dispatchView');
  assert.match(ui.innerHTML,/Today’s assignments/);
  assert.match(ui.innerHTML,/Need a hint/);
  assert.match(ui.innerHTML,/Compare these/);
  assert.match(ui.innerHTML,/record-fingerprint/);
  await click({social:'hint'});assert.ok(element('assistDialog').open);assert.match(element('assistContent').innerHTML,/1 assist remaining/);
  await click({social:'hint-confirm'});await settle();assert.equal(hints,1);assert.match(element('assistContent').innerHTML,/What the question means/);assert.match(element('assistContent').innerHTML,/What your answer should look like/);
  await click({social:'hint-close'});assert.equal(element('assistDialog').open,false);assert.match(ui.innerHTML,/Review assist/);
  for(let i=0;i<3;i++){
   for(const id of correct[d.questions[i].id])await click({social:'choose',option:id});
   if(i<2){await click({social:'next'});assert.match(ui.innerHTML,/Assist used/);}
  }
  assert.match(ui.innerHTML,/3 of 3 answered/);
  await click({social:'submit'});
  assert.match(ui.innerHTML,/Evidence review complete/);
  assert.match(ui.innerHTML,/Checking ranked submission/);
  assert.match(ui.innerHTML,/Your answer:/);
  assert.match(ui.innerHTML,/Correct answer:/);
  assert.doesNotMatch(ui.innerHTML,/Ranked score recorded/);
  release();await settle();await settle();
  assert.match(ui.innerHTML,/Ranked submission pending/);
  assert.match(ui.innerHTML,/HTTP 503/);
  assert.match(ui.innerHTML,/Retry ranked submission/);
  assert.ok(JSON.parse(map.get('stellar-detect-dispatch-v2:fixture')).locked);
  fail=false;await click({social:'retry-submit'});await settle();
  assert.equal(submitted,2);assert.match(ui.innerHTML,/Ranked score recorded/);
  assert.match(ui.innerHTML,/Perfect dispatch/);
  assert.equal(map.has('stellar-detect-dispatch-v2:fixture'),false);
 }finally{for(const [key,desc] of Object.entries(old)){if(desc)Object.defineProperty(globalThis,key,desc);else delete globalThis[key];}}
});
