const stmt=(db,q,...a)=>db.prepare(q).bind(...a);
const first=(db,q,...a)=>stmt(db,q,...a).first();
const email=v=>typeof v==='string'?v.trim().toLowerCase():'';
export function emailMatches(request,id,adminEmail){
 return !!id&&!!email(adminEmail)&&email(request.headers.get('oai-authenticated-user-email'))===email(adminEmail);
}
export async function directorAccess(request,db,id,adminEmail,activationHash){
 if(!activationHash)return {admin:emailMatches(request,id,adminEmail),signedIn:!!id,activationAvailable:false};
 const existing=await first(db,'SELECT user_id FROM orbit_director_identity WHERE singleton=1');
 if(existing)return {admin:!!id&&existing.user_id===id,signedIn:!!id,activationAvailable:false};
 // A matching verified Sites email can activate automatically. Otherwise the
 // site owner uses the one-time high-entropy activation code, bound to the stable ID.
 if(emailMatches(request,id,adminEmail)){
  await stmt(db,'INSERT OR IGNORE INTO orbit_director_identity(singleton,user_id,activated_at) VALUES (1,?,?)',id,new Date().toISOString()).run();
  const bound=await first(db,'SELECT user_id FROM orbit_director_identity WHERE singleton=1');
  return {admin:bound?.user_id===id,signedIn:true,activationAvailable:false};
 }
 return {admin:false,signedIn:!!id,activationAvailable:!!id};
}
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
async function compareCode(input,hash){
 if(typeof input!=='string'||input.length>80||typeof hash!=='string'||!/^[a-f0-9]{64}$/.test(hash))return false;
 const digest=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(input.trim().toUpperCase()))));
 let diff=0;for(let i=0;i<64;i++)diff|=digest.charCodeAt(i)^hash.charCodeAt(i);return diff===0;
}
export async function activateDirector(db,id,day,code,activationHash){
 if(!id)return {status:401,error:'Sign in before activating Bureau Control.'};
 if(!activationHash)return {status:409,error:'Operator activation is not configured.'};
 const old=await first(db,'SELECT user_id FROM orbit_director_identity WHERE singleton=1');
 if(old)return old.user_id===id?{status:200,admin:true,signedIn:true}:{status:403,error:'Bureau Control is already assigned to its operator.'};
 // Rate limit across all accounts; a successful code can be used once only.
 const counted=await stmt(db,'INSERT INTO orbit_operator_activation_attempts(day,attempts) VALUES (?,1) ON CONFLICT(day) DO UPDATE SET attempts=attempts+1 WHERE attempts<10',day).run();
 if(!counted.meta?.changes)return {status:429,error:'Activation attempt limit reached. Try again after midnight UTC.'};
 if(!await compareCode(code,activationHash))return {status:403,error:'Activation code was not accepted.'};
 await stmt(db,'INSERT OR IGNORE INTO orbit_director_identity(singleton,user_id,activated_at) VALUES (1,?,?)',id,new Date().toISOString()).run();
 const saved=await first(db,'SELECT user_id FROM orbit_director_identity WHERE singleton=1');
 return saved?.user_id===id?{status:200,admin:true,signedIn:true,activationAvailable:false}:{status:403,error:'Bureau Control is already assigned to its operator.'};
}
