import http from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,dirname,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {handleOrbit} from './lib/orbit-api.mjs';
import {snapshotLoader} from './lib/evidence.mjs';
import {createVerifiedAuth,createEmailSender,maskEmail,normalizeEmail} from './lib/email-code-auth.mjs';
import {createGoogleAuth,googleOptions} from './lib/google-auth.mjs';
import {openHostedDB} from './lib/hosted-db.mjs';
import {prepareFreshDay} from './lib/foundry-jobs.mjs';
import {utcDay,nextDay} from './public/game-policy.mjs';
const root=dirname(fileURLToPath(import.meta.url)),publicDir=resolve(root,'public');
const port=Number(process.env.PORT||4173);
const configured=process.env.PUBLIC_ORIGIN||process.env.RENDER_EXTERNAL_URL||'http://127.0.0.1:'+port;
const originURL=new URL(configured),origin=originURL.origin,loopback=['127.0.0.1','localhost'].includes(originURL.hostname);
if(originURL.pathname!=='/'||originURL.search||originURL.hash||originURL.username||originURL.password||(!loopback&&originURL.protocol!=='https:'))throw Error('Set PUBLIC_ORIGIN to the public HTTPS origin.');
const secure=originURL.protocol==='https:',dbPath=resolve(root,process.env.ORBIT_DB_PATH||'.hosted-data/orbit.sqlite');
if(dbPath===publicDir||dbPath.startsWith(publicDir+sep))throw Error('Database must not be inside public/.');
const {db,persistent}=await openHostedDB({root,dbPath});
const googleConfig=googleOptions(),googleEnabled=(persistent||loopback)&&googleConfig.enabled;
const emailEnabled=(persistent||loopback)&&(!googleEnabled||process.env.ORBIT_EMAIL_LOGIN_ENABLED==='1');
const auth=await createVerifiedAuth(db,{secure,secret:process.env.ORBIT_OTP_SECRET,sendEmail:emailEnabled?createEmailSender():null});
const google=await createGoogleAuth(db,{...googleConfig,enabled:googleEnabled,secure,origin,auth});
const adminEmail=normalizeEmail(process.env.ORBIT_ADMIN_EMAIL);
const readJson=async p=>JSON.parse(await readFile(resolve(root,p),'utf8'));
const manifest=await readJson('lib/manifest.json'),snapshot=await readJson('lib/verified-evidence.json'),loader=snapshotLoader(manifest,snapshot);
const options={loader,verifiedAt:snapshot.verifiedAt,foundryEnabled:true,campaignPracticeOnly:true,seeds:{},adminEmail,partnerKey:process.env.OPENAI_API_KEY||undefined,partnerModel:process.env.OPENAI_PARTNER_MODEL||undefined};
const mime={'.html':'text/html; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.woff':'font/woff','.woff2':'font/woff2','.svg':'image/svg+xml'};
const escape=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeReturn=x=>{try{const v=new URL(x||'/',origin);return v.origin===origin&&v.pathname==='/'?'/'+v.search+v.hash:'/';}catch{return '/';}};
const answer=(res,status,body,type='text/plain; charset=utf-8',extra={})=>{res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','X-Frame-Options':'DENY',...extra});res.end(body);};
const json=(res,status,data)=>answer(res,status,JSON.stringify(data),'application/json; charset=utf-8');
const redirect=(res,dest,cookie)=>answer(res,303,'','text/plain; charset=utf-8',{Location:dest,...(cookie?{'Set-Cookie':cookie}:{})});
function authPage({mode='login',returnTo='/',error='',username='',email='',masked='',waiting=0,notice=''}={}){
 const register=mode==='register',verify=mode==='verify',googleComplete=mode==='google-complete',heading=googleComplete?'Choose your investigator username':verify?'Check your inbox':register?'Create your investigator account':'Welcome back';
 const hidden='<input type="hidden" name="return_to" value="'+escape(returnTo)+'">';
 const unavailable=!auth.configured&&!google.configured?'<p class="auth-error" role="status">Account sign-in is not enabled yet. Campaign practice is still available.</p>':'';
 const googleButton=google.configured&&!verify&&!googleComplete?'<a class="google-sign-in" href="/auth/google?return_to='+escape(encodeURIComponent(returnTo))+'"><svg aria-hidden="true" viewBox="0 0 48 48" width="22" height="22"><path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.7-.4-4H24v7.6h11a9.4 9.4 0 0 1-4.1 6.1v5h6.6c3.9-3.6 6.1-8.7 6.1-14.7z"/><path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.8l-6.6-5C29 35.5 26.7 36.2 24 36.2c-5.3 0-9.7-3.5-11.3-8.2H5.9v5.2A20 20 0 0 0 24 44z"/><path fill="#FBBC05" d="M12.7 28a12 12 0 0 1 0-8v-5.2H5.9a20 20 0 0 0 0 18.4l6.8-5.2z"/><path fill="#EA4335" d="M24 11.8c3 0 5.7 1 7.8 3l5.8-5.7C34 5.8 29.5 4 24 4A20 20 0 0 0 5.9 14.8l6.8 5.2c1.6-4.7 6-8.2 11.3-8.2z"/></svg><span>Continue with Google</span></a>':'';
 const chooseUsername='<form method="post" action="/auth/google/complete"><label>Username<input id="authUsername" name="username" required minlength="3" maxlength="24" pattern="[A-Za-z0-9][A-Za-z0-9_]{2,23}" autocomplete="username" value="'+escape(username)+'"><small id="usernameStatus" role="status">3–24 letters, numbers or underscores; start with a letter or number. Your public investigator name.</small></label><button class="primary" type="submit">Create investigator account</button></form>';
 const description=googleComplete?'Google verified '+escape(masked)+'. Choose a public investigator username. Your email will remain private.':verify?'If your request is eligible, a six-digit code was sent to '+escape(masked)+'. It is valid for ten minutes.':google.configured?'Sign in with a verified Google account. New investigators can choose their username after signing in.':register?'Choose a unique username and verify your email.':'Enter your email to receive a one-time sign-in code.';
 const form=verify? `<form method="post" action="/auth">${hidden}<input type="hidden" name="mode" value="verify"><label>Verification code<input class="otp-input" name="code" required inputmode="numeric" pattern="[0-9]{6}" minlength="6" maxlength="6" autocomplete="one-time-code" placeholder="000000" autofocus></label><button class="primary" type="submit">Verify and enter</button></form><form method="post" action="/auth">${hidden}<input type="hidden" name="mode" value="resend"><button class="reject resend" type="submit" data-wait="${waiting}" ${waiting?'disabled':''}>${waiting?'Resend in '+waiting+'s':'Resend code'}</button></form><a href="/auth?return_to=${encodeURIComponent(returnTo)}">Use a different email</a>`:
 `<form method="post" action="/auth">${hidden}<input type="hidden" name="mode" value="${mode}">${register?'<label>Username<input id="authUsername" name="username" required minlength="3" maxlength="24" pattern="[A-Za-z0-9][A-Za-z0-9_]{2,23}" autocomplete="username" value="'+escape(username)+'"><small id="usernameStatus" role="status">3–24 letters, numbers or underscores; start with a letter or number. Your public investigator name.</small></label>':''}<label>Email address<input type="email" name="email" required maxlength="254" autocomplete="email" value="${escape(email)}" placeholder="you@example.com"></label><button class="primary" type="submit" ${auth.configured?'':'disabled'}>Send verification code</button></form><a href="/auth?mode=${register?'login':'register'}&return_to=${encodeURIComponent(returnTo)}">${register?'Already an investigator? Sign in':'New investigator? Create account'}</a>`;
 return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${heading} · StellarDetect</title><link rel="stylesheet" href="/styles-v66.css?v=69"><link rel="stylesheet" href="/standalone-auth.css?v=67"><script type="module" src="/standalone-account.mjs"></script></head><body class="auth-body"><main class="auth-card"><a class="brand" href="/"><span class="brand-mark" aria-hidden="true"><i></i></span><span><span class="brand-name">Stellar<span>Detect</span></span></span></a><h1>${heading}</h1><p>${description}</p>${unavailable}${error?'<p class="auth-error" role="alert">'+escape(error)+'</p>':''}${notice?'<p class="auth-success" role="status">'+escape(notice)+'</p>':''}${googleComplete?chooseUsername:googleButton+((auth.configured||verify)?(googleButton?'<p class="small-note">Or use email verification</p>':'')+form:'')}<a href="/">Continue as guest</a><p class="small-note">No wallet or password required. Your email stays private and is never listed on the leaderboard. <a href="/privacy">Privacy</a>.</p>${persistent?'':'<p class="small-note">Judging demo: progress may reset when the free host restarts.</p>'}</main></body></html>`;
}
async function bodyData(req){let n=0;const chunks=[];for await(const chunk of req){n+=chunk.length;if(n>16000)throw Object.assign(Error('Request too large'),{status:413});chunks.push(chunk);}return Buffer.concat(chunks);}
function sameOrigin(req){return req.headers.origin===origin&&(!req.headers['sec-fetch-site']||req.headers['sec-fetch-site']==='same-origin'||req.headers['sec-fetch-site']==='none');}
const hostedRewrites=new Set(['/app.mjs','/social-v66.mjs','/director-ui.mjs','/partner-guide.mjs']);
let queued=false;
async function prepareTomorrow(){if(queued||process.env.ORBIT_AUTO_PREPARE==='0')return;queued=true;try{const now=new Date(),day=utcDay(now);await prepareFreshDay(db,{day,target:day,at:now});const then=new Date(),today=utcDay(then);await prepareFreshDay(db,{day:today,target:nextDay(today),at:then});}catch(e){console.error('Daily preparation unavailable:',e.message);}finally{queued=false;}}
const server=http.createServer(async(req,res)=>{
 try{
  if(req.url==='/healthz'&&req.method==='GET'){await db.prepare('SELECT 1').bind().first();return json(res,200,{status:'ok',network:'testnet',standalone:true,emailAuth:auth.configured,googleAuth:google.configured,persistentStorage:persistent,autoPrepare:process.env.ORBIT_AUTO_PREPARE!=='0',commit:process.env.RENDER_GIT_COMMIT||'local'});}
  if(req.headers.host!==originURL.host)return answer(res,403,'Unexpected host');
  const url=new URL(req.url,origin);if(url.origin!==origin)return answer(res,403,'Unexpected origin');
  const path=url.pathname;
  if(req.method==='POST'&&!sameOrigin(req))return json(res,403,{error:'Same-origin request required.'});
  // Identity lookups are required for protected API, auth and main HTML only, not static assets.
  const identity=path==='/'||path.startsWith('/auth')||path.startsWith('/api/orbit/')?await auth.identity(req.headers):null;
  if(path==='/signin-with-chatgpt')return redirect(res,'/auth?return_to='+encodeURIComponent(safeReturn(url.searchParams.get('return_to'))));
  if(path==='/auth/google'&&req.method==='GET'){
   const returnTo=safeReturn(url.searchParams.get('return_to'));if(identity)return redirect(res,returnTo);
   if(!google.configured)return answer(res,503,authPage({error:'Google sign-in is not enabled yet.',returnTo}),'text/html; charset=utf-8');
   const result=await google.start(returnTo);
   return result.location?redirect(res,result.location,result.cookies):answer(res,result.status,authPage({error:result.error,returnTo}),'text/html; charset=utf-8');
  }
  if(path==='/auth/google/callback'&&req.method==='GET'){
   if(!google.configured)return redirect(res,'/auth');
   const result=await google.callback({state:url.searchParams.get('state'),code:url.searchParams.get('code'),error:url.searchParams.get('error'),headers:req.headers});
   return result.location?redirect(res,result.location,result.cookies):answer(res,result.status,authPage({error:result.error}),'text/html; charset=utf-8');
  }
  if(path==='/auth/google/complete'&&['GET','POST'].includes(req.method)){
   if(!google.configured)return redirect(res,'/auth');
   if(identity)return redirect(res,'/');
   let pending=await google.pending(req.headers);
   if(!pending)return redirect(res,'/auth');
   if(req.method==='GET')return answer(res,200,authPage({mode:'google-complete',masked:pending.masked}),'text/html; charset=utf-8');
   if(!String(req.headers['content-type']).startsWith('application/x-www-form-urlencoded'))return answer(res,415,'Invalid form');
   const params=new URLSearchParams((await bodyData(req)).toString()),username=params.get('username');
   const result=await google.complete({username,headers:req.headers});
   if(result.location)return redirect(res,result.location,result.cookies);
   pending=await google.pending(req.headers);
   return answer(res,result.status,authPage({mode:pending?'google-complete':'login',masked:pending?.masked,username,error:result.error}),'text/html; charset=utf-8');
  }
  if(path==='/auth/username'&&req.method==='GET')return json(res,200,{available:await auth.availability(url.searchParams.get('username'))});
  if(path==='/auth'&&req.method==='GET'){
   const returnTo=safeReturn(url.searchParams.get('return_to'));if(identity)return redirect(res,returnTo);
   const pending=auth.configured&&url.searchParams.get('mode')==='verify'?await auth.pending(req.headers):null;
   return answer(res,200,authPage({mode:pending?'verify':url.searchParams.get('mode')==='register'?'register':'login',returnTo,masked:pending?.masked,waiting:pending?.remaining}),'text/html; charset=utf-8');
  }
  if(path==='/auth'&&req.method==='POST'){
   if(!String(req.headers['content-type']).startsWith('application/x-www-form-urlencoded'))return answer(res,415,'Invalid form');
   const params=new URLSearchParams((await bodyData(req)).toString()),mode=params.get('mode'),username=params.get('username'),email=params.get('email'),returnTo=safeReturn(params.get('return_to'));
   if(identity)return redirect(res,returnTo);
   let result;
   if(mode==='verify')result=await auth.verify({code:params.get('code'),headers:req.headers});
   else if(mode==='resend')result=await auth.resend(req.headers);
   else result=await auth.begin({mode,email,username,headers:req.headers});
   if(result.status===303)return redirect(res,returnTo,result.cookies);
   if(result.cookie)return redirect(res,'/auth?mode=verify&return_to='+encodeURIComponent(returnTo),result.cookie);
   const pending=auth.configured&&['verify','resend'].includes(mode)?await auth.pending(req.headers):null;
   return answer(res,result.status,authPage({mode:pending?'verify':mode==='register'?'register':'login',returnTo,error:result.error,username,email,masked:pending?.masked,waiting:pending?.remaining,notice:mode==='resend'&&result.status===200?'A replacement code was requested.':''}),'text/html; charset=utf-8');
  }
  if(path==='/auth/logout'&&req.method==='POST')return redirect(res,'/',await auth.logout(req.headers));
  if(path.startsWith('/api/orbit/')){
   if(!['GET','POST'].includes(req.method))return json(res,405,{error:'Method not allowed.'});
   const headers=new Headers();for(const [key,value] of Object.entries(req.headers))if(value&&!key.startsWith('oai-authenticated-'))headers.set(key,Array.isArray(value)?value.join(','):value);
   if(identity){headers.set('oai-authenticated-user-id',identity.id);headers.set('oai-authenticated-user-full-name',identity.username);headers.set('oai-authenticated-user-email',identity.email);}
   if(path==='/api/orbit/foundry/prepare')return json(res,403,{error:'Use operator Bureau Control or automatic dispatch preparation.'});
   const body=req.method==='POST'?await bodyData(req):undefined;
   const response=await handleOrbit(new Request(url,{method:req.method,headers,...(body?{body}:{})}),db,manifest,{...options,verifiedUsername:identity?.username});
   res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));return;
  }
  if(!['GET','HEAD'].includes(req.method))return answer(res,405,'Method not allowed.');
  if(path==='/privacy')return answer(res,200,req.method==='HEAD'?'':`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Privacy · StellarDetect</title><link rel="stylesheet" href="/styles-v66.css?v=69"><link rel="stylesheet" href="/standalone-auth.css?v=67"></head><body class="auth-body"><main class="auth-card"><h1>Privacy</h1><p>StellarDetect is an educational investigation game. Sign-in uses your verified email and an account identifier to protect your account. Google sign-in requests basic identity only; it does not access your inbox or store Google access or refresh tokens.</p><p>Your chosen investigator username and game achievements may appear on the leaderboard. Your email is private and is used to identify your account, including to protect operator access. Account data, progress and hashed session credentials are stored on the service database. Essential session cookies maintain sign-in.</p><p>For account or privacy questions, contact the project maintainer through <a href="https://github.com/generalrico/stellardetect">the project repository</a>.</p><a href="/">Return to StellarDetect</a></main></body></html>`,'text/html; charset=utf-8');
  if(path==='/'){
   const account=identity?`<details class="account-menu"><summary><span class="account-avatar">${escape(identity.username.slice(0,2).toUpperCase())}</span><span class="account-name">${escape(identity.username)}<small>Verified investigator</small></span><span aria-hidden="true">⌄</span></summary><div class="account-dropdown"><strong>${escape(identity.username)}</strong><span>${escape(maskEmail(identity.email))}</span>${adminEmail===identity.email?'<a href="#director">Bureau Control</a>':''}<a href="#career">Investigator record</a><form method="post" action="/auth/logout"><button class="reject">Sign out</button></form></div></details>`:'<a class="primary top-sign-in" href="/auth">Sign in <span aria-hidden="true">↗</span></a>';
   const bar='<div class="account-bar"><div class="account-status"><span class="network-indicator"></span>'+ (identity?'Investigator online':'Guest access')+'</div>'+account+'</div>';
   const guest=identity?'':'<aside class="guest-reminder" id="guestReminder" hidden aria-label="Sign in reminder"><button type="button" class="quiet-button guest-dismiss" aria-label="Dismiss reminder">×</button><strong>Keep your investigation record</strong><p id="guestReminderText">Create a verified account to save XP, unlock ranked Field Test and join the leaderboard.</p><a class="primary" href="/auth?mode=register">Create account</a><a class="reject" href="/auth">Sign in</a></aside>';
   const html=(await readFile(resolve(root,'ui/index.html'),'utf8')).replace('<body>','<body data-hosted-account="'+(identity?'verified':'guest')+'" data-investigator="'+escape(identity?.username||'')+'">').replace('id="directorNav"', 'id="directorNav"'+(identity&&adminEmail===identity.email?'':' hidden')).replace('</head>','<link rel="stylesheet" href="/standalone-auth.css?v=67"><script type="module" src="/standalone-account.mjs"></script></head>').replace('<main class="desk">','<main class="desk">'+bar).replace('</body>',guest+(persistent?'':'<div class="standalone-notice">Judging demo · progress may reset if the host restarts.</div>')+'</body>');
   return answer(res,200,req.method==='HEAD'?'':html,'text/html; charset=utf-8');
  }
  const file=resolve(publicDir,'.'+decodeURIComponent(path));
  if(!file.startsWith(publicDir+sep)||!(await stat(file)).isFile())return answer(res,404,'Not found');
  let content=req.method==='HEAD'?'':await readFile(file);
  if(hostedRewrites.has(path))content=content.toString().replaceAll('/signin-with-chatgpt','/auth').replaceAll('Sign in with ChatGPT','Sign in to StellarDetect');
  res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream','X-Content-Type-Options':'nosniff','Cache-Control':'public, max-age=300'});res.end(content);
 }catch(e){if(!res.headersSent){const status=e.status|| (e.code==='ENOENT'?404:500);answer(res,status,status===404?'Not found':status===413?'Request too large':'Request failed');}else res.end();if(e.code!=='ENOENT')console.error('Request error:',e.code||'unexpected');}
});
server.listen(port,loopback?'127.0.0.1':'0.0.0.0',()=>console.log('Independent StellarDetect listening on port '+port+' (testnet)'));
const timer=setInterval(prepareTomorrow,5*60_000);timer.unref();
if(process.env.ORBIT_AUTO_PREPARE!=='0'){const first=setTimeout(prepareTomorrow,15000);first.unref();}
process.on('SIGTERM',()=>{clearInterval(timer);server.close(()=>{db.close();process.exit(0);});});
