import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {generateDispatch,publicDispatch,gradeDispatch} from '../lib/dispatch.mjs';
import {snapshotLoader} from '../lib/evidence.mjs';
const manifest=JSON.parse(await readFile(new URL('../lib/manifest.json',import.meta.url))),snapshot=JSON.parse(await readFile(new URL('../lib/verified-evidence.json',import.meta.url)));
test('production UI locks before response, never locally grades current Field Test, recovers lock and reveals archive only',async()=>{
 const day='2026-12-16',d=await generateDispatch(manifest,day,snapshotLoader(manifest,snapshot)),dispatch=publicDispatch(d),correct=Object.fromEntries(d.questions.map(q=>[q.id,q.answer]));
 const handlers=new Map(),el=new Map(),local=new Map(),old={};
 const element=id=>{if(!el.has(id))el.set(id,{hidden:true,innerHTML:'',textContent:'',querySelectorAll:()=>[],scrollIntoView(){}});return el.get(id);};
 const add=(k,v)=>{old[k]=Object.getOwnPropertyDescriptor(globalThis,k);Object.defineProperty(globalThis,k,{value:v,writable:true,configurable:true});};
 let lock=null,release,reject=true,posted=0;
 const status={dispatch,profile:{alias:'Tester'},signedIn:true,draftScope:'field-test',serverTime:day+'T12:00:00Z',requestedDay:day,currentDay:day,sealed:true,closed:false};
 add('document',{getElementById:element,querySelectorAll:()=>[],addEventListener:(n,cb)=>handlers.set(n,cb),dispatchEvent(){},hidden:false});
 add('window',{addEventListener(){},scrollTo(){}});
 add('location',{hash:'#daily',origin:'https://example.test',search:''});add('history',{replaceState(){},pushState(){}});
 add('localStorage',{getItem:k=>local.get(k),setItem:(k,v)=>local.set(k,v),removeItem:k=>local.delete(k)});
 add('matchMedia',()=>({matches:true}));add('requestAnimationFrame',cb=>cb());add('setInterval',()=>0);
 add('fetch',async(path,cfg)=>{
  if(path.endsWith('/daily'))return Response.json({...status,attempt:lock});
  if(path.includes('/daily?day='))return Response.json({...status,closed:true,sealed:false,attempt:gradeDispatch(d,correct),serverTime:'2026-12-17T00:00:00Z'});
  if(path.endsWith('/status'))return Response.json({signedIn:true,profile:status.profile,dispatchXp:0});
  if(path.endsWith('/daily/submit')){posted++;assert.deepEqual(JSON.parse(cfg.body.get('payload')).answers,correct);if(reject){await new Promise(r=>release=r);return new Response('<html>offline</html>',{status:503});}lock={day,sealed:true};return Response.json({attempt:lock});}
  throw Error('Unexpected path '+path);
 });
 const settle=()=>new Promise(r=>setImmediate(r)),click=async(dataset)=>{await handlers.get('click')({target:{closest:()=>({dataset,disabled:false})}});await settle();};
 try{
  await import('../public/social-v66.mjs?current-field-test');await settle();
  const ui=element('dispatchView');assert.match(ui.innerHTML,/Field Test · Daily Dispatch/);
  for(let i=0;i<3;i++){for(const id of correct[d.questions[i].id])await click({social:'choose',option:id});if(i<2)await click({social:'next'});}
  await click({social:'submit'});assert.match(ui.innerHTML,/Submission awaiting confirmation/);assert.doesNotMatch(ui.innerHTML,/Correct answer:|Perfect dispatch|Ranked score recorded|Detective report/);
  release();await settle();await settle();assert.match(ui.innerHTML,/Retry submission/);assert.doesNotMatch(ui.innerHTML,/Correct answer:/);
  reject=false;await click({social:'retry-submit'});await settle();assert.equal(posted,2);assert.match(ui.innerHTML,/Dispatch sealed/);assert.doesNotMatch(ui.innerHTML,/Correct answer:|300 pts|Perfect dispatch|Detective report/);
  await click({social:'previous-dispatch'});assert.match(ui.innerHTML,/Correct answer:/);assert.match(ui.innerHTML,/Perfect dispatch/);assert.match(ui.innerHTML,/Detective report/);assert.match(ui.innerHTML,/All investigations correct/);
 }finally{for(const [k,v] of Object.entries(old)){if(v)Object.defineProperty(globalThis,k,v);else delete globalThis[k];}}
});
