import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import {draftFoundryCase,assembleFreshDispatch} from '../lib/foundry.mjs';
import {gradeDispatch,publicDispatch} from '../lib/dispatch.mjs';
import {reviewDispatch} from '../public/dispatch-review.mjs';
import {explainQuestion} from '../lib/field-assist.mjs';
import {prepareFreshDay,foundryStatus,validateFreshPack} from '../lib/foundry-jobs.mjs';
import {directorAccess,activateDirector} from '../lib/operator.mjs';
import {handleOrbit} from '../lib/orbit-api.mjs';
import {snapshotLoader} from '../lib/evidence.mjs';
const root=new URL('../',import.meta.url);
const read=async p=>JSON.parse(await readFile(new URL(p,root)));
const seed=await read('lib/foundry-reserves.json');
const manifest=await read('lib/manifest.json'),snapshot=await read('lib/verified-evidence.json');
const loader=snapshotLoader(manifest,snapshot);
function fixture(day){
 // Local test-only records for procedural puzzle property testing. Never shipped
 // as ledger evidence, deployed as content, or used as production proof.
 const c=draftFoundryCase(day);
 const records=c.plan.map((p,i)=>({hash:String(i+1).padStart(64,'0'),from:c.pk[p.from],to:c.pk[p.to],amount:p.amount,memo:p.memo,asset:'XLM',issuer:null,ledger:100+i,createdAt:'2026-12-16T09:00:00Z',url:'https://horizon-testnet.stellar.org/transactions/'+String(i+1).padStart(64,'0')}));
 return assembleFreshDispatch(day,c,records,'2026-12-16T09:00:00Z');
}
async function dbSetup(){
 const sql=new DatabaseSync(':memory:');
 for(const file of ['0000_orbit_dispatch','0001_orbit_field_assists','0002_orbit_lab','0003_orbit_onboarding','0004_orbit_director','0005_orbit_foundry'])sql.exec(await readFile(new URL('drizzle/'+file+'.sql',root),'utf8'));
 const db={prepare(q){let a=[];return {bind(...v){a=v;return this;},async first(){return sql.prepare(q).get(...a)??null;},async all(){return {results:sql.prepare(q).all(...a)};},async run(){return {meta:{changes:Number(sql.prepare(q).run(...a).changes)}};}};}};
 return {sql,db};
}
test('60 procedural variants resolve uniquely with consistent hints, grades and local review',()=>{
 for(let i=0;i<60;i++){
  const day=new Date(Date.UTC(2026,11,17+i)).toISOString().slice(0,10),d=fixture(day);
  const answers=Object.fromEntries(d.questions.map(q=>[q.id,q.answer]));
  assert.equal(validateFreshPack(d,day),d);
  assert.equal(gradeDispatch(d,answers).score,300);
  assert.equal(reviewDispatch(publicDispatch(d),answers).score,300);
  for(const q of publicDispatch(d).questions){assert.equal('answer' in q,false);assert.equal('explanation' in q,false);assert.ok(explainQuestion(q).format);}
 }
});
test('actual verified reserve packs contain distinct tx hashes and solvable cases',{skip:!Object.keys(seed).length&&'Unreleased production dispatches are deliberately excluded from the public source.'},()=>{
 const all=[];
 for(const d of Object.values(seed)){
  assert.equal(d.fresh,true);assert.equal(d.transactionCount,d.questions[0].records.length);
  const answers=Object.fromEntries(d.questions.map(q=>[q.id,q.answer]));assert.equal(gradeDispatch(d,answers).score,300);assert.equal(reviewDispatch(publicDispatch(d),answers).score,300);
  for(const r of d.questions[0].records){assert.match(r.hash,/^[0-9a-f]{64}$/);assert.ok(r.url.startsWith('https://horizon-testnet.stellar.org/transactions/'));all.push(r.hash);}
 }
 assert.equal(new Set(all).size,all.length);
});
test('foundry machine idempotently queues tomorrow, protects future answer keys and never replaces a published dispatch',async()=>{
 const {sql,db}=await dbSetup();const day='2026-12-16',at=new Date(day+'T11:00:00Z'),target='2026-12-17';let calls=0;
 const generator=async()=>{calls++;return seed[target]??fixture(target);};
 const [a,b]=await Promise.all([prepareFreshDay(db,{day,generator,at}),prepareFreshDay(db,{day,generator,at})]);
 assert.equal(calls,1);assert.equal((await foundryStatus(db,target)).fresh,true);
 assert.equal((await prepareFreshDay(db,{day,generator,at})).fresh,true);assert.equal(calls,1);
 assert.equal(sql.prepare('SELECT count(*) n FROM orbit_days').get().n,1);
 assert.equal(JSON.stringify(await foundryStatus(db,target)).includes('answer'),false);
 await assert.rejects(prepareFreshDay(db,{day,target:'2026-12-20',generator,at}));
 const options={loader,verifiedAt:snapshot.verifiedAt,now:at,foundryEnabled:true,seeds:seed,freshGenerator:generator};
 const future=await handleOrbit(new Request('https://example.test/api/orbit/daily?day=2026-12-17'),db,manifest,options);assert.equal(future.status,400);
 const service=await handleOrbit(new Request('https://example.test/api/orbit/foundry/prepare',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}),db,manifest,options);assert.equal(service.status,200);assert.equal((await service.json()).fresh,true);assert.equal(calls,1);
 const visible=await handleOrbit(new Request('https://example.test/api/orbit/daily'),db,manifest,{...options,now:new Date('2026-12-17T00:00:00Z')});const data=await visible.json();assert.equal(data.dispatch.fresh,true);assert.equal(data.sealed,true);assert.ok(data.dispatch.questions.every(q=>!('answer' in q)));
 sql.close();
});
test('failure produces no unverified dispatch and owner activation binds exactly one account',async()=>{
 const {db,sql}=await dbSetup(),day='2026-12-16',target='2026-12-17';
 const job=await prepareFreshDay(db,{day,generator:async()=>{throw Error('fixture outage');},at:new Date(day+'T11:00:00Z')});assert.equal(job.ready,false);assert.equal(job.job.phase,'failed');
 assert.equal(sql.prepare('SELECT count(*) n FROM orbit_days').get().n,0);
 const code='TEST-PRIVATE-CODE',hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(code))).toString('hex'),req=new Request('https://example.test');
 assert.equal((await directorAccess(req,db,'player','owner@example.test',hash)).activationAvailable,true);
 assert.equal((await activateDirector(db,null,day,code,hash)).status,401);
 assert.equal((await activateDirector(db,'other',day,'incorrect',hash)).status,403);
 assert.equal((await activateDirector(db,'owner',day,code,hash)).status,200);
 assert.equal((await activateDirector(db,'other',day,code,hash)).status,403);
 assert.equal((await directorAccess(req,db,'owner','owner@example.test',hash)).admin,true);
 assert.equal((await directorAccess(req,db,'other','owner@example.test',hash)).admin,false);
 sql.close();
});

