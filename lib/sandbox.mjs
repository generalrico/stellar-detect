import {directorAccess} from './operator.mjs';
const tables=new Set(['profiles','squads','members','days','attempts','field_assists','lab_runs','onboarding','partner_usage','campaign_verdicts']);
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const paths=new Set(['campaign','campaign/submit','status','daily','daily/hint','daily/submit','onboarding','public-board','public-board/preference','profile','squad/create','squad/join','squad/leave','lab/status','lab/generate','lab/verdict','partner/status','partner']);
export function isolateDB(db){
 return {prepare(sql){return db.prepare(sql.replace(/\borbit_([a-z_]+)\b/g,(m,t)=>{if(!tables.has(t))throw Error('Forbidden sandbox table');return 'orbit_qa_'+t;}));},batch(statements){return db.batch(statements);}};
}
export async function runSandbox(request,db,manifest,opts,handleOrbit){
 const url=new URL(request.url),path=url.pathname.replace(/^\/api\/orbit\/sandbox\/?/,'').replace(/\/$/,'');
 const id=request.headers.get('oai-authenticated-user-id')||null;
 try{
  const access=await directorAccess(request,db,id,opts.adminEmail,opts.activationHash);
  if(!access.admin)return json({error:'Only the Bureau operator can enter the test session.'},403);
  if(path==='access'&&request.method==='GET')return json({admin:true,sandbox:true});
  const qa=isolateDB(db),free=url.searchParams.get('gates')!=='1';
  if(['reset','replay-dispatch'].includes(path)){
   const origin=request.headers.get('origin'),site=request.headers.get('sec-fetch-site');
   if(request.method!=='POST'||(origin&&origin!==url.origin)||(site&&site!=='same-origin'&&site!=='none')||(!origin&&site!=='same-origin'))return json({error:'Same-origin POST required.'},403);
   const day=(opts.now??new Date()).toISOString().slice(0,10);
   const names=path==='reset'?['attempts','field_assists','members','lab_runs','onboarding','partner_usage','campaign_verdicts','profiles']:['attempts','field_assists'];
   const commands=names.map(name=>qa.prepare('DELETE FROM orbit_'+name+' WHERE user_id=?'+(path==='reset'?'':' AND day=?')).bind(...(path==='reset'?[id]:[id,day])));
   if(path==='reset')commands.push(qa.prepare('DELETE FROM orbit_squads WHERE NOT EXISTS (SELECT 1 FROM orbit_members WHERE squad_code=orbit_squads.code)').bind());
   await qa.batch(commands);
   return json({reset:true});
  }
  if(!paths.has(path))return json({error:'This action is disabled in testing.'},404);
  url.pathname='/api/orbit/'+path;
  return handleOrbit(new Request(url,request),qa,manifest,{...opts,sandbox:true,sandboxFree:free,foundryEnabled:false,partnerKey:undefined,adminEmail:undefined,activationHash:undefined});
 }catch(e){console.error('Sandbox operation failed',path,e?.message);return json({error:'Test storage unavailable. Live records were not changed.'},503);}
}
export function practiceLab(manifest,loader,verifiedAt){
 return async (scenario,onPhase)=>{
  const type=scenario==='surprise'?['split','misdirect','replay'][Math.floor(Math.random()*3)]:scenario;
  const c=manifest.cases.find(c=>c.id===({split:'split-payment',misdirect:'wrong-turn',replay:'double-dip'}[type]));
  await onPhase('verifying');
  return {...c,story:c.story??c.brief??'Use the original testnet evidence to solve the fictional merchant invoice.',scenario:type,count:c.count??1,usedHashes:c.usedHashes??[],receipts:await loader(c),setupHash:null,verifiedAt,sandbox:true};
 };
}
