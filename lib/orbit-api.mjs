import {runSandbox,practiceLab} from './sandbox.mjs';
import {generateDispatch,publicDispatch,gradeDispatch,dayKey} from './dispatch.mjs';
import {handleLab} from './lab.mjs';
import {handlePartner} from './partner.mjs';
import {explainQuestion} from './field-assist.mjs';
import {handleCampaign,directorStatus} from './director.mjs';
import {directorAccess,activateDirector} from './operator.mjs';
import {prepareFreshDay,foundryStatus} from './foundry-jobs.mjs';
import {reviewDispatch} from '../public/dispatch-review.mjs';
import {nextDay,GAME_POLICY} from '../public/game-policy.mjs';
const response=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const failure=(message,status=400)=>response({error:message},status);
const aliasPattern=/^[\p{L}\p{N}][\p{L}\p{N} _-]{1,23}$/u;
const namePattern=/^[\p{L}\p{N}][\p{L}\p{N} _-]{1,31}$/u;
const normalize=v=>typeof v==='string'?v.trim().replace(/ +/g,' '):'';
const utc=()=>new Date().toISOString();
// Every production dispatch is sealed for its entire UTC day. Only isolated admin QA can review immediately.
const sealedDay=()=>true;
const yesterday=day=>new Date(Date.parse(day+'T00:00:00Z')-86400000).toISOString().slice(0,10);
const visibleAttempt=(a,day,current)=>a&&sealedDay(day)&&day===current?{day,sealed:true}:a;
async function userDispatch(d,id){
 const pub=publicDispatch(d);if(!id)return pub;
 const seed=await draftScope(id+':'+d.day);let x=parseInt(seed.slice(0,8),16);
 function shuffled(items){const list=[...items];for(let i=list.length-1;i>0;i--){x=(Math.imul(x,1664525)+1013904223)>>>0;const j=x%(i+1);[list[i],list[j]]=[list[j],list[i]];}return list;}
 for(const q of pub.questions){
  q.records=shuffled(q.records);
  const recordLabels=new Map(q.records.map((r,i)=>[r.hash,'Record '+String.fromCharCode(65+i)]));
  q.options=shuffled(q.options.map(o=>({...o,label:recordLabels.get(o.id)??o.label})));
 }
 return pub;
}
async function playerReview(d,id,a){
 const pub=await userDispatch(d,id),result=gradeDispatch(d,a);
 for(const r of result.results){const q=pub.questions.find(q=>q.id===r.id),original=d.questions.find(q=>q.id===r.id);const label=v=>q.options.find(o=>o.id===v)?.label??v;r.answer=original.answer.map(label);r.selectedLabels=r.selected.map(label);}
 return result;
}
async function draftScope(id){if(!id)return null;const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('stellar-detect-draft:'+id));return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');}
function code(){return Array.from(crypto.getRandomValues(new Uint8Array(6)),b=>b.toString(16).padStart(2,'0')).join('').toUpperCase();}
const stmt=(db,query,...args)=>db.prepare(query).bind(...args);
const first=(db,query,...args)=>stmt(db,query,...args).first();
const run=(db,query,...args)=>stmt(db,query,...args).run();
async function profile(db,id){if(!id)return null;return first(db,'SELECT alias FROM orbit_profiles WHERE user_id=?',id);}
async function membership(db,id){if(!id)return null;return first(db,'SELECT s.code,s.name FROM orbit_members m JOIN orbit_squads s ON s.code=m.squad_code WHERE m.user_id=?',id);}
async function attempt(db,id,day){if(!id)return null;const row=await first(db,'SELECT result_json FROM orbit_attempts WHERE user_id=? AND day=?',id,day);return row?JSON.parse(row.result_json):null;}
async function fieldAssist(db,id,day,dispatch){
 if(!id)return null;
 const row=await first(db,'SELECT question_id FROM orbit_field_assists WHERE user_id=? AND day=?',id,day);
 if(!row)return null;const q=dispatch.questions.find(q=>q.id===row.question_id);
 return q?{questionId:q.id,...explainQuestion(q)}:null;
}
async function getDispatch(db,manifest,day,loader,verifiedAt,{foundryEnabled=false,seeds={},generator,now=new Date(),sandbox=false}={}){
 let row=await first(db,'SELECT payload FROM orbit_days WHERE day=?',day);
 if(row)return JSON.parse(row.payload);
 if(foundryEnabled&&day>='2026-12-17'){
  const state=await prepareFreshDay(db,{day,target:day,seed:seeds[day],generator,at:now});
  if(state.ready){row=await first(db,'SELECT payload FROM orbit_days WHERE day=?',day);if(row)return JSON.parse(row.payload);}
  if(state.job&&state.job.phase!=='failed')throw Error('Fresh evidence is being prepared. Retry shortly.');
 }
 const dispatch=await generateDispatch(manifest,sandbox?(day==='2026-12-01'?'2026-12-02':'2026-12-01'):day,loader);
 if(sandbox)dispatch.day=day;
 const checkAnswers=Object.fromEntries(dispatch.questions.map(q=>[q.id,q.answer]));
 if(reviewDispatch(publicDispatch(dispatch),checkAnswers).score!==300)throw Error('Reserve evidence failed independent answer validation.');
 if(verifiedAt){dispatch.verifiedAt=verifiedAt;dispatch.source=sandbox?"Sandbox practice · verified original testnet records":foundryEnabled&&day>='2026-12-17'?"Verified reserve · original Stellar testnet transactions (fresh generation unavailable)":"Verified snapshot of original Stellar testnet transactions";}
 await run(db,'INSERT OR IGNORE INTO orbit_days(day,payload,verified_at) VALUES (?,?,?)',day,JSON.stringify(dispatch),dispatch.verifiedAt);
 row=await first(db,'SELECT payload FROM orbit_days WHERE day=?',day);
 if(!row)throw Error('Dispatch could not be saved.');
 return JSON.parse(row.payload);
}
async function dispatchXp(db,id,day){
 if(!id)return 0;
 const cutoff=sealedDay(day)?yesterday(day):day;
 const row=await first(db,'SELECT COALESCE(SUM(score),0) AS xp FROM orbit_attempts WHERE user_id=? AND day<=?',id,cutoff);
 return Number(row?.xp??0);
}
async function squadBoard(db,id,day){
 const boardDay=sealedDay(day)?yesterday(day):day;
 const squad=await membership(db,id);
 if(!squad)return {squad:null,leaderboard:[]};
 const {results}=await stmt(db,`SELECT p.alias,CASE WHEN p.user_id=? THEN 1 ELSE 0 END AS is_me,
   COALESCE(SUM(a.score),0) AS total_score,COALESCE(SUM(CASE WHEN a.day=? THEN a.score ELSE 0 END),0) AS daily_score,
   COUNT(a.day) AS dispatches,COALESCE(SUM(a.correct),0) AS correct
   FROM orbit_members m JOIN orbit_profiles p ON p.user_id=m.user_id
   LEFT JOIN orbit_attempts a ON a.user_id=p.user_id AND a.day<=? WHERE m.squad_code=?
   GROUP BY p.user_id,p.alias ORDER BY total_score DESC, p.alias COLLATE NOCASE ASC LIMIT 100`,id,boardDay,boardDay,squad.code).all();
 return {squad,boardDay,leaderboard:results.map(r=>({alias:r.alias,isMe:!!r.is_me,totalScore:Number(r.total_score),dailyScore:Number(r.daily_score),dispatches:Number(r.dispatches),correct:Number(r.correct)}))};
}
async function survey(db,id){if(!id)return null;return first(db,'SELECT experience,trading,confidence,open_board FROM orbit_onboarding WHERE user_id=?',id);}
function suggestedAlias(request){let name=request.headers.get('oai-authenticated-user-full-name')||'';try{if(request.headers.get('oai-authenticated-user-full-name-encoding')==='percent-encoded-utf-8')name=decodeURIComponent(name);}catch{}name=normalize(name.replace(/[^\p{L}\p{N} _-]/gu,'')).slice(0,24);return aliasPattern.test(name)?name:'';}
async function publicBoard(db,id,day){
 const boardDay=sealedDay(day)?yesterday(day):day;
 const {results}=await stmt(db,`SELECT p.alias,CASE WHEN p.user_id=? THEN 1 ELSE 0 END AS is_me,
 COALESCE(SUM(a.score),0) AS total_score,COALESCE(SUM(CASE WHEN a.day=? THEN a.score ELSE 0 END),0) AS daily_score,
 COUNT(a.day) AS dispatches,COALESCE(SUM(a.correct),0) AS correct
 FROM orbit_profiles p JOIN orbit_onboarding o ON p.user_id=o.user_id AND o.open_board=1
 LEFT JOIN orbit_attempts a ON a.user_id=p.user_id AND a.day<=?
 GROUP BY p.user_id,p.alias ORDER BY total_score DESC,p.alias COLLATE NOCASE ASC LIMIT 100`,id??'',boardDay,boardDay).all();
 return {boardDay,leaderboard:results.map(r=>({alias:r.alias,isMe:!!r.is_me,totalScore:Number(r.total_score),dailyScore:Number(r.daily_score),dispatches:Number(r.dispatches),correct:Number(r.correct)}))};
}
export async function handleOrbit(request,db,manifest,{loader,verifiedAt,now=new Date(),partnerKey,partnerModel,adminEmail,activationHash,foundryEnabled=false,seeds={},freshGenerator,sandbox=false,sandboxFree=false,verifiedUsername,campaignPracticeOnly=false}={}){
 if(!sandbox&&new URL(request.url).pathname.startsWith('/api/orbit/sandbox/'))return runSandbox(request,db,manifest,{loader,verifiedAt,now,adminEmail,activationHash,verifiedUsername},handleOrbit);
 const path=new URL(request.url).pathname.replace(/^\/api\/orbit\/?/,'').replace(/\/$/,'');
 const id=request.headers.get('oai-authenticated-user-id')||null,day=dayKey(now);
 if(!db)return failure('Shared storage is not connected. Campaign remains available.',503);
 try{
  const access=path.startsWith('director/')?await directorAccess(request,db,id,adminEmail,activationHash):{admin:false,signedIn:!!id};
  const admin=access.admin,scoreDay=sandbox?nextDay(day):day;
  const reveal=(a,d)=>sandbox?a:visibleAttempt(a,d,day);
  const isReserve=d=>!sandbox&&campaignPracticeOnly&&d?.day>='2026-12-17'&&!d.fresh;
  const dispatchFor=key=>getDispatch(db,manifest,key,loader,verifiedAt,{foundryEnabled,seeds,generator:freshGenerator,now,sandbox});
  const prepare=()=>prepareFreshDay(db,{day,seed:seeds[nextDay(day)],generator:freshGenerator,at:now});
  async function controlStatus(){const status=await directorStatus(db,manifest,day,dispatchFor);if(foundryEnabled){status.foundry={today:await foundryStatus(db,day),next:await foundryStatus(db,nextDay(day))};}return status;}
  if(request.method==='GET'&&path==='director/access')return response(access);
  if(request.method==='GET'&&path==='foundry/status'&&foundryEnabled)return response({today:await foundryStatus(db,day),next:await foundryStatus(db,nextDay(day))});
  if(request.method==='GET'&&path==='director/status'){if(!admin)return failure('Bureau Control is restricted to the operator.',403);return response(await controlStatus());}
  if(request.method==='GET'&&path==='practice-format'){
   const saved=await first(db,'SELECT payload FROM orbit_days WHERE day=?',day),d=saved?JSON.parse(saved.payload):null;
   return response({day,formats:d?.questions?.map(({id,title,kind,rule})=>({id,title,kind,rule:rule??null}))??null});
  }
  if(request.method==='GET'&&path==='campaign')return await handleCampaign(path,db,id,manifest,day,loader,undefined,sandboxFree);
  if(request.method==='GET'&&path==='partner/status'){const used=id?await first(db,'SELECT COUNT(*) AS n FROM orbit_lab_runs WHERE user_id=? AND day=?',id,day):null;return response({ai:!!partnerKey&&!!id,serverTime:now.toISOString(),labRemaining:used?Math.max(0,GAME_POLICY.labRuns-Number(used.n)):null,labUnlimited:sandboxFree});}
  if(request.method==='GET'&&path==='public-board'){if(!id)return failure('Sign in to view the bureau leaderboard.',401);return response({...await publicBoard(db,id,scoreDay),optedIn:!!(await survey(db,id))?.open_board});}
  if(request.method==='GET'&&path==='onboarding'){if(!id)return response({signedIn:false});const p=await profile(db,id),o=await survey(db,id);return response({signedIn:true,profile:p,onboarded:!!o,suggestedAlias:p?.alias||suggestedAlias(request),openBoard:!!o?.open_board});}
  if(request.method==='GET'&&path==='status'){
   const p=await profile(db,id),board=id?await squadBoard(db,id,scoreDay):{squad:null,leaderboard:[]};
   return response({signedIn:!!id,profile:p,day,dispatchXp:await dispatchXp(db,id,scoreDay),...board});
  }
  if(request.method==='GET'&&path==='lab/status')return handleLab(path,'GET',db,id,day,{id:new URL(request.url).searchParams.get('id')});
  if(request.method==='GET'&&path==='daily'){
   const requested=new URL(request.url).searchParams.get('day')||day;
   if(!/^\d{4}-\d{2}-\d{2}$/.test(requested)||requested>day||requested<new Date(Date.parse(day+'T00:00:00Z')-7*86400000).toISOString().slice(0,10))return failure('Choose a dispatch from the past seven days.');
   const closed=requested<day;
   const saved=closed?await first(db,'SELECT payload FROM orbit_days WHERE day=?',requested):null;
   const d=closed?(saved?JSON.parse(saved.payload):null):await dispatchFor(day);
   const savedAttempt=await attempt(db,id,requested);
   // Do not provide even a correctness bit before the shared deadline. Archive
   // grading is rebuilt against the player's deterministic evidence labels.
   const shown=savedAttempt&&d&&(closed||sandbox)?await playerReview(d,id,Object.fromEntries(savedAttempt.results.map(r=>[r.id,r.selected]))):reveal(savedAttempt,requested);
   const archiveReview=closed&&d?await playerReview(d,id,Object.fromEntries(d.questions.map(q=>[q.id,q.answer]))):null;
   return response({signedIn:!!id,profile:await profile(db,id),dispatchXp:await dispatchXp(db,id,scoreDay),serverTime:now.toISOString(),revealAt:nextDay(requested)+'T00:00:00.000Z',currentDay:day,closed,practiceOnly:isReserve(d),sealed:!sandbox&&!closed,requestedDay:requested,dispatch:d?await userDispatch(d,id):null,attempt:shown,archiveReview:archiveReview?.results.map(({id,answer,explanation})=>({id,answer,explanation}))??null,draftScope:await draftScope(id),hint:d&&!closed?await fieldAssist(db,id,day,d):null});
  }
  if(request.method!=='POST')return failure('Unknown request.',404);
  // This idempotent machine trigger has no user input or score-changing power.
  // It can be called by the Site's service-access automation without a player ID.
  if(!id&&!(foundryEnabled&&path==='foundry/prepare'))return failure('Sign in to record your score or connect with friends.',401);
  const origin=request.headers.get('origin'),site=request.headers.get('sec-fetch-site'),expectedOrigin=new URL(request.url).origin;
  if((origin&&origin!==expectedOrigin)||(site&&site!=='same-origin'&&site!=='none'))return failure('Cross-origin write rejected.',403);
  const type=request.headers.get('content-type')?.split(';')[0].trim();
  const form=type==='application/x-www-form-urlencoded';
  if(type!=='application/json'&&!form)return failure('Unsupported request format.',415);
  if(form&&origin!==expectedOrigin&&site!=='same-origin')return failure('Same-origin form required.',403);
  if(Number(request.headers.get('content-length')||0)>16000)return failure('Request too large.',413);
  const raw=await request.text();if(raw.length>16000)return failure('Request too large.',413);
  let body;try{if(form){const params=new URLSearchParams(raw);if(params.getAll('payload').length!==1||[...params.keys()].some(k=>k!=='payload'))return failure('Invalid form.');body=JSON.parse(params.get('payload'));}else body=JSON.parse(raw);}catch{return failure('Invalid request data.');}
  if(!body||typeof body!=='object'||Array.isArray(body))return failure('Invalid request.');
  if(path==='foundry/prepare'&&foundryEnabled){if(Object.keys(body).length)return failure('The machine selects the next UTC day.');return response(await prepare());}
  if(path==='director/activate'){const result=await activateDirector(db,id,day,body.code,activationHash);return response(result,result.status);}
  if(path==='campaign/submit'&&campaignPracticeOnly&&!sandbox)return failure('Campaign is fictional practice now. Ranked scoring is available only in Field Test.',410);
  if(path==='campaign/submit')return await handleCampaign(path,db,id,manifest,day,loader,body,sandboxFree);
  if(path==='director/prepare'){if(!admin)return failure('Bureau Control is restricted to the operator.',403);if(foundryEnabled)await prepare();else await dispatchFor(nextDay(day));return response(await controlStatus());}
  if(path==='partner')return handlePartner(db,id,day,body,{key:partnerKey,model:partnerModel});
  if(path==='onboarding'){
   const prior=await profile(db,id),alias=verifiedUsername||normalize(body.alias)||prior?.alias;
   if(!alias||!aliasPattern.test(alias))return failure('Choose a display name of 2–24 letters, numbers, spaces, underscores or hyphens.');
   const skip=body.skip===true;
   if(!skip&&(!['new','beginner','intermediate','advanced'].includes(body.experience)||!['never','other','stellar','both'].includes(body.trading)||!Number.isInteger(body.confidence)||body.confidence<1||body.confidence>5))return failure('Please answer the three questions or skip the survey.');
   const stamp=utc();
   await db.batch([stmt(db,'INSERT INTO orbit_profiles(user_id,alias,updated_at) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET alias=excluded.alias,updated_at=excluded.updated_at',id,alias,stamp),
   stmt(db,'INSERT INTO orbit_onboarding(user_id,experience,trading,confidence,open_board,updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET experience=excluded.experience,trading=excluded.trading,confidence=excluded.confidence,open_board=excluded.open_board,updated_at=excluded.updated_at',id,skip?null:body.experience,skip?null:body.trading,skip?null:body.confidence,body.openBoard===true?1:0,stamp)]);
   return response({profile:{alias},onboarded:true,openBoard:body.openBoard===true});
  }
  if(path==='public-board/preference'){
   if(!await profile(db,id))return failure('Choose a display name first.',409);
   if(typeof body.openBoard!=='boolean')return failure('Choose a leaderboard visibility preference.');
   await run(db,'INSERT INTO orbit_onboarding(user_id,open_board,updated_at) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET open_board=excluded.open_board,updated_at=excluded.updated_at',id,body.openBoard?1:0,utc());
   return response({...await publicBoard(db,id,scoreDay),optedIn:body.openBoard});
  }
  if(path.startsWith('lab/'))return handleLab(path,'POST',db,id,day,body,sandbox?practiceLab(manifest,loader,verifiedAt):undefined,sandboxFree);
  if(path==='profile'){
   const alias=verifiedUsername||normalize(body.alias);if(!aliasPattern.test(alias))return failure('Use 2–24 letters, numbers, spaces, underscores or hyphens.');
   await run(db,'INSERT INTO orbit_profiles(user_id,alias,updated_at) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET alias=excluded.alias,updated_at=excluded.updated_at',id,alias,utc());
   return response({profile:{alias},dispatchXp:await dispatchXp(db,id,scoreDay),...await squadBoard(db,id,scoreDay)});
  }
  if(!await profile(db,id))return failure('Choose a display name first.',409);
  if(path==='squad/create'){
   if(await membership(db,id))return failure('Leave your current squad before creating another.',409);
   const name=normalize(body.name);if(!namePattern.test(name))return failure('Use a squad name of 2–32 letters, numbers, spaces, underscores or hyphens.');
   const key=code(),stamp=utc();
   await db.batch([stmt(db,'INSERT INTO orbit_squads(code,name,created_at) VALUES (?,?,?)',key,name,stamp),stmt(db,'INSERT INTO orbit_members(user_id,squad_code,joined_at) VALUES (?,?,?)',id,key,stamp)]);
   return response(await squadBoard(db,id,scoreDay),201);
  }
  if(path==='squad/join'){
   const key=normalize(body.code).toUpperCase();
   if(!/^[A-F0-9]{12}$/.test(key))return failure('Enter the 12-character squad invitation code.');
   if(await membership(db,id))return failure('Leave your current squad before joining another.',409);
   if(!await first(db,'SELECT code FROM orbit_squads WHERE code=?',key))return failure('Squad not found. Check the invitation code.',404);
   const result=await run(db,'INSERT INTO orbit_members(user_id,squad_code,joined_at) SELECT ?,?,? WHERE (SELECT COUNT(*) FROM orbit_members WHERE squad_code=?)<100',id,key,utc(),key);
   if(result.meta?.changes===0)return failure('This squad is full.',409);
   return response(await squadBoard(db,id,scoreDay));
  }
  if(path==='squad/leave'){await run(db,'DELETE FROM orbit_members WHERE user_id=?',id);return response({squad:null,leaderboard:[]});}
  if(path==='daily/hint'){
   if(body.day!==day)return failure('A new UTC dispatch is available. Reload for today’s field assist.',409);
   if(await attempt(db,id,day))return failure('This dispatch has already been filed. Review your answers instead.',409);
   const d=await dispatchFor(day);if(isReserve(d))return failure('Historical reserve is unranked. Use Campaign practice; fresh Field Tests award ranked points.',409);
   const q=d.questions.find(q=>q.id===body.questionId);
   if(!q)return failure('Choose a valid investigation.');
   // Atomic single-use per account per UTC day. Repeat calls for the same
   // question are safe and allow recovery if a response was interrupted.
   await run(db,'INSERT OR IGNORE INTO orbit_field_assists(user_id,day,question_id,unlocked_at) SELECT ?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM orbit_attempts WHERE user_id=? AND day=?)',id,day,q.id,utc(),id,day);
   const hint=await fieldAssist(db,id,day,d);
   if(!hint)return failure('This dispatch has already been filed.',409);
   return response({hint});
  }
  if(path==='daily/submit'){
   if(body.day!==day)return failure('A new UTC dispatch is available. Reload before filing.',409);
   const prior=await attempt(db,id,day);if(prior)return response({attempt:sandbox?await playerReview(await dispatchFor(day),id,Object.fromEntries(prior.results.map(r=>[r.id,r.selected]))):reveal(prior,day),alreadyFiled:true});
   const d=await dispatchFor(day);
   if(isReserve(d))return failure('Historical reserve is unranked. No ranked score can be recorded for this dispatch.',409);
   let result;try{result=await playerReview(d,id,body.answers);}catch(e){return failure(e.message);}
   await run(db,'INSERT OR IGNORE INTO orbit_attempts(user_id,day,score,correct,result_json,submitted_at) VALUES (?,?,?,?,?,?)',id,day,result.score,result.correct,JSON.stringify(result),now.toISOString());
   const saved=await attempt(db,id,day);if(!saved)throw Error('Result was not recorded.');
   return response({attempt:reveal(saved,day)});
  }
  return failure('Unknown request.',404);
 }catch(e){console.error('Orbit operation failed',path,e?.message??String(e));return failure(path==='daily'||path==='daily/submit'?'The ledger or shared storage is unavailable. No unverified score was recorded. Try again.':'Shared storage is unavailable. Try again.',503);}
}
