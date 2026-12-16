import {randomBytes,randomInt,randomUUID,createHash,createHmac,timingSafeEqual} from 'node:crypto';
const DAY=86400000,TTL=10*60000,SESSION=7*DAY;
const sha=v=>createHash('sha256').update(v).digest('hex');
const token=()=>randomBytes(32).toString('hex');
export const validUsername=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_]{2,23}$/.test(v);
export const normalizeEmail=v=>typeof v==='string'?v.trim().toLowerCase():'';
const validEmail=v=>v.length<=254&&/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v);
export function maskEmail(v){const [name,domain]=v.split('@');return name.slice(0,2)+'•••@'+domain;}
const stmt=(db,q,...args)=>db.prepare(q).bind(...args);
export const authSchema=[
 'CREATE TABLE IF NOT EXISTS verified_accounts(id TEXT PRIMARY KEY, username TEXT NOT NULL COLLATE NOCASE UNIQUE, email TEXT NOT NULL UNIQUE, verified_at INTEGER NOT NULL)',
 'CREATE TABLE IF NOT EXISTS verified_sessions(token_hash TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES verified_accounts(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL)',
 'CREATE INDEX IF NOT EXISTS verified_sessions_expiry ON verified_sessions(expires_at)',
 'CREATE TABLE IF NOT EXISTS email_challenges(token_hash TEXT PRIMARY KEY, email TEXT NOT NULL, username TEXT, account_id TEXT, mode TEXT NOT NULL, code_hash TEXT NOT NULL, expires_at INTEGER NOT NULL, sent_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, sends INTEGER NOT NULL DEFAULT 1, consumed INTEGER NOT NULL DEFAULT 0)',
 'CREATE TABLE IF NOT EXISTS email_rate_limits(key TEXT PRIMARY KEY, window_start INTEGER NOT NULL, count INTEGER NOT NULL)'
];
export function createEmailSender(env=process.env,fetcher=fetch){
 const provider=env.ORBIT_EMAIL_PROVIDER,from=env.ORBIT_EMAIL_FROM,key=provider==='brevo'?env.BREVO_API_KEY:provider==='resend'?env.RESEND_API_KEY:null;
 if(!validEmail(normalizeEmail(from))||!key)return null;
 return async(email,code)=>{
  const subject='Your StellarDetect verification code',message='Your StellarDetect verification code is '+code+'. It expires in 10 minutes. If you did not request it, ignore this email. Never share your code.';
  const htmlContent='<p>Verify your StellarDetect investigator account.</p><p style="font-size:28px;font-weight:bold;letter-spacing:6px">'+code+'</p><p>Expires in 10 minutes. Never share this code. If you did not request it, ignore this email.</p>';
  const brevo=provider==='brevo';let r;
  try{r=await fetcher(brevo?'https://api.brevo.com/v3/smtp/email':'https://api.resend.com/emails',{
   method:'POST',headers:{'Content-Type':'application/json',...(brevo?{'api-key':key}:{Authorization:'Bearer '+key})},
   body:JSON.stringify(brevo?{sender:{email:from,name:'StellarDetect'},to:[{email}],subject,textContent:message,htmlContent}:{from:'StellarDetect <'+from+'>',to:[email],subject,text:message,html:htmlContent}),signal:AbortSignal.timeout(10000)});}catch(e){console.warn('[email] provider='+provider+' outcome=transport_error');throw e;}
  if(!r.ok){console.warn('[email] provider='+provider+' outcome=rejected status='+r.status);throw Error('Email delivery provider rejected the request.');}
  console.info('[email] provider='+provider+' outcome=accepted status='+r.status);
 };
}
export async function createVerifiedAuth(db,{secure=true,secret,sendEmail,now=()=>Date.now()}={}){
 for(const query of authSchema)await stmt(db,query).run();
 const sessionName=secure?'__Host-orbit_verified':'orbit_verified',challengeName=secure?'__Host-orbit_challenge':'orbit_challenge';
 const configured=typeof secret==='string'&&secret.length>=32&&typeof sendEmail==='function';
 const cookie=(name,value,maxAge)=>name+'='+value+'; Path=/; Max-Age='+maxAge+'; HttpOnly; SameSite=Lax'+(secure?'; Secure':'');
 const read=(headers,name)=>{const value=String(headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='))?.slice(name.length+1);return /^[a-f0-9]{64}$/.test(value||'')?value:null;};
 const first=(q,...a)=>stmt(db,q,...a).first(),run=(q,...a)=>stmt(db,q,...a).run();
 const failure=(status,error)=>({status,error});
 const hmac=(hash,code)=>createHmac('sha256',secret).update(hash+':'+code).digest('hex');
 const changes=r=>Number(r.meta?.changes??0);
 async function rate(key,limit,period){const t=now(),windowStart=Math.floor(t/period)*period;
  return changes(await run('INSERT INTO email_rate_limits(key,window_start,count) VALUES (?,?,1) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN window_start=excluded.window_start THEN count+1 ELSE 1 END,window_start=excluded.window_start WHERE window_start<>excluded.window_start OR count<?',key,windowStart,limit))>0;
 }
 async function availability(username){if(!validUsername(username))return false;return !await first('SELECT id FROM verified_accounts WHERE username=? COLLATE NOCASE',username);}
 async function identity(headers){const value=read(headers,sessionName);return value?await first('SELECT a.id,a.username,a.email,a.verified_at FROM verified_accounts a JOIN verified_sessions s ON s.account_id=a.id WHERE s.token_hash=? AND s.expires_at>?',sha(value),now()):null;}
 async function begin({mode,email,username,headers={}}){
  if(!configured)return failure(503,'Email sign-in is not configured yet. You can still explore campaign preview.');
  email=normalizeEmail(email);username=typeof username==='string'?username.trim():'';
  if(!validEmail(email)||!['register','login'].includes(mode)||mode==='register'&&!validUsername(username))return failure(400,'Enter a valid email and, for registration, a username of 3–24 letters, numbers or underscores; start with a letter or number.');
  if(!await rate('email:'+sha(email),5,3600000)||!await rate('global-hour',80,3600000)||!await rate('global-day',250,DAY))return failure(429,'Too many code requests. Try again later.');
  if(mode==='register'&&!await availability(username))return failure(409,'That username is already taken. Choose another.');
  const existing=await first('SELECT id FROM verified_accounts WHERE email=?',email);
  const accountId=mode==='login'?existing?.id??null:existing?.id??null;
  const old=read(headers,challengeName);if(old)await run('UPDATE email_challenges SET consumed=1 WHERE token_hash=?',sha(old));
  const challenge=token(),hash=sha(challenge),code=String(randomInt(0,1000000)).padStart(6,'0'),t=now();
  await run('DELETE FROM email_challenges WHERE expires_at<?',t-DAY);
  await run('DELETE FROM email_rate_limits WHERE window_start<?',t-2*DAY);
  await run('INSERT INTO email_challenges(token_hash,email,username,account_id,mode,code_hash,expires_at,sent_at) VALUES(?,?,?,?,?,?,?,?)',hash,email,mode==='register'?username:null,accountId,mode,hmac(hash,code),t+TTL,t);
  // For an unregistered email, do not send a login code. The same response prevents account enumeration.
  // A duplicate-email signup also receives an indistinguishable challenge but cannot create or take over the account.
  const deliver=mode==='login'?!!existing:!existing;
  console.info('[email] mode='+mode+' dispatch='+(deliver?'attempt':'skipped'));
  if(deliver)try{await sendEmail(email,code);}catch{await run('UPDATE email_challenges SET consumed=1 WHERE token_hash=?',hash);return failure(503,'The email provider could not send a code. Please retry shortly.');}
  return {status:200,masked:maskEmail(email),cookie:cookie(challengeName,challenge,TTL/1000)};
 }
 async function pending(headers){const value=read(headers,challengeName);if(!value)return null;const row=await first('SELECT * FROM email_challenges WHERE token_hash=? AND consumed=0 AND expires_at>?',sha(value),now());return row?{masked:maskEmail(row.email),mode:row.mode,remaining:Math.max(0,Math.ceil((row.sent_at+60000-now())/1000))}:null;}
 async function resend(headers){
  if(!configured)return failure(503,'Email sign-in is unavailable.');
  const value=read(headers,challengeName);if(!value)return failure(400,'Start a new sign-in.');
  const hash=sha(value),row=await first('SELECT * FROM email_challenges WHERE token_hash=? AND consumed=0 AND expires_at>?',hash,now());
  if(!row)return failure(400,'This code expired. Start again.');
  if(row.sent_at+60000>now()||row.sends>=3||row.attempts>=5)return failure(429,'Wait 60 seconds before resending, or start a new sign-in after the limit.');
  if(!await rate('email:'+sha(row.email),5,3600000)||!await rate('global-hour',80,3600000)||!await rate('global-day',250,DAY))return failure(429,'Too many code requests.');
  const code=String(randomInt(0,1000000)).padStart(6,'0'),t=now();
  if(!changes(await run('UPDATE email_challenges SET code_hash=?,sent_at=?,sends=sends+1 WHERE token_hash=? AND consumed=0 AND sent_at=? AND attempts<5 AND expires_at>?',hmac(hash,code),t,hash,row.sent_at,t)))return failure(409,'A new code was already requested.');
  const deliver=row.mode==='login'?!!row.account_id:!row.account_id;
  console.info('[email] mode=resend dispatch='+(deliver?'attempt':'skipped'));
  if(deliver)try{await sendEmail(row.email,code);}catch{return failure(503,'A replacement code could not be sent. Start again if needed.');}
  return {status:200,masked:maskEmail(row.email)};
 }
 async function verify({code,headers={}}){
  if(!configured)return failure(503,'Email sign-in is unavailable.');
  const value=read(headers,challengeName),hash=value&&sha(value);
  if(!hash||!/^\d{6}$/.test(code||''))return failure(400,'Enter the six-digit code.');
  const t=now(),row=await first('SELECT * FROM email_challenges WHERE token_hash=? AND consumed=0 AND expires_at>? AND attempts<5',hash,t);
  if(!row)return failure(400,'Code expired or attempt limit reached. Request a new code.');
  // Count every attempt atomically, including a race from another tab.
  if(!changes(await run('UPDATE email_challenges SET attempts=attempts+1 WHERE token_hash=? AND code_hash=? AND attempts<5 AND consumed=0 AND expires_at>?',hash,row.code_hash,t)))return failure(409,'Code changed. Try again.');
  if(!timingSafeEqual(Buffer.from(row.code_hash,'hex'),Buffer.from(hmac(hash,code),'hex')))return failure(401,'Incorrect verification code.');
  if(!changes(await run('UPDATE email_challenges SET consumed=1 WHERE token_hash=? AND code_hash=? AND consumed=0 AND expires_at>?',hash,row.code_hash,t)))return failure(409,'Code already used.');
  let user;
  if(row.mode==='register'&&!row.account_id){
   user={id:randomUUID(),username:row.username,email:row.email,verified_at:t};
   try{await db.batch([stmt(db,'INSERT INTO verified_accounts VALUES(?,?,?,?)',user.id,user.username,user.email,t),stmt(db,'INSERT INTO orbit_profiles(user_id,alias,updated_at) VALUES(?,?,?)',user.id,user.username,new Date(t).toISOString())]);}
   catch(e){if(/unique|constraint/i.test(e.message))return failure(409,'This username or email was registered. Sign in or choose another name.');throw e;}
  }else if(row.mode==='login'&&row.account_id){user=await first('SELECT * FROM verified_accounts WHERE id=? AND email=?',row.account_id,row.email);}
  if(!user)return failure(400,'Unable to verify this request. Try signing in or creating an account.');
  return issueSession(user,headers);
 }
 // Only server-side verified identity flows call this; no public route accepts a user ID.
 async function issueSession(user,headers={}){
  const t=now(),previous=read(headers,sessionName),session=token();
  if(previous)await run('DELETE FROM verified_sessions WHERE token_hash=?',sha(previous));
  await run('DELETE FROM verified_sessions WHERE expires_at<=?',t);
  await run('INSERT INTO verified_sessions VALUES(?,?,?)',sha(session),user.id,t+SESSION);
  return {status:303,cookies:[cookie(sessionName,session,SESSION/1000),cookie(challengeName,'',0)],user:{id:user.id,username:user.username}};
 }
 async function logout(headers){const value=read(headers,sessionName);if(value)await run('DELETE FROM verified_sessions WHERE token_hash=?',sha(value));return cookie(sessionName,'',0);}
 return {configured,availability,identity,begin,pending,resend,verify,logout,issueSession};
}
