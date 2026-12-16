import {randomBytes,randomUUID,scrypt,timingSafeEqual,createHash} from 'node:crypto';
import {promisify} from 'node:util';
const derive=promisify(scrypt),sha=value=>createHash('sha256').update(value).digest('hex');
const options={N:32768,r:8,p:1,maxmem:64*1024*1024};
const ttl=7*86400_000;
const validName=/^[A-Za-z0-9_]{3,24}$/;
const validPassword=p=>typeof p==='string'&&p.length>=12&&p.length<=128&&Buffer.byteLength(p)<=512;
export function createAuth(sql,{secure=true}={}){
 sql.exec(`CREATE TABLE IF NOT EXISTS standalone_accounts(id TEXT PRIMARY KEY, username TEXT NOT NULL COLLATE NOCASE UNIQUE, salt TEXT NOT NULL, digest TEXT NOT NULL, created_at INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS standalone_sessions(token_hash TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES standalone_accounts(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS standalone_sessions_expiry ON standalone_sessions(expires_at);`);
 const cookieName=secure?'__Host-orbit_session':'orbit_session';
 const rate=new Map();let activeKdf=0;
 function consume(key,limit,period){const now=Date.now();if(rate.size>2000)for(const [k,v] of rate)if(v.until<=now)rate.delete(k);
  if(rate.size>5000&&!rate.has(key))return false;
  let p=rate.get(key);if(!p||now>=p.until){p={n:0,until:now+period};rate.set(key,p);}
  return ++p.n<=limit;
 }
 function cookieToken(headers){
  const cookies=String(headers.cookie||'').split(';').map(x=>x.trim());
  const entry=cookies.find(x=>x.startsWith(cookieName+'='));
  const value=entry?.slice(cookieName.length+1);
  return /^[a-f0-9]{64}$/.test(value||'')?value:null;
 }
 const cookie=(token,maxAge)=>cookieName+'='+token+'; Path=/; Max-Age='+maxAge+'; HttpOnly; SameSite=Lax'+(secure?'; Secure':'');
 const identity=headers=>{
  const token=cookieToken(headers);
  if(!token)return null;
  return sql.prepare('SELECT a.id,a.username FROM standalone_accounts a JOIN standalone_sessions s ON s.account_id=a.id WHERE s.token_hash=? AND s.expires_at>?').get(sha(token),Date.now())??null;
 };
 async function authenticate({mode,username,password,headers={}}){
  if(!validName.test(username||'')||!validPassword(password))return {status:400,error:'Use a username of 3–24 letters, numbers or underscores and a password of 12–128 characters.'};
  const key=username.toLowerCase();
  if(!consume('auth-global',60,60_000)||!consume('account:'+key,12,10*60_000)||(mode==='register'&&!consume('registration-global',20,60_000))||activeKdf>=3)return {status:429,error:'Too many attempts. Please wait and try again.'};
  const saved=sql.prepare('SELECT * FROM standalone_accounts WHERE username=? COLLATE NOCASE').get(username);
  let user=saved;
  if(mode==='register'&&saved)return {status:409,error:'That username is already in use. Choose another.'};
  if(mode!=='register'&&mode!=='login')return {status:400,error:'Invalid account action.'};
  const salt=saved?.salt||randomBytes(32).toString('hex');
  activeKdf++;let digest;
  try{digest=await derive(password,salt,64,options);}finally{activeKdf--;}
  if(mode==='login'){
   const expected=saved?Buffer.from(saved.digest,'hex'):Buffer.alloc(64);
   if(!timingSafeEqual(digest,expected)||!saved)return {status:401,error:'The username or password is incorrect.'};
  }else{
   user={id:randomUUID(),username};
   try{sql.prepare('INSERT INTO standalone_accounts(id,username,salt,digest,created_at) VALUES (?,?,?,?,?)').run(user.id,username,salt,digest.toString('hex'),Date.now());}
   catch(e){if(e.code==='ERR_SQLITE_ERROR'&&/unique/i.test(e.message))return {status:409,error:'That username is already in use.'};throw e;}
  }
  const previous=cookieToken(headers);if(previous)sql.prepare('DELETE FROM standalone_sessions WHERE token_hash=?').run(sha(previous));
  sql.prepare('DELETE FROM standalone_sessions WHERE expires_at<=?').run(Date.now());
  const token=randomBytes(32).toString('hex');sql.prepare('INSERT INTO standalone_sessions VALUES(?,?,?)').run(sha(token),user.id,Date.now()+ttl);
  return {status:303,cookie:cookie(token,ttl/1000),user:{id:user.id,username:user.username}};
 }
 function logout(headers){const token=cookieToken(headers);if(token)sql.prepare('DELETE FROM standalone_sessions WHERE token_hash=?').run(sha(token));return cookie('',0);}
 return {identity,authenticate,logout};
}