test('foundry validation rejects wrong answer and fabricated simulation identifiers',()=>{
 const day='2026-12-18',d=fixture(day);
 const corrupt=structuredClone(d),q=corrupt.questions[0];q.answer=[q.options.find(o=>!q.answer.includes(o.id)).id];
 assert.throws(()=>validateFreshPack(corrupt,day));
 const fake=structuredClone(d);fake.questions[0].records[0].hash='SIM-1';assert.throws(()=>validateFreshPack(fake,day));
});

test('hosted historical reserves cannot award ranked points, while fresh dossiers remain sealed and ranked',async()=>{
 const day='2026-12-18',now=new Date(day+'T10:00:00Z');
 for(const fresh of [false,true]){
  const {sql,db}=await dbSetup();
  const dispatch=fresh?fixture(day):await (await import('../lib/dispatch.mjs')).generateDispatch(manifest,day,loader);
  // Pre-existing stored reserve or fresh dossier; neither needs network access.
  sql.prepare('INSERT INTO orbit_days(day,payload,verified_at) VALUES (?,?,?)').run(day,JSON.stringify(dispatch),dispatch.verifiedAt);
  const opts={loader,verifiedAt:snapshot.verifiedAt,now,foundryEnabled:true,campaignPracticeOnly:true};
  const api=(path,data)=>handleOrbit(new Request('https://example.test/api/orbit/'+path,{method:data?'POST':'GET',headers:{'oai-authenticated-user-id':'test-user','Content-Type':'application/json'},...(data?{body:JSON.stringify(data)}:{})}),db,manifest,opts);
  assert.equal((await api('profile',{alias:'Tester'})).status,200);
  const opened=await (await api('daily')).json();
  assert.equal(opened.practiceOnly,!fresh);
  assert.ok(opened.dispatch.questions.every(q=>!('answer' in q)&&!('explanation' in q)));
  const answers=Object.fromEntries(dispatch.questions.map(q=>[q.id,q.answer]));
  const submitted=await api('daily/submit',{day,answers});
  assert.equal(submitted.status,fresh?200:409);
  if(fresh)assert.deepEqual((await submitted.json()).attempt,{day,sealed:true});
  else assert.match((await submitted.json()).error,/unranked/i);
  assert.equal(sql.prepare('SELECT COUNT(*) n FROM orbit_attempts').get().n,fresh?1:0);
  if(!fresh)assert.equal((await api('daily/hint',{day,questionId:dispatch.questions[0].id})).status,409);
  assert.equal((await (await api('status')).json()).dispatchXp,0);
  sql.close();
 }
});
