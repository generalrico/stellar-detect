import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import {handleOrbit} from '../lib/orbit-api.mjs';
import {handleLab} from '../lib/lab.mjs';
import {snapshotLoader} from '../lib/evidence.mjs';
import {solve} from '../lib/engine.mjs';
const manifest=JSON.parse(await readFile(new URL('../lib/manifest.json',import.meta.url)));
const snapshot=JSON.parse(await readFile(new URL('../lib/verified-evidence.json',import.meta.url)));
const loader=snapshotLoader(manifest,snapshot);
async function database(){
 const sql=new DatabaseSync(':memory:');
 for(const name of ['0000_orbit_dispatch','0001_orbit_field_assists','0002_orbit_lab'])sql.exec(await readFile(new URL('../drizzle/'+name+'.sql',import.meta.url),'utf8'));
 const db={prepare(q){let params=[];return {bind(...p){params=p;return this;},async first(){return sql.prepare(q).get(...params)??null;},async all(){return {results:sql.prepare(q).all(...params)};},async run(){return {meta:{changes:Number(sql.prepare(q).run(...params).changes)}};}};}};
 return {db,sql};
}
test('daily embargo: submission, reload and squad stats reveal no answer or score until next UTC day',async()=>{
 const {db,sql}=await database();let now=new Date('2026-12-17T12:00:00Z');
 const req=(path,id,data)=>handleOrbit(new Request('https://example.test/api/orbit/'+path,{method:data===undefined?'GET':'POST',headers:{'oai-authenticated-user-id':id,...(data===undefined?{}:{'Content-Type':'application/json','Origin':'https://example.test'})},...(data===undefined?{}:{body:JSON.stringify(data)})}),db,manifest,{loader,verifiedAt:snapshot.verifiedAt,now});
 for(const id of ['alice','bob'])await req('profile',id,{alias:id});
 sql.exec("INSERT INTO orbit_squads VALUES ('ABCDEF012345','Team','2026-12-17'); INSERT INTO orbit_members VALUES ('alice','ABCDEF012345','2026-12-17'); INSERT INTO orbit_members VALUES ('bob','ABCDEF012345','2026-12-17');");
 const open=await(await req('daily','alice')).json(),refetch=await(await req('daily','alice')).json(),bob=await(await req('daily','bob')).json();
 assert.ok(open.sealed);assert.deepEqual(open.dispatch,refetch.dispatch);assert.ok(open.dispatch.questions.some((q,i)=>JSON.stringify(q.options)!==JSON.stringify(bob.dispatch.questions[i].options)));assert.ok(open.dispatch.questions.some((q,i)=>JSON.stringify(q.records)!==JSON.stringify(bob.dispatch.questions[i].records)));assert.equal(open.archiveReview,null);assert.equal(open.revealAt,'2026-12-18T00:00:00.000Z');assert.ok(open.dispatch.questions.every(q=>!('answer' in q)&&!('explanation' in q)));
 const format=await(await req('practice-format','bob')).json();
 assert.equal(format.day,open.dispatch.day);assert.deepEqual(format.formats,open.dispatch.questions.map(({id,title,kind,rule})=>({id,title,kind,rule:rule??null})));
 assert.ok(format.formats.every(f=>Object.keys(f).sort().join(',')==='id,kind,rule,title'));
 const d=JSON.parse(sql.prepare('SELECT payload FROM orbit_days WHERE day=?').get(open.dispatch.day).payload),answers=Object.fromEntries(d.questions.map(q=>[q.id,q.answer]));
 const filed=await(await req('daily/submit','alice',{day:d.day,answers})).json();assert.deepEqual(filed.attempt,{day:d.day,sealed:true});
 assert.deepEqual((await(await req('daily','alice')).json()).attempt,filed.attempt);
 assert.deepEqual((await(await req('daily/submit','alice',{day:d.day,answers:{}})).json()).attempt,filed.attempt);
 const board=await(await req('status','bob')).json();assert.equal(board.leaderboard.find(r=>r.alias==='alice').totalScore,0);assert.equal((await(await req('status','alice')).json()).dispatchXp,0);assert.equal(board.leaderboard.find(r=>r.alias==='alice').correct,0);
 now=new Date('2026-12-18T00:00:01Z');
 const archive=await(await req('daily?day=2026-12-17','alice')).json();assert.ok(archive.closed);assert.equal(archive.attempt.score,300);assert.equal(archive.attempt.results.length,3);
 const missed=await(await req('daily?day=2026-12-17','bob')).json();assert.equal(missed.attempt,null);assert.equal(missed.archiveReview.length,3);assert.ok(missed.archiveReview.every(r=>r.answer.length&&r.explanation));
 assert.equal((await req('daily/submit','bob',{day:d.day,answers})).status,409);
 assert.equal((await(await req('status','bob')).json()).leaderboard.find(r=>r.alias==='alice').totalScore,300);assert.equal((await(await req('status','alice')).json()).dispatchXp,300);assert.equal((await(await req('daily','alice')).json()).dispatchXp,300);
});
test('lab storage and scoring isolate runs by account; generation fails closed; cap enforced',async()=>{
 const {db}=await database(),day='2026-12-17',user='alice';
 const c=manifest.cases.find(x=>x.mode==='split'),receipts=await loader(c);
 // Explicit test fixture only: server integration test does not claim the snapshot is fresh.
 const testCase={...c,receipts},id=crypto.randomUUID();
 const generated=await handleLab('lab/generate','POST',db,user,day,{id,scenario:'split'},async(_,phase)=>{await phase('verifying');return testCase;});
 assert.equal(generated.status,200);assert.equal((await generated.json()).phase,'ready');
 assert.equal((await handleLab('lab/status','GET',db,'bob',day,{id})).status,404);
 const result=await(await handleLab('lab/verdict','POST',db,user,day,{id,selected:solve(receipts,c)})).json();assert.equal(result.result.correct,true);
 for(let n=0;n<2;n++){const fail=await(await handleLab('lab/generate','POST',db,user,day,{id:crypto.randomUUID(),scenario:'split'},async()=>{throw Error('test failure');})).json();assert.equal(fail.phase,'failed');assert.equal(fail.case,null);}
 assert.equal((await handleLab('lab/generate','POST',db,user,day,{id:crypto.randomUUID(),scenario:'split'},async()=>testCase)).status,429);
});
