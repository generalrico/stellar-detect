import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createVerifiedAuth,createEmailSender} from '../lib/email-code-auth.mjs';
import {sqliteAdapter,remoteSQLite} from '../lib/hosted-db.mjs';
import {directorAccess} from '../lib/operator.mjs';
function fixture(){const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON; CREATE TABLE orbit_profiles(user_id TEXT PRIMARY KEY,alias TEXT NOT NULL,updated_at TEXT NOT NULL)');return {sql,db:sqliteAdapter(sql)};}
const cookie=c=>c.split(';')[0];
test('verified passwordless login, expiry, uniqueness, secure cookie, resend, replay prevention and exact owner authorization',async()=>{
 const {sql,db}=fixture(),mail=[];let t=Date.now();
 const auth=await createVerifiedAuth(db,{secure:true,secret:'fixture-secret-not-for-production-000000000',sendEmail:async(email,code)=>mail.push({email,code}),now:()=>t});
 const reg=await auth.begin({mode:'register',email:'OWNER@example.com',username:'Owner_Rico'});
 assert.equal(reg.status,200);assert.equal(mail.length,1);assert.equal(mail[0].email,'owner@example.com');
 const headers={cookie:cookie(reg.cookie)};assert.match(reg.cookie,/HttpOnly; SameSite=Lax; Secure/);
 assert.equal(await auth.identity(headers),null);
 assert.equal(await auth.availability('owner_rico'),true);
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM verified_accounts').get().n,0);
 assert.notEqual(sql.prepare('SELECT code_hash FROM email_challenges').get().code_hash,mail[0].code);
 assert.equal((await auth.verify({code:mail[0].code==='000000'?'111111':'000000',headers})).status,401);
 assert.equal((await auth.resend(headers)).status,429);
 t+=60001;assert.equal((await auth.resend(headers)).status,200);assert.equal(mail.length,2);
 const verified=await auth.verify({code:mail[1].code,headers});assert.equal(verified.status,303);
 const session={cookie:cookie(verified.cookies[0])};assert.equal((await auth.identity(session)).email,'owner@example.com');
 assert.equal((await auth.verify({code:mail[1].code,headers})).status,400);
 assert.equal(await auth.availability('OWNER_RICO'),false);
 assert.equal((await auth.begin({mode:'register',username:'OWNER_RICO',email:'other@example.com'})).status,409);
 const p=sql.prepare('SELECT alias FROM orbit_profiles').get();assert.equal(p.alias,'Owner_Rico');
 const req=new Request('https://example.com',{headers:{'oai-authenticated-user-email':(await auth.identity(session)).email}});
 assert.equal((await directorAccess(req,db,verified.user.id,'owner@example.com')).admin,true);
 assert.equal((await directorAccess(req,db,null,'owner@example.com')).admin,false);
 assert.equal((await directorAccess(req,db,verified.user.id,'not-owner@example.com')).admin,false);
 const userId=verified.user.id;await auth.logout(session);assert.equal(await auth.identity(session),null);
 const login=await auth.begin({mode:'login',email:'owner@example.com'});const again=await auth.verify({code:mail.at(-1).code,headers:{cookie:cookie(login.cookie)}});assert.equal(again.user.id,userId);
 const expired=await auth.begin({mode:'register',email:'new@example.com',username:'OtherUser'});t+=600001;
 assert.equal((await auth.verify({code:mail.at(-1).code,headers:{cookie:cookie(expired.cookie)}})).status,400);
 sql.close();
});
test('unconfigured provider cannot create an account, and unknown email does not send a code',async()=>{
 const {sql,db}=fixture();const a=await createVerifiedAuth(db);assert.equal(a.configured,false);assert.equal((await a.begin({mode:'register',username:'Rico',email:'name@example.com'})).status,503);
 let sends=0;const b=await createVerifiedAuth(db,{secret:'test-only-secret-0000000000000000000',sendEmail:async()=>sends++});
 const r=await b.begin({mode:'login',email:'missing@example.com'});assert.equal(r.status,200);assert.equal(sends,0);assert.equal(await b.identity({cookie:cookie(r.cookie)}),null);sql.close();
});
test('email transport uses real API contract and reports delivery failures, never returns the code',async()=>{
 let request;const send=createEmailSender({ORBIT_EMAIL_PROVIDER:'brevo',ORBIT_EMAIL_FROM:'sender@example.com',BREVO_API_KEY:'fixture'},async(url,opts)=>{request={url,opts};return {ok:true};});
 await send('recipient@example.com','123456');assert.equal(request.url,'https://api.brevo.com/v3/smtp/email');assert.equal(JSON.parse(request.opts.body).to[0].email,'recipient@example.com');
 const fail=createEmailSender({ORBIT_EMAIL_PROVIDER:'resend',ORBIT_EMAIL_FROM:'sender@example.com',RESEND_API_KEY:'fixture'},async()=>({ok:false}));await assert.rejects(()=>fail('recipient@example.com','123456'),/rejected/);
});
test('external database adapter binds values and requests atomic rollback on failed batch',async()=>{
 let received;const db=remoteSQLite({url:'libsql://example.com',authToken:'test-token',fetcher:async(url,opts)=>{received=JSON.parse(opts.body);const req=received.requests[0];const result=req.type==='batch'?{step_results:[{},null,null,{}],step_errors:[null,{code:'SQLITE_CONSTRAINT_UNIQUE'},null,null]}:{cols:[{name:'n'}],rows:[[{type:'integer',value:'3'}]],affected_row_count:1};return {ok:true,json:async()=>({results:[{type:'ok',response:{result}}]})};}});
 assert.equal((await db.prepare('SELECT ? AS n').bind(3).first()).n,3);assert.deepEqual(received.requests[0].stmt.args,[{type:'integer',value:'3'}]);
 await assert.rejects(()=>db.batch([db.prepare('INSERT INTO t VALUES(?)').bind('Rico')]),/CONSTRAINT/);
 const steps=received.requests[0].batch.steps;assert.equal(steps[0].stmt.sql,'BEGIN IMMEDIATE');assert.equal(steps[2].stmt.sql,'COMMIT');assert.equal(steps[3].stmt.sql,'ROLLBACK');assert.deepEqual(steps[3].condition,{type:'not',cond:{type:'ok',step:2}});
});
