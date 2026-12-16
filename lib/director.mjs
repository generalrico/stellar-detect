import {GAME_POLICY,RANKS,nextDay} from '../public/game-policy.mjs';
import {initialProgress,availableTickets,recordVerdict} from '../public/progress.mjs';
import {verdict} from './engine.mjs';
const response=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const fail=(error,status=400)=>response({error},status);
const stmt=(db,q,...args)=>db.prepare(q).bind(...args);
const first=(db,q,...args)=>stmt(db,q,...args).first();
const run=(db,q,...args)=>stmt(db,q,...args).run();
const email=v=>typeof v==='string'?v.trim().toLowerCase():'';
export function isDirector(request,id,adminEmail){
 return !!id&&!!email(adminEmail)&&email(request.headers.get('oai-authenticated-user-email'))===email(adminEmail);
}
export async function campaignState(db,id,manifest,day,free=false){
 const progress=initialProgress();
 if(id){
  const {results}=await stmt(db,'SELECT case_id,case_index,record_json FROM orbit_campaign_verdicts WHERE user_id=? AND campaign_id=? ORDER BY '+(free?'filed_at,case_index':'case_index'),id,manifest.campaignId).all();
  for(const row of results){
   const c=manifest.cases[row.case_index];
   if(!c||c.id!==row.case_id)throw Error('Campaign revision mismatch.');
   const r=JSON.parse(row.record_json);
   progress.records[c.id]=r;progress.xp+=r.award;progress.streak=r.streak;progress.best=Math.max(progress.best,r.streak);
  }
 }
 return {signedIn:!!id,day,resetAt:nextDay(day)+'T00:00:00.000Z',progress,tickets:availableTickets(progress,day),unlimited:free,policy:GAME_POLICY,ranks:RANKS};
}
export async function handleCampaign(path,db,id,manifest,day,loader,body,free=false){
 if(path==='campaign')return response(await campaignState(db,id,manifest,day,free));
 if(!id)return fail('Sign in to use your account field pass.',401);
 if(body.day!==day)return fail('The UTC field pass has renewed. Refresh before filing.',409);
 const index=manifest.cases.findIndex(c=>c.id===body.caseId),c=manifest.cases[index];
 if(!c)return fail('Unknown campaign assignment.');
 const state=await campaignState(db,id,manifest,day,free);
 if(state.progress.records[c.id])return response({...state,alreadyFiled:true});
 if(!free&&index!==Object.keys(state.progress.records).length)return fail('Complete the preceding assignment first.',409);
 if(!free&&state.tickets===0)return fail('Your daily field tickets have been spent.',409);
 const selected=body.selected;
 if(!Array.isArray(selected)||(c.mode==='single'?selected.length>1:selected.length!==c.count)||new Set(selected).size!==selected.length||selected.some(h=>typeof h!=='string'||!c.hashes.includes(h)))return fail('Choose the required evidence records.');
 const receipts=await loader(c),v=verdict(receipts,c,selected);
 const updated=recordVerdict(state.progress,c,{...v,selected},free?'preview':'field',day);
 const record=updated.records[c.id];
 // One atomic insert checks both limits. Concurrent requests cannot inflate XP or overspend tickets.
 if(free)await run(db,'INSERT OR IGNORE INTO orbit_campaign_verdicts(user_id,campaign_id,case_id,case_index,day,record_json,filed_at) VALUES (?,?,?,?,?,?,?)',id,manifest.campaignId,c.id,index,day,JSON.stringify(record),new Date().toISOString());
 else await run(db,`INSERT OR IGNORE INTO orbit_campaign_verdicts(user_id,campaign_id,case_id,case_index,day,record_json,filed_at)
 SELECT ?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM orbit_campaign_verdicts WHERE user_id=? AND campaign_id=?)=?
 AND (SELECT COUNT(*) FROM orbit_campaign_verdicts WHERE user_id=? AND campaign_id=? AND day=?)<?`,
 id,manifest.campaignId,c.id,index,day,JSON.stringify(record),new Date().toISOString(),id,manifest.campaignId,index,id,manifest.campaignId,day,GAME_POLICY.dailyTickets);
 const saved=await campaignState(db,id,manifest,day,free);
 return saved.progress.records[c.id]?response(saved):fail('Your field record changed. Refresh and try again.',409);
}
export async function directorStatus(db,manifest,day,getDispatch){
 const tomorrow=nextDay(day),d=await getDispatch(day);
 const prepared=await first(db,'SELECT day,verified_at FROM orbit_days WHERE day=?',tomorrow);
 const totals=await first(db,`SELECT
 (SELECT COUNT(*) FROM orbit_profiles) AS players,
 (SELECT COUNT(*) FROM orbit_attempts WHERE day=?) AS dispatches,
 (SELECT COUNT(*) FROM orbit_field_assists WHERE day=?) AS hints,
 (SELECT COUNT(*) FROM orbit_campaign_verdicts WHERE day=? AND campaign_id=?) AS verdicts,
 (SELECT COUNT(DISTINCT user_id) FROM orbit_campaign_verdicts WHERE day=? AND campaign_id=?) AS active`,day,day,day,manifest.campaignId,day,manifest.campaignId);
 return {day,resetAt:tomorrow+'T00:00:00.000Z',policy:GAME_POLICY,ranks:RANKS,source:d.source,dispatch:{day,questionCount:d.questions.length,verifiedAt:d.verifiedAt,formats:d.questions.map(q=>q.title)},next:{day:tomorrow,prepared:!!prepared,verifiedAt:prepared?.verified_at??null},counts:totals,campaign:{count:manifest.cases.length,baseXP:manifest.cases.reduce((a,c)=>a+c.xp,0)}};
}
