import http from 'node:http';
import {readFile,mkdir,readdir,stat} from 'node:fs/promises';
import {resolve,dirname,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {handleOrbit} from './lib/orbit-api.mjs';
import {snapshotLoader} from './lib/evidence.mjs';
import {createAuth} from './lib/standalone-auth.mjs';
import {prepareFreshDay} from './lib/foundry-jobs.mjs';
const root=dirname(fileURLToPath(import.meta.url)),publicDir=resolve(root,'public');
const port=Number(process.env.PORT||4173);
const configured=process.env.PUBLIC_ORIGIN||process.env.RENDER_EXTERNAL_URL||'http://127.0.0.1:'+port;
const originURL=new URL(configured),origin=originURL.origin;
const loopback=['127.0.0.1','localhost'].includes(originURL.hostname);
if(originURL.pathname!=='/'||originURL.search||originURL.hash||originURL.username||originURL.password||(!loopback&&originURL.protocol!=='https:'))throw Error('Set PUBLIC_ORIGIN to the public HTTPS origin.');
const secure=originURL.protocol==='https:',persistent=process.env.ORBIT_PERSISTENT_STORAGE==='1';
const dbPath=resolve(root,process.env.ORBIT_DB_PATH||'.hosted-data/orbit.sqlite');
if(dbPath===publicDir||dbPath.startsWith(publicDir+sep))throw Error('Database must not be inside public/.');
const activationHash=process.env.ORBIT_ADMIN_ACTIVATION_HASH||undefined;
if(activationHash&&!/^[a-f0-9]{64}$/.test(activationHash))throw Error('ORBIT_ADMIN_ACTIVATION_HASH must be a 64 character lowercase SHA-256 hash.');
await mkdir(dirname(dbPath),{recursive:true});
const sql=new DatabaseSync(dbPath);
sql.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS local_migrations(name TEXT PRIMARY KEY)');
for(const name of (await readdir(resolve(root,'drizzle'))).filter(p=>p.endsWith('.sql')).sort()){
 if(sql.prepare('SELECT name FROM local_migrations WHERE name=?').get(name))continue;
 sql.exec('BEGIN');try{sql.exec(await readFile(resolve(root,'drizzle',name),'utf8'));sql.prepare('INSERT INTO local_migrations VALUES(?)').run(name);sql.exec('COMMIT');}catch(e){sql.exec('ROLLBACK');throw e;}
}
const db={prepare(query){let params=[];return {bind(...v){params=v;return this;},first(){return sql.prepare(query).get(...params)??null;},all(){return {results:sql.prepare(query).all(...params)};},run(){return {meta:{changes:Number(sql.prepare(query).run(...params).changes)}};}};},batch(statements){sql.exec('BEGIN');try{const r=statements.map(s=>s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const auth=createAuth(sql,{secure}),readJson=async p=>JSON.parse(await readFile(resolve(root,p),'utf8'));
const manifest=await readJson('lib/manifest.json'),snapshot=await readJson('lib/verified-evidence.json'),loader=snapshotLoader(manifest,snapshot);
const options={loader,verifiedAt:snapshot.verifiedAt,foundryEnabled:true,seeds:{},activationHash,partnerKey:process.env.OPENAI_API_KEY||undefined,partnerModel:process.env.OPENAI_PARTNER_MODEL||undefined};
const mime={'.html':'text/html; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.woff':'font/woff','.woff2':'font/woff2','.svg':'image/svg+xml'};
const escape=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeReturn=x=>{try{const v=new URL(x||'/',origin);return v.origin===origin&&v.pathname==='/'?'/'+v.search+v.hash:'/';}catch{return '/';}};
const answer=(res,status,body,type='text/plain; charset=utf-8',extra={})=>{res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','X-Frame-Options':'DENY',...extra});res.end(body);};
const json=(res,status,data)=>answer(res,status,JSON.stringify(data),'application/json; charset=utf-8');
const redirect=(res,dest,cookie)=>answer(res,303,'','text/plain; charset=utf-8',{Location:dest,...(cookie?{'Set-Cookie':cookie}:{})});
function authPage({mode='login',returnTo='/',error='',username=''}={}){
 const register=mode==='register',heading=register?'Create investigator account':'Welcome back';
 return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${heading} · Stellar Detect</title><link rel="stylesheet" href="/styles-v66.css"><link rel="stylesheet" href="/standalone-auth.css"></head><body class="auth-body"><main class="auth-card"><a class="brand" href="/"><span class="brand-mark" aria-hidden="true"><i></i></span><span><span class="brand-name">Stellar<span>Detect</span></span><span class="brand-sub">Orbit Bureau</span></span></a><h1>${heading}</h1><p>${register?'Create an account to save verdicts, join rankings and generate verified testnet cases.':'Sign in to your investigator record.'}</p>${error?'<p class="auth-error" role="alert">'+escape(error)+'</p>':''}<form method="post" action="/auth"><input type="hidden" name="mode" value="${mode}"><input type="hidden" name="return_to" value="${escape(returnTo)}"><label>Username<input name="username" required minlength="3" maxlength="24" pattern="[A-Za-z0-9_]{3,24}" autocomplete="username" value="${escape(username)}"></label><label>Password<input name="password" type="password" required minlength="12" maxlength="128" autocomplete="${register?'new-password':'current-password'}"></label>${register?'<p class="small-note">Use a unique password, not a wallet secret. No email or wallet required. There is no password recovery in this demo.</p>':''}<button class="primary" type="submit">${register?'Create account':'Sign in'}</button></form><a href="/auth?mode=${register?'login':'register'}&return_to=${encodeURIComponent(returnTo)}">${register?'Already registered? Sign in':'New investigator? Create account'}</a><a href="/">Continue in campaign preview</a>${persistent?'':'<p class="small-note">Judging demo: account progress may reset when the free host restarts.</p>'}</main></body></html>`;
}
async function bodyData(req){let n=0;const chunks=[];for await(const chunk of req){n+=chunk.length;if(n>16000)throw Object.assign(Error('Request too large'),{status:413});chunks.push(chunk);}return Buffer.concat(chunks);}
function sameOrigin(req){return req.headers.origin===origin&&(!req.headers['sec-fetch-site']||req.headers['sec-fetch-site']==='same-origin'||req.headers['sec-fetch-site']==='none');}
const hostedRewrites=new Set(['/app.mjs','/social-v66.mjs','/director-ui.mjs','/partner-guide.mjs']);
let queued=false;
async function prepareTomorrow(){if(queued||process.env.ORBIT_AUTO_PREPARE==='0')return;queued=true;try{const now=new Date();await prepareFreshDay(db,{day:now.toISOString().slice(0,10),at:now});}catch(e){console.error('Daily preparation unavailable:',e.message);}finally{queued=false;}}
const server=http.createServer(async(req,res)=>{
 try{
  if(req.url==='/healthz'&&req.method==='GET'){sql.prepare('SELECT 1').get();return json(res,200,{status:'ok',network:'testnet',standalone:true,commit:process.env.RENDER_GIT_COMMIT||'local'});}
  if(req.headers.host!==originURL.host)return answer(res,403,'Unexpected host');
  const url=new URL(req.url,origin);if(url.origin!==origin)return answer(res,403,'Unexpected origin');
  const path=url.pathname,identity=auth.identity(req.headers);
  if(req.method==='POST'&&!sameOrigin(req))return json(res,403,{error:'Same-origin request required.'});
  if(path==='/signin-with-chatgpt')return redirect(res,'/auth?return_to='+encodeURIComponent(safeReturn(url.searchParams.get('return_to'))));
  if(path==='/auth'&&req.method==='GET'){
   const returnTo=safeReturn(url.searchParams.get('return_to'));if(identity)return redirect(res,returnTo);
   return answer(res,200,authPage({mode:url.searchParams.get('mode')==='register'?'register':'login',returnTo}),'text/html; charset=utf-8');
  }
  if(path==='/auth'&&req.method==='POST'){
   if(!String(req.headers['content-type']).startsWith('application/x-www-form-urlencoded'))return answer(res,415,'Invalid form');
   const params=new URLSearchParams((await bodyData(req)).toString()),mode=params.get('mode'),username=params.get('username'),returnTo=safeReturn(params.get('return_to'));
   const result=await auth.authenticate({mode,username,password:params.get('password'),headers:req.headers});
   if(result.status===303)return redirect(res,returnTo,result.cookie);
   return answer(res,result.status,authPage({mode:mode==='register'?'register':'login',returnTo,error:result.error,username}),'text/html; charset=utf-8');
  }
  if(path==='/auth/logout'&&req.method==='POST')return redirect(res,'/',auth.logout(req.headers));
  if(path.startsWith('/api/orbit/')){
   if(!['GET','POST'].includes(req.method))return json(res,405,{error:'Method not allowed.'});
   // Only the server generates identity headers. Browser-supplied header forgery is ignored.
   const headers=new Headers();for(const [key,value] of Object.entries(req.headers))if(value&&!key.startsWith('oai-authenticated-'))headers.set(key,Array.isArray(value)?value.join(','):value);
   if(identity){headers.set('oai-authenticated-user-id',identity.id);headers.set('oai-authenticated-user-full-name',identity.username);}
   // The machine trigger is not exposed anonymously on the independent host.
   if(path==='/api/orbit/foundry/prepare')return json(res,403,{error:'Use operator Bureau Control or automatic dispatch preparation.'});
   const body=req.method==='POST'?await bodyData(req):undefined;
   const response=await handleOrbit(new Request(url,{method:req.method,headers,...(body?{body}:{})}),db,manifest,options);
   res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));return;
  }
  if(!['GET','HEAD'].includes(req.method))return answer(res,405,'Method not allowed.');
  if(path==='/'){
   const account=identity?'<div class="standalone-account"><span>Signed in: '+escape(identity.username)+'</span><form method="post" action="/auth/logout"><button class="rail-button">Sign out</button></form></div>':'<div class="standalone-account"><a class="rail-button" href="/auth">Sign in / create account</a></div>';
   const html=(await readFile(resolve(root,'ui/index.html'),'utf8')).replace('</head>','<link rel="stylesheet" href="/standalone-auth.css"></head>').replace('</nav>\n  <details class="casebook"', '</nav>'+account+'\n  <details class="casebook"').replace('</body>',(persistent?'':'<div class="standalone-notice">Judging demo · progress may reset if the host restarts.</div>')+'</body>');
   return answer(res,200,req.method==='HEAD'?'':html,'text/html; charset=utf-8');
  }
  const file=resolve(publicDir,'.'+decodeURIComponent(path));
  if(!file.startsWith(publicDir+sep)||!(await stat(file)).isFile())return answer(res,404,'Not found');
  let content=req.method==='HEAD'?'':await readFile(file);
  if(hostedRewrites.has(path))content=content.toString().replaceAll('/signin-with-chatgpt','/auth').replaceAll('Sign in with ChatGPT','Sign in to Stellar Detect');
  res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream','X-Content-Type-Options':'nosniff','Cache-Control':'public, max-age=300'});res.end(content);
 }catch(e){if(!res.headersSent){const status=e.status|| (e.code==='ENOENT'?404:500);answer(res,status,status===404?'Not found':status===413?'Request too large':'Request failed');}else res.end();if(e.code!=='ENOENT')console.error('Request error:',e.message);}
});
server.listen(port,loopback?'127.0.0.1':'0.0.0.0',()=>console.log('Independent Stellar Detect listening on port '+port+' (testnet)'));
const timer=setInterval(prepareTomorrow,15*60_000);timer.unref();
// Server wakes on demand; generation starts after startup and remains bounded by the daily foundry job.
if(process.env.ORBIT_AUTO_PREPARE!=='0'){const first=setTimeout(prepareTomorrow,15_000);first.unref();}
process.on('SIGTERM',()=>{clearInterval(timer);server.close(()=>{sql.close();process.exit(0);});});
