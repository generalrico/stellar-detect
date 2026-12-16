import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import {loadCase,validateManifest} from '../lib/engine.mjs';
import {generateDispatch,gradeDispatch,publicDispatch} from '../lib/dispatch.mjs';
import {handleOrbit} from '../lib/orbit-api.mjs';
const manifest=validateManifest(JSON.parse(await readFile(new URL('../lib/manifest.json',import.meta.url),'utf8')));
const date = new Date('2026-12-16T12:00:00Z');
const records=new Map();
for(const c of manifest.cases){const r=await loadCase(c);records.set(c.id,r);console.log(c.title+': '+r.length+' live original payments verified.');}
const loader=async c=>records.get(c.id);
function sqliteD1(){
 const sql=new DatabaseSync(':memory:');
 return {sql,prepare(query){let params=[];return {bind(...v){params=v;return this;},async first(){return sql.prepare(query).get(...params)??null;},async all(){return {results:sql.prepare(query).all(...params)};},async run(){const r=sql.prepare(query).run(...params);return {meta:{changes:Number(r.changes)}};}};},
 async batch(statements){sql.exec('BEGIN');try{const r=[];for(const s of statements)r.push(await s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
}
const db=sqliteD1();db.sql.exec(await readFile(new URL('../drizzle/0000_orbit_dispatch.sql',import.meta.url),'utf8'));db.sql.exec(await readFile(new URL('../drizzle/0001_orbit_field_assists.sql',import.meta.url),'utf8'));
const request=(path,id,data,origin='https://example.test')=>handleOrbit(new Request('https://example.test/api/orbit/'+path,{method:data===undefined?'GET':'POST',headers:{...(id?{'oai-authenticated-user-id':id}:{}),...(data===undefined?{}:{'Content-Type':'application/json','Origin':origin})},...(data===undefined?{}:{body:JSON.stringify(data)})}),db,manifest,{loader,now:date});
const payload=async(path,id,data,expected=200,origin)=>{const r=await request(path,id,data,origin);assert.equal(r.status,expected,await r.clone().text());return r.json();};
test('60 UTC rotations produce clear, objectively gradeable and nonduplicated options',async()=>{
 const variants=new Set();
 for(let i=0;i<60;i++){
  const day=new Date(+date+i*86400000).toISOString().slice(0,10),d=await generateDispatch(manifest,day,loader);
  assert.equal(d.questions.length,3);variants.add(d.questions[0].id);
  const answer=Object.fromEntries(d.questions.map(q=>[q.id,q.answer]));
  assert.equal(gradeDispatch(d,answer).score,300);
  for(const q of d.questions)assert.equal(new Set(q.options.map(o=>o.id)).size,q.options.length);
  const publicData=JSON.stringify(publicDispatch(d));
  assert.ok(!publicData.includes('"answer":'));assert.ok(!publicData.includes('"explanation":'));
  assert.throws(()=>gradeDispatch(d,{}));
 }
 assert.ok(variants.size>=3);
});
test('server-authoritative scores, invitation membership and privacy',async()=>{
 const guest=await payload('status',null,undefined);assert.equal(guest.signedIn,false);
 await payload('profile',null,{alias:'Guest'},401);
 await payload('profile','a',{alias:'Alice'},403,'https://untrusted.test');
 await payload('profile','a',{alias:'Alice'});
 await payload('profile','b',{alias:'Bob'});
 await payload('profile','c',{alias:'Charlie'});
 const a=await payload('squad/create','a',{name:'Orbit Crew'},201),key=a.squad.code;
 assert.equal(a.leaderboard.length,1);
 const b=await payload('squad/join','b',{code:key});assert.equal(b.leaderboard.length,2);
 const c=await payload('squad/create','c',{name:'Separate Crew'},201);assert.equal(c.leaderboard.length,1);
 const d=await payload('daily','a',undefined);assert.ok(d.dispatch.questions.every(q=>!('answer' in q)));
 const internal=JSON.parse(db.sql.prepare('SELECT payload FROM orbit_days WHERE day=?').get(d.dispatch.day).payload);
 const correct=Object.fromEntries(internal.questions.map(q=>[q.id,q.answer]));
 await payload('daily/submit','a',{day:d.dispatch.day,answers:{},score:300},400);
 const filed=await payload('daily/submit','a',{day:d.dispatch.day,answers:correct,score:99999});
 assert.deepEqual(filed.attempt,{day:d.dispatch.day,sealed:true});
 const repeated=await payload('daily/submit','a',{day:d.dispatch.day,answers:{}});
 assert.deepEqual(repeated.attempt,filed.attempt);assert.equal(repeated.alreadyFiled,true);
 const board=(await payload('status','b',undefined)).leaderboard;
 assert.equal(board.find(x=>x.alias==='Alice').totalScore,0);assert.equal(board.find(x=>x.alias==='Alice').dailyScore,0);assert.equal(board.find(x=>x.alias==='Bob').isMe,true);
 assert.ok(!JSON.stringify(board).includes('user_id'));
 assert.equal((await payload('status','c',undefined)).leaderboard.length,1);
 assert.equal((await payload('status','c',undefined)).leaderboard[0].totalScore,0);
 await payload('squad/join','c',{code:key},409);
 await payload('squad/leave','b',{});
 assert.equal((await payload('status','a',undefined)).leaderboard.length,1);
 await payload('squad/join','b',{code:'000000000000'},404);
});
