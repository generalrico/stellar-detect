// Safe integration test against your own independent local deployment.
// It creates a disposable local account and never submits testnet funds.
import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';import {tmpdir} from 'node:os';
const port=42100+Math.floor(Math.random()*1000),origin='http://127.0.0.1:'+port;
const directory=await mkdtemp(join(tmpdir(),'stellar-hosted-test-'));
const code='TEST-'+randomBytes(20).toString('hex').toUpperCase();
const p=spawn(process.execPath,['hosted-server.mjs'],{env:{...process.env,PORT:String(port),PUBLIC_ORIGIN:origin,ORBIT_DB_PATH:join(directory,'orbit.sqlite'),ORBIT_ADMIN_ACTIVATION_HASH:createHash('sha256').update(code).digest('hex'),ORBIT_AUTO_PREPARE:'0'},stdio:['ignore','pipe','pipe']});
let logs='';p.stdout.on('data',x=>logs+=x);p.stderr.on('data',x=>logs+=x);
async function call(path,{cookie,body,form=false,method,headers={}}={}){return fetch(origin+path,{method:method||(body!==undefined?'POST':'GET'),redirect:'manual',headers:{...headers,...(cookie?{cookie}:{}),...(body!==undefined?{Origin:origin,'Content-Type':form?'application/x-www-form-urlencoded':'application/json'}:{})},...(body!==undefined?{body:form?new URLSearchParams(body):JSON.stringify(body)}:{})});}
async function data(path,args){const r=await call(path,args);assert.equal(r.status,200,await r.clone().text());return r.json();}
async function register(username){const r=await call('/auth',{form:true,body:{mode:'register',username,password:'demo-only-passphrase',return_to:'/\u0023case-lab'}});assert.equal(r.status,303,await r.clone().text());return r.headers.get('set-cookie').split(';')[0];}
try{
 for(let i=0;i<60;i++){try{if((await call('/healthz')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));}
 assert.equal((await data('/healthz')).standalone,true);
 const page=await call('/');assert.match(await page.text(),/Sign in \/ create account/);
 const js=await call('/social-v66.mjs');assert.ok(!(await js.text()).includes('signin-with-chatgpt'));
 const guest=await data('/api/orbit/status',{headers:{'oai-authenticated-user-id':'forged','oai-authenticated-user-email':'judge@localhost.test'}});assert.equal(guest.signedIn,false);
 assert.equal((await call('/api/orbit/director/status')).status,403);
 const a=await register('Smoke_A'),b=await register('Smoke_B');
 assert.equal((await data('/api/orbit/status',{cookie:a})).signedIn,true);
 assert.equal((await data('/api/orbit/onboarding',{cookie:a})).suggestedAlias,'Smoke_A');
 assert.equal((await data('/api/orbit/onboarding',{cookie:b})).suggestedAlias,'Smoke_B');
 assert.equal((await data('/api/orbit/director/access',{cookie:a})).admin,false);
 await data('/api/orbit/onboarding',{cookie:a,body:{alias:'Smoke A',skip:true,openBoard:false}});
 assert.equal((await data('/api/orbit/onboarding',{cookie:a})).onboarded,true);
 assert.equal((await data('/api/orbit/onboarding',{cookie:b})).onboarded,false);
 const forbidden=await fetch(origin+'/api/orbit/profile',{method:'POST',headers:{Origin:'https://elsewhere.test','Content-Type':'application/json',Cookie:a},body:JSON.stringify({alias:'Forbidden'})});assert.equal(forbidden.status,403);
 const activate=await call('/api/orbit/director/activate',{cookie:a,body:{code}});assert.equal(activate.status,200,await activate.clone().text());
 assert.equal((await data('/api/orbit/director/access',{cookie:a})).admin,true);
 assert.equal((await data('/api/orbit/director/access',{cookie:b})).admin,false);
 assert.equal((await call('/api/orbit/sandbox/access',{cookie:b})).status,403);
 assert.equal((await data('/api/orbit/sandbox/access',{cookie:a})).sandbox,true);
 assert.equal((await call('/api/orbit/foundry/prepare',{body:{}})).status,403);
 assert.ok((await data('/api/orbit/campaign',{cookie:a})).signedIn);
 const out=await call('/auth/logout',{cookie:a,form:true,body:{}});assert.equal(out.status,303);
 assert.equal((await data('/api/orbit/status',{cookie:a})).signedIn,false);
 console.log('Hosted smoke passed: independent auth, account separation, secure admin activation, CSRF, guest preview, campaign and logout.');
}catch(e){console.error(logs);throw e;}finally{p.kill();await new Promise(r=>p.once('exit',r));await rm(directory,{recursive:true,force:true});}
