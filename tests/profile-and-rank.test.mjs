import {test} from 'node:test';
import assert from 'node:assert/strict';
import {careerXP,rankFor,recordVerdict,initialProgress} from '../public/progress.mjs';
import {readFile} from 'node:fs/promises';
test('five promotions have progressively larger gaps beyond an eight-case campaign',async()=>{
 const m=JSON.parse(await readFile(new URL('../lib/manifest.json',import.meta.url)));
 let p=initialProgress();
 for(const c of m.cases)p=recordVerdict(p,c,{correct:true,selected:[]},'preview');
 assert.equal(p.xp,1620);assert.equal(rankFor(p.xp).next.min,2700);
 assert.equal(rankFor(careerXP(p.xp,12*300)).current.name,'Forensic Specialist');
 assert.equal(rankFor(careerXP(p.xp,13*300)).current.name,'Orbit Commander');
 assert.equal(rankFor(300).current.name,'Field Detective');assert.equal(rankFor(1100).current.name,'Ledger Analyst');
 assert.equal(rankFor(2700).current.name,'Forensic Specialist');assert.equal(rankFor(5500).next,null);
 assert.equal(careerXP(100,-20),100);
});
test('saved squad name renders as confirmation with explicit edit/cancel flow',async()=>{
 const elements=new Map(),callbacks=new Map(),old={};let profile={alias:'Existing Detective'},writes=0;
 const element=id=>{if(!elements.has(id))elements.set(id,{hidden:true,innerHTML:'',textContent:'',querySelectorAll:()=>[],focus(){}});return elements.get(id);};
 function install(k,v){old[k]=Object.getOwnPropertyDescriptor(globalThis,k);Object.defineProperty(globalThis,k,{value:v,writable:true,configurable:true});}
 install('document',{getElementById:element,querySelectorAll:()=>[],addEventListener:(name,cb)=>callbacks.set(name,cb),dispatchEvent(){},activeElement:null});
 install('window',{addEventListener(){},scrollTo(){}});
 install('location',{hash:'#squads',search:'',origin:'https://example.test'});
 install('history',{pushState(){},replaceState(){}});
 install('setInterval',()=>0);
 install('HTMLButtonElement',class {});
 install('FormData',class {constructor(f){this.f=f;}*[Symbol.iterator](){yield ['alias',this.f.alias];}});
 const data=()=>({signedIn:true,profile,squad:{name:'Orbit',code:'ABCDEF012345'},leaderboard:[{alias:profile.alias,isMe:true,totalScore:0,dailyScore:0,dispatches:0,correct:0}],dispatchXp:0,day:'2026-12-16'});
 install('fetch',async(path,cfg)=>{if(path.endsWith('/profile')){writes++;profile={alias:JSON.parse(cfg.body.get('payload')).alias};}return Response.json(data());});
 const settle=()=>new Promise(r=>setImmediate(r));
 const click=(action)=>callbacks.get('click')({target:{closest:()=>({dataset:{social:action},disabled:false})}});
 try{
  await import('../public/social-v61.mjs?profile-test');await settle();
  const ui=element('squadView');
  assert.match(ui.innerHTML,/Name saved/);assert.match(ui.innerHTML,/Existing Detective/);assert.match(ui.innerHTML,/Edit name/);assert.doesNotMatch(ui.innerHTML,/Save changes|name="alias"/);
  await click('edit-alias');assert.match(ui.innerHTML,/Save changes/);assert.match(ui.innerHTML,/Cancel/);
  await click('cancel-alias');assert.match(ui.innerHTML,/Name saved/);assert.equal(writes,0);
  await click('edit-alias');callbacks.get('submit')({target:{closest:()=>({dataset:{socialForm:'alias'},alias:'New Detective'})},preventDefault(){}});await settle();
  assert.equal(writes,1);assert.match(ui.innerHTML,/Name saved/);assert.match(ui.innerHTML,/New Detective/);assert.doesNotMatch(ui.innerHTML,/Save changes/);
 }finally{for(const [k,d] of Object.entries(old)){if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k];}}
});
