import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import {handleOrbit} from '../lib/orbit-api.mjs';
import {snapshotLoader} from '../lib/evidence.mjs';
import {solve} from '../lib/engine.mjs';
import {GAME_POLICY,RANKS} from '../public/game-policy.mjs';
const root=new URL('../',import.meta.url);
const manifest=JSON.parse(await readFile(new URL('lib/manifest.json',root)));
const snapshot=JSON.parse(await readFile(new URL('lib/verified-evidence.json',root)));
const loader=snapshotLoader(manifest,snapshot);
const now=new Date('2026-12-17T20:00:00Z');
function harness(){
 const sql=new DatabaseSync(':memory:');
 const db={prepare(query){let params=[];return {bind(...v){params=v;return this;},async first(){return sql.prepare(query).get(...params)??null;},async all(){return {results:sql.prepare(query).all(...params)};},async run(){return {meta:{changes:Number(sql.prepare(query).run(...params).changes)}};}};}};
 return {sql,db,async setup(){for(const file of ['0000_orbit_dispatch','0001_orbit_field_assists','0002_orbit_lab','0003_orbit_onboarding','0004_orbit_director'])sql.exec(await readFile(new URL('drizzle/'+file+'.sql',root),'utf8'));}};
}
function call(db,path,{id='player',mail='player@example.test',body,at=now}={}){
 const headers={...(id?{'oai-authenticated-user-id':id,'oai-authenticated-user-email':mail}:{}),...(body===undefined?{}:{'Content-Type':'application/json','Origin':'https://example.test','Sec-Fetch-Site':'same-origin'})};
 return handleOrbit(new Request('https://example.test/api/orbit/'+path,{method:body===undefined?'GET':'POST',headers,...(body===undefined?{}:{body:JSON.stringify(body)})}),db,manifest,{loader,verifiedAt:snapshot.verifiedAt,now:at,adminEmail:'operator@example.test'});
}
const body=async(i,day='2026-12-17')=>({day,caseId:manifest.cases[i].id,selected:solve(await loader(manifest.cases[i]),manifest.cases[i]),award:123456,correct:true});
test('account campaign: sequential grading, UTC ticket cap, idempotent replays, isolation and refill',async()=>{
 const h=harness();await h.setup();const {db,sql}=h;
 let state=await (await call(db,'campaign')).json();assert.equal(state.tickets,3);assert.equal(state.progress.xp,0);assert.equal(state.ranks.length,5);
 assert.equal((await call(db,'campaign/submit',{id:null,body:await body(0)})).status,401);
 assert.equal((await call(db,'campaign/submit',{body:await body(1)})).status,409);
 assert.equal((await call(db,'campaign/submit',{body:{...await body(0),selected:['fake']}})).status,400);
 const b=await body(0);
 const [a,c]=await Promise.all([call(db,'campaign/submit',{body:b}),call(db,'campaign/submit',{body:b})]);assert.equal(a.status,200);assert.equal(c.status,200);
 state=await (await call(db,'campaign')).json();assert.equal(state.tickets,2);assert.equal(state.progress.xp,manifest.cases[0].xp);assert.equal(Object.keys(state.progress.records).length,1);
 for(let i=1;i<3;i++)assert.equal((await call(db,'campaign/submit',{body:await body(i)})).status,200);
 assert.equal((await call(db,'campaign/submit',{body:await body(3)})).status,409);
 assert.equal((await call(db,'campaign/submit',{body:b})).status,200);
 assert.equal(sql.prepare('SELECT count(*) n FROM orbit_campaign_verdicts').get().n,3);
 const other=await (await call(db,'campaign',{id:'other'})).json();assert.equal(other.tickets,3);assert.equal(other.progress.xp,0);
 const at=new Date('2026-12-18T00:00:01Z');
 state=await (await call(db,'campaign',{at})).json();assert.equal(state.tickets,3);assert.equal(Object.keys(state.progress.records).length,3);
 assert.equal((await call(db,'campaign/submit',{at,body:await body(3)})).status,409);
 assert.equal((await call(db,'campaign/submit',{at,body:await body(3,'2026-12-18')})).status,200);
 assert.equal((await (await call(db,'campaign',{at})).json()).tickets,2);
 h.sql.close();
});
test('operator permission enforced, prepares exactly one next-day dispatch, no future access or leaked keys',async()=>{
 const h=harness();await h.setup();const {db,sql}=h;
 assert.equal((await (await call(db,'director/access')).json()).admin,false);
 assert.equal((await call(db,'director/status')).status,403);
 assert.equal((await call(db,'director/prepare',{body:{}})).status,403);
 const operator={id:'operator',mail:'operator@example.test'};
 assert.equal((await (await call(db,'director/access',operator)).json()).admin,true);
 let d=await (await call(db,'director/status',operator)).json();assert.equal(d.next.prepared,false);assert.equal(d.dispatch.questionCount,3);
 assert.equal(JSON.stringify(d).includes('"answer"'),false);
 d=await (await call(db,'director/prepare',{...operator,body:{}})).json();assert.equal(d.next.prepared,true);
 const stored=sql.prepare('SELECT payload FROM orbit_days WHERE day=?').get('2026-12-18').payload;
 await call(db,'director/prepare',{...operator,body:{}});
 assert.equal(sql.prepare('SELECT payload FROM orbit_days WHERE day=?').get('2026-12-18').payload,stored);
 assert.equal((await call(db,'daily?day=2026-12-18')).status,400);
 assert.deepEqual(d.ranks,RANKS);assert.deepEqual(d.policy,GAME_POLICY);
 const next=await (await call(db,'daily',{at:new Date('2026-12-18T00:00:01Z')})).json();
 assert.equal(next.dispatch.day,'2026-12-18');assert.equal(next.sealed,true);
 assert.ok(next.dispatch.questions.every(q=>!('answer' in q)));
 h.sql.close();
});
