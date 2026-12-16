// Local-only HTTP integration smoke. Intercepts the mail provider in the test process,
// not in production. Codes stay in a temporary fixture directory and are never printed.
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
import {mkdtemp,rm,writeFile,readFile} from 'node:fs/promises';
import {join} from 'node:path';import {tmpdir} from 'node:os';
const port=42100+Math.floor(Math.random()*1000),origin='http://127.0.0.1:'+port;
const directory=await mkdtemp(join(tmpdir(),'stellardetect-hosted-test-')),mail=join(directory,'mail.json'),loader=join(directory,'mail-fixture.mjs');
await writeFile(loader,`import {writeFile} from 'node:fs/promises';const original=globalThis.fetch;globalThis.fetch=async(url,opts)=>{if(url==='https://api.brevo.com/v3/smtp/email'){const data=JSON.parse(opts.body);await writeFile(${JSON.stringify(mail)},JSON.stringify(data));return new Response('{}',{status:201});}return original(url,opts);};`);
const env={...process.env,PORT:String(port),PUBLIC_ORIGIN:origin,ORBIT_DB_PATH:join(directory,'orbit.sqlite'),ORBIT_ADMIN_EMAIL:'owner@example.test',ORBIT_OTP_SECRET:randomBytes(32).toString('hex'),ORBIT_EMAIL_PROVIDER:'brevo',ORBIT_EMAIL_FROM:'sender@example.test',BREVO_API_KEY:'fixture-key',TURSO_DATABASE_URL:'',TURSO_AUTH_TOKEN:'',ORBIT_AUTO_PREPARE:'0'};
let child,logs='';
async function start(){child=spawn(process.execPath,['--import',loader,'hosted-server.mjs'],{env,stdio:['ignore','pipe','pipe']});child.stdout.on('data',x=>logs+=x);child.stderr.on('data',x=>logs+=x);for(let i=0;i<100;i++){try{if((await call('/healthz')).ok)return;}catch{}await new Promise(r=>setTimeout(r,100));}throw Error('Server did not start');}
async function stop(){if(child&&child.exitCode===null){const exited=new Promise(r=>child.once('exit',r));child.kill();await exited;}}
async function call(path,{cookie,body,form=false,method,headers={}}={}){return fetch(origin+path,{method:method||(body!==undefined?'POST':'GET'),redirect:'manual',headers:{...headers,...(cookie?{cookie}:{}),...(body!==undefined?{Origin:origin,'Content-Type':form?'application/x-www-form-urlencoded':'application/json'}:{})},...(body!==undefined?{body:form?new URLSearchParams(body):JSON.stringify(body)}:{})});}
async function data(path,args){const r=await call(path,args);assert.equal(r.status,200,await r.clone().text());return r.json();}
async function register(username,email){const r=await call('/auth',{form:true,body:{mode:'register',username,email,return_to:'/#case-lab'}});assert.equal(r.status,303,await r.clone().text());const pending=r.headers.get('set-cookie').split(';')[0];const delivered=JSON.parse(await readFile(mail,'utf8'));assert.equal(delivered.to[0].email,email);const code=delivered.textContent.match(/\b\d{6}\b/)[0];const verified=await call('/auth',{form:true,cookie:pending,body:{mode:'verify',code,return_to:'/#case-lab'}});assert.equal(verified.status,303,await verified.clone().text());return verified.headers.getSetCookie()[0].split(';')[0];}
try{
 await start();assert.equal((await data('/healthz')).emailAuth,true);
 assert.match(await (await call('/')).text(),/Guest access/);
 assert.match(await (await call('/auth?mode=register')).text(),/Email address/);
 assert.equal((await data('/api/orbit/status',{headers:{'oai-authenticated-user-id':'forged','oai-authenticated-user-email':'owner@example.test'}})).signedIn,false);
 assert.equal((await call('/api/orbit/director/status')).status,403);
 const a=await register('Smoke_A','owner@example.test'),b=await register('Smoke_B','second@example.test');
 assert.equal((await data('/auth/username?username=SMOKE_A')).available,false);
 assert.equal((await data('/api/orbit/director/access',{cookie:a})).admin,true);
 assert.equal((await data('/api/orbit/director/access',{cookie:b})).admin,false);
 const html=await (await call('/',{cookie:a})).text();assert.match(html,/Smoke_A/);assert.doesNotMatch(html,/owner@example.test/);
 await data('/api/orbit/onboarding',{cookie:a,body:{alias:'Attempted duplicate',skip:true,openBoard:false}});
 assert.equal((await data('/api/orbit/onboarding',{cookie:a})).profile.alias,'Smoke_A');
 assert.equal((await data('/api/orbit/onboarding',{cookie:b})).onboarded,false);
 assert.equal((await call('/api/orbit/sandbox/access',{cookie:b})).status,403);
 assert.equal((await data('/api/orbit/sandbox/access',{cookie:a})).sandbox,true);
 await stop();await start();assert.equal((await data('/api/orbit/onboarding',{cookie:a})).onboarded,true);assert.equal((await data('/api/orbit/director/access',{cookie:a})).admin,true);
 const forbidden=await fetch(origin+'/api/orbit/profile',{method:'POST',headers:{Origin:'https://elsewhere.test','Content-Type':'application/json',Cookie:a},body:JSON.stringify({alias:'Forbidden'})});assert.equal(forbidden.status,403);
 assert.equal((await call('/auth/logout',{cookie:a,form:true,body:{}})).status,303);
 assert.equal((await data('/api/orbit/status',{cookie:a})).signedIn,false);
 console.log('Hosted smoke passed: test email transport, verification, usernames, masked mail, admin, guest, persistent local restart, and logout.');
}catch(e){console.error(logs);throw e;}finally{await stop();await rm(directory,{recursive:true,force:true});}
