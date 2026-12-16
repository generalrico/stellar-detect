import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createAuth} from '../lib/standalone-auth.mjs';
test('standalone authentication uses isolated accounts, hash-only sessions, unique names and secure cookies',async()=>{
 const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON');const auth=createAuth(db,{secure:true});
 const p='test-only-password-very-long';const a=await auth.authenticate({mode:'register',username:'Test_A',password:p});
 assert.equal(a.status,303);assert.ok(a.cookie.startsWith('__Host-orbit_session='));assert.match(a.cookie,/HttpOnly; SameSite=Lax; Secure/);
 const cookie=a.cookie.split(';')[0];assert.equal(auth.identity({cookie}).username,'Test_A');assert.equal(auth.identity({cookie:'__Host-orbit_session='+'0'.repeat(64)}),null);
 const row=db.prepare('SELECT * FROM standalone_accounts').get();assert.notEqual(row.digest,p);assert.equal(row.digest.length,128);assert.equal(row.salt.length,64);
 assert.notEqual(db.prepare('SELECT token_hash FROM standalone_sessions').get().token_hash,cookie.split('=')[1]);
 assert.equal((await auth.authenticate({mode:'register',username:'TEST_A',password:p})).status,409);
 assert.equal((await auth.authenticate({mode:'login',username:'Test_A',password:'incorrect-password'})).status,401);
 const b=await auth.authenticate({mode:'login',username:'test_a',password:p,headers:{cookie}});assert.equal(b.status,303);assert.equal(auth.identity({cookie}),null);
 const rotated=b.cookie.split(';')[0];assert.equal(auth.identity({cookie:rotated}).id,a.user.id);
 const c=await auth.authenticate({mode:'register',username:'Test_B',password:p});assert.notEqual(c.user.id,a.user.id);
 assert.match(auth.logout({cookie:rotated}),/Max-Age=0/);assert.equal(auth.identity({cookie:rotated}),null);
 assert.equal(auth.identity({cookie:c.cookie.split(';')[0]}).id,c.user.id);db.close();
});
