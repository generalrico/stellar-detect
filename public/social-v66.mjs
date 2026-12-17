import {publishPartnerContext} from './partner-context.mjs';
import {orbitFetch,gameStorage,isSandbox,freeSandbox} from './sandbox-client.mjs?v=65';
import {cleanAmount} from './engine.mjs';
import {detectiveReport} from './detective-report.mjs?v=69';
import {readDraft,writeDraft,reviewDispatch,validateSelections} from './dispatch-review.mjs?v=64';
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const short=v=>String(v??'').slice(0,10)+'…'+String(v??'').slice(-8);
const dailyView=$('dispatchView'),squadView=$('squadView'),campaign=$('campaignView');
let view='campaign',daily=null,round=0,answers={},attempt=null,signedIn=false,profile=null,squad=null,leaderboard=[],sort='daily',dailyLoading=false,squadLoading=false,busy=false,dailyError='',squadError='',lastDaily='',lastStatus='',joinCode=new URLSearchParams(location.search).get('squad')??'',inviteMessage='';
let editingAlias=false,aliasDraft='';
let boardScope=joinCode?'squad':'global',globalRows=[],globalDay='',globalOptedIn=false,globalError='';
let sealed=true,archiveDay='',closed=false,requestedDay='',boardDay='',archiveReview=null,serverOffset=0,practiceOnly=false;
let draftKey='',draftLocked=false,draftSaved=false,localReview=null,fieldAssist=null,assistQuestion='',assistBusy=false,assistError='';
const navLinks=[...document.querySelectorAll('.station-link')];
const feedback=t=>{$('announcer').textContent=t;};
const today=()=>new Date(Date.now()+serverOffset).toISOString().slice(0,10);
function errorText(e){return e?.message||'Something prevented the request. Try again.';}
async function api(path,data){
 const config={cache:'no-store',credentials:'same-origin',redirect:'error',headers:{Accept:'application/json'},signal:AbortSignal.timeout(path.startsWith('daily')?110000:12000)};
 if(data!==undefined){
  config.method='POST';
  config.body=new URLSearchParams({payload:JSON.stringify(data)});
 }
 let res;
 try{res=await orbitFetch('/api/orbit/'+path,config);}catch{throw Error('The shared service could not be reached.');}
 let json;
 try{json=await res.json();}catch{throw Error('The shared service returned an unexpected response (HTTP '+res.status+').');}
 if(!res.ok)throw Error(json.error||'Request was not completed.');
 return json;
}
function syncCareer(d){if(typeof d.dispatchXp==='number')document.dispatchEvent(new CustomEvent('orbit:career-xp',{detail:d.dispatchXp}));if('profile' in d)document.dispatchEvent(new CustomEvent('orbit:profile',{detail:d.profile?.alias??''}));}
function refreshCareer(){api('status').then(syncCareer).catch(()=>{});}
function storage(){try{return gameStorage;}catch{return null;}}
function persistDraft(){if(!daily||attempt||closed)return;const store=storage();draftSaved=!!store&&writeDraft(store,draftKey,daily,answers,round,draftLocked);}
function clearDraft(){const store=storage();try{if(store&&draftKey)store.removeItem(draftKey);}catch{}}
function restoreDraft(){
 const store=storage(),saved=store?readDraft(store,draftKey,daily):null;
 if(!saved)return;
 answers=saved.answers;round=saved.round;draftLocked=saved.locked;draftSaved=true;
 if(draftLocked&&sealed){round=-1;}else if(draftLocked){try{localReview=reviewDispatch(daily,answers);round=-1;}catch{localReview=null;draftLocked=false;}}
}
function acceptRanked(result){
 attempt=result;localReview=null;draftLocked=false;round=-1;lastStatus='';dailyError='';if(!closed)clearDraft();
 feedback(attempt.sealed?'Dispatch locked. Results reveal at midnight UTC.':(isSandbox?'Test dispatch filed. ':'Ranked dispatch filed. ')+attempt.score+' points.');
 if(view==='daily')window.scrollTo({top:0,behavior:'instant'});
}
async function fileDispatch(){
 if(practiceOnly||busy||attempt||!daily||!signedIn||!profile||!validateSelections(daily,answers,{complete:true}))return;
 // Freeze and persist the original choices before making any write.
 draftLocked=true;persistDraft();
 round=-1;if(!sealed){try{localReview=reviewDispatch(daily,answers);}catch{localReview=null;}}
 busy=true;dailyError='';renderDaily();
 if(view==='daily')window.scrollTo({top:0,behavior:'instant'});
 const submission={day:daily.day,answers:structuredClone(answers)};
 try{
  const data=await api('daily/submit',submission);
  if(!data.attempt||data.attempt.day!==submission.day)throw Error('Missing scoring confirmation.');
  acceptRanked(data.attempt);refreshCareer();
 }catch(e){
  // An interrupted response may hide a completed write. Read it back first.
  try{const current=await api('daily');if(current.attempt?.day===submission.day)acceptRanked(current.attempt);}catch{}
  if(!attempt){
   if(sealed){dailyError=errorText(e);feedback('Submission not yet confirmed. Retry before the deadline.');}
   else try{localReview=reviewDispatch(daily,submission.answers);round=-1;dailyError=errorText(e);feedback('Evidence review ready. Ranked submission pending.');}
   catch{dailyError='We could not complete the evidence review. Your original answers remain available for retry.';}
   if(view==='daily')window.scrollTo({top:0,behavior:'instant'});
  }
 }finally{busy=false;renderDaily();if(view==='squad')renderSquad();}
}
function assistControl(q,review){
 if(review||attempt||draftLocked)return '';
 const available=!fieldAssist,usedHere=fieldAssist?.questionId===q.id;
 return '<div class="field-assist-control"><div class="assist-caption"><strong>Field assist</strong><span>'+(available?'1 available · resets at 00:00 UTC':usedHere?'Used on this investigation':'Used on another investigation')+' · <b data-countdown="utc">—</b></span></div><button type="button" class="assist-trigger" data-social="hint" '+((!available&&!usedHere)||!signedIn||!profile||assistBusy?'disabled':'')+'>'+(usedHere?'Review assist':available?'Need a hint?':'Assist used')+'</button></div>';
}
function renderAssistDialog(){
 const dialog=$('assistDialog'),content=$('assistContent'),q=daily?.questions.find(q=>q.id===assistQuestion);
 if(!dialog||!content||!q)return;
 const spent=fieldAssist?.questionId===q.id;
 if(spent){
  content.innerHTML='<p class="assist-dialog-note">Assist used for '+esc(q.title)+'.</p><h3>What the question means</h3><p>'+esc(fieldAssist.plain)+'</p><h3>How to solve it</h3><ol class="assist-steps">'+fieldAssist.steps.map(step=>'<li>'+esc(step)+'</li>').join('')+'</ol><div class="assist-format"><h3>What your answer should look like</h3><p>'+esc(fieldAssist.format)+'</p></div><div class="assist-dialog-actions"><button type="button" class="primary" data-social="hint-close">Return to investigation</button></div>';
 }else if(fieldAssist){
  content.innerHTML='<p>Today’s assist has already been used on another investigation. It renews at midnight UTC.</p><div class="assist-dialog-actions"><button class="primary" data-social="hint-close">Return to investigation</button></div>';
 }else{
  content.innerHTML='<p>Get the question in plain language, step-by-step guidance and the exact shape of the answer, without revealing the final choice.</p><div class="assist-format"><strong>1 assist remaining</strong><p>Use it on this investigation? You can revisit its guidance, but you won’t get another assist until midnight UTC.</p></div>'+message(assistError)+'<div class="assist-dialog-actions"><button type="button" class="reject" data-social="hint-close">Keep it for later</button><button type="button" class="primary" data-social="hint-confirm" '+(assistBusy?'disabled':'')+'>'+(assistBusy?'Opening assist…':'Use field assist')+'</button></div>';
 }
}
function openAssist(){
 if(!daily||closed||!signedIn||!profile||draftLocked||attempt||round<0)return;
 const q=daily.questions[round];if(fieldAssist&&fieldAssist.questionId!==q.id)return;
 assistQuestion=q.id;assistError='';renderAssistDialog();
 const dialog=$('assistDialog');if(dialog&&!dialog.open&&typeof dialog.showModal==='function')dialog.showModal();
}
async function consumeAssist(){
 if(assistBusy||fieldAssist||draftLocked||attempt||!daily||!assistQuestion)return;
 const day=daily.day,questionId=assistQuestion;
 assistBusy=true;assistError='';renderAssistDialog();
 try{
  const data=await api('daily/hint',{day,questionId});
  if(daily?.day===day&&data.hint)fieldAssist=data.hint;
  else throw Error('The field assist was not confirmed.');
 }catch(e){
  try{const data=await api('daily');if(daily?.day===day&&data.hint)fieldAssist=data.hint;}catch{}
  if(!fieldAssist)assistError=errorText(e);
 }finally{assistBusy=false;renderDaily();renderAssistDialog();if(fieldAssist)feedback('Daily field assist used.');}
}
function updateNav(hash){navLinks.forEach(a=>{if(a.getAttribute('href')===hash)a.setAttribute('aria-current','location');else a.removeAttribute('aria-current');});}
function setView(next,scroll=true){
 view=next;
 campaign.hidden=next!=='campaign';dailyView.hidden=next!=='daily';squadView.hidden=next!=='squad';
 $('careerView').hidden=next!=='career';$('labView').hidden=next!=='lab';$('operationView').hidden=next!=='operation';$('directorView').hidden=next!=='director';
 if(next==='daily'){updateNav('#daily');loadDaily();}
 else if(next==='squad'){updateNav('#squads');loadSquad();}
 else if(next==='career'){updateNav('#career');refreshCareer();}
 else if(next==='operation'){updateNav('#operations');document.dispatchEvent(new CustomEvent('orbit:operation'));}
 else if(next==='director'){updateNav('#director');document.dispatchEvent(new CustomEvent('orbit:director'));}
 else if(next==='lab'){updateNav('#case-lab');document.dispatchEvent(new CustomEvent('orbit:lab'));}
 else {updateNav('#workspace');refreshCareer();}
 document.dispatchEvent(new CustomEvent('orbit:route',{detail:next}));
 if(scroll&&next!=='campaign')window.scrollTo({top:0,behavior:'instant'});
}
function route(){if(!location.hash)history.replaceState(null,'','#daily');const h=location.hash;setView(h==='#daily'?'daily':h==='#squads'?'squad':h==='#career'?'career':h==='#case-lab'?'lab':h==='#operations'?'operation':h==='#director'?'director':'campaign',true);}
window.addEventListener('hashchange',route);
navLinks.forEach(a=>a.addEventListener('click',e=>{e.preventDefault();const h=a.getAttribute('href');if(location.hash!==h)history.pushState(null,'',h);route();}));
window.addEventListener('popstate',route);
document.addEventListener('orbit:view',()=>{if(view!=='campaign'){history.replaceState(null,'','#workspace');setView('campaign',false);}});
function title(name,description,tag=''){
 return '<header class="social-heading"><div><h1>'+esc(name)+'</h1><p>'+esc(description)+'</p></div>'+tag+'</header>';
}
function message(text){return text?'<p class="form-message error-message" role="alert">'+esc(text)+'</p>':'';}
function signInNotice(){return '<div class="social-panel sign-in-panel"><h2>Record your score with an account</h2><p>Sign in to associate dispatch results with your investigator account and connect with a squad.</p><a class="primary" href="/signin-with-chatgpt?return_to=%2F" target="_top">Sign in with ChatGPT</a></div>';}
function profileForm(){
 if(document.body.dataset.hostedAccount==='verified'&&profile)return '<div class="social-panel profile-panel saved-profile"><div><h2>Investigator profile</h2><p>Your verified username is unique. Your private email is never listed.</p></div><div class="saved-profile-name"><span class="profile-saved-status">✓ Verified account</span><strong>'+esc(profile.alias)+'</strong></div></div>';
 if(profile&&!editingAlias)return '<div class="social-panel profile-panel saved-profile"><div><h2>Investigator profile</h2><p>Your alias and revealed scores can appear on squad standings and the bureau leaderboard if you opt in.</p></div><div class="saved-profile-name"><div><span class="profile-saved-status">✓ Name saved</span><strong>'+esc(profile.alias)+'</strong></div><button type="button" class="reject" data-social="edit-alias">Edit name</button></div></div>';
 return '<div class="social-panel profile-panel"><div><h2>'+(profile?'Edit investigator profile':'Choose your investigator name')+'</h2><p>Your display name and revealed scores are shared with your squad, and on the bureau leaderboard only if you opt in. Your email is not listed.</p></div><form data-social-form="alias" class="compact-form"><label for="'+(view==='daily'?'dailyAlias':'squadAlias')+'">Display name</label><div class="input-row"><input id="'+(view==='daily'?'dailyAlias':'squadAlias')+'" name="alias" required minlength="2" maxlength="24" autocomplete="nickname" placeholder="e.g. OrbitRashad" value="'+esc(aliasDraft||profile?.alias||'')+'"><button class="primary" type="submit" '+(busy?'disabled':'')+'>'+(busy?'Saving…':profile?'Save changes':'Save name')+'</button>'+(profile?'<button type="button" class="reject" data-social="cancel-alias" '+(busy?'disabled':'')+'>Cancel</button>':'')+'</div></form></div>';
}
function recordBlock(r,i,compact=false){
 return '<article class="dispatch-record '+(compact?'amount-record':'')+'"><div class="dispatch-record-top"><strong>Record '+String.fromCharCode(65+i)+'</strong><span>Confirmed payment</span></div><div class="dispatch-amount">'+esc(cleanAmount(r.amount))+' <small>'+esc(r.asset)+'</small></div><dl class="dispatch-facts"><dt>Transaction</dt><dd class="record-fingerprint" title="'+esc(r.hash)+'">'+esc(short(r.hash))+'</dd><dt>Memo</dt><dd>'+esc(r.memo)+'</dd><dt>Ledger</dt><dd>'+esc(r.ledger)+'</dd><dt>Sender</dt><dd title="'+esc(r.from)+'">'+esc(short(r.from))+'</dd><dt>Recipient</dt><dd title="'+esc(r.to)+'">'+esc(short(r.to))+'</dd>'+(r.issuer?'<dt>Issuer</dt><dd title="'+esc(r.issuer)+'">'+esc(short(r.issuer))+'</dd>':'')+'</dl><details class="source-detail"><summary>Full blockchain record</summary><dl><dt>Hash</dt><dd>'+esc(r.hash)+'</dd><dt>UTC ledger time</dt><dd>'+esc(r.createdAt)+'</dd><dt>Sender</dt><dd>'+esc(r.from)+'</dd><dt>Recipient</dt><dd>'+esc(r.to)+'</dd>'+(r.issuer?'<dt>Issuer</dt><dd>'+esc(r.issuer)+'</dd>':'')+'</dl><a href="'+esc('https://stellar.expert/explorer/testnet/tx/'+r.hash)+'" target="_blank" rel="noopener noreferrer">Explore transaction</a><a href="'+esc(r.url)+'" target="_blank" rel="noopener noreferrer">Horizon transaction JSON</a><a href="'+esc(r.url+'/operations')+'" target="_blank" rel="noopener noreferrer">Payment operation JSON</a></details></article>';
}
function expectedBlock(q){const e=q.expected;if(!e)return '';return '<aside class="dispatch-invoice"><h3>Fictional investigation brief</h3><dl class="dispatch-facts"><dt>Amount</dt><dd>'+esc(e.amount)+' '+esc(e.asset)+'</dd><dt>Memo</dt><dd>'+esc(e.memo)+'</dd>'+(e.from?'<dt>Starting sender</dt><dd>'+esc(e.from)+'</dd>':'')+'<dt>Destination</dt><dd>'+esc(e.to)+'</dd>'+(e.issuer?'<dt>Authorized issuer</dt><dd>'+esc(e.issuer)+'</dd>':'')+(q.redemption?'<dt>Merchant log</dt><dd>Already redeemed (fictional scenario)</dd>':'')+'</dl></aside>';}
function renderDaily(){
 if(view!=='daily')return;
 const q=daily?.questions?.[round];publishPartnerContext('daily',{loaded:!!daily,question:q?.id??null,kind:q?.kind??null,rule:q?.rule??null,count:q?.count??null,title:q?.title??null,round:round>=0?round+1:null,answered:daily?.questions?.filter(q=>(answers[q.id]??[]).length===q.count).length??0,total:daily?.questions?.length??3,filed:!!attempt,sealed:!!attempt?.sealed,closed:!!closed,hintUsed:!!fieldAssist});
 const header=title(isSandbox?'Isolated test dispatch':'Field Test · Daily Dispatch',isSandbox?'Three practice investigations · immediate results · replay using the test controls.':'Investigate real Stellar testnet transactions. Lock all answers before 00:00 UTC; results reveal together.','<span class="dispatch-date">'+esc(daily?.day||requestedDay||today())+' UTC</span>')+'<div class="dispatch-timing"><div><span>'+(closed?'Dispatch closed':'Lock deadline & shared reveal · 00:00 UTC')+'</span><strong>'+(closed?'Archive':'<span data-countdown="utc">—</span>')+'</strong></div><button class="reject" data-social="'+(archiveDay?'today-dispatch':'previous-dispatch')+'">'+(archiveDay?'Back to today':'Yesterday’s results')+'</button></div>';
 if(closed&&!attempt&&!dailyLoading&&!dailyError){dailyView.innerHTML=header+'<section class="social-panel"><h2>Missed Field Test</h2><p>No locked attempt was recorded. You earn no points for this day, but the shared answers are now available.</p>'+((archiveReview??[]).map((r,i)=>'<article class="dispatch-finding"><strong>'+esc(daily?.questions?.[i]?.title??'Investigation')+'</strong><p>Correct answer: '+esc(r.answer.join(' / '))+'</p><p>'+esc(r.explanation)+'</p></article>').join(''))+'<button class="primary" data-social="today-dispatch">Open today’s Field Test</button></section>';return;}
 if(dailyLoading){dailyView.innerHTML=header+'<section class="social-panel loading-panel"><span class="loading-indicator"></span><h2>Preparing today’s dispatch</h2><p>Opening the verified testnet evidence.</p></section>';return;}
 if(!daily){dailyView.innerHTML=header+'<section class="social-panel"><h2>Dispatch unavailable</h2>'+message(dailyError)+'<button class="primary" data-social="retry-daily">Retry dispatch</button></section>';return;}
 const provenance=(daily.fresh?'<section class="foundry-brief"><div><span class="foundry-label">Fresh testnet dossier</span><h2>'+esc(daily.caseTitle)+'</h2><p>'+esc(daily.caseStory)+'</p></div><div class="foundry-proof"><strong>'+esc(daily.transactionCount)+'</strong><span>New verified payments</span></div></section>':'')+'<p class="small-note dispatch-provenance">'+esc(daily.source)+' · Verified '+esc(new Date(daily.verifiedAt).toISOString().replace('T',' ').slice(0,16))+' UTC. Original transaction links are included below.</p>';
 if(practiceOnly&&!attempt&&!closed){
  dailyView.innerHTML=header+provenance+'<section class="social-panel"><h2>Verified historical reserve · Unranked</h2><p>Fresh evidence is unavailable today. Explore these verified historical records or train in Campaign. No ranked points, XP or submission are available for this reserve.</p><a class="primary" href="#workspace">Train in Campaign</a></section>'+daily.questions.map(q=>'<article class="social-panel dispatch-question"><h2>'+esc(q.title)+'</h2><p>'+esc(q.prompt)+'</p>'+expectedBlock(q)+'<div class="dispatch-record-grid">'+q.records.map((r,i)=>recordBlock(r,i)).join('')+'</div></article>').join('');return;
 }
 if((attempt?.sealed)||(sealed&&draftLocked)){
  dailyView.innerHTML=header+provenance+'<section class="social-panel sealed-dispatch result-enter"><div class="seal-icon" aria-hidden="true">'+(attempt?'✓':'…')+'</div><h2>'+(attempt?'Dispatch sealed':'Submission awaiting confirmation')+'</h2><p>'+(attempt?'Your original answers are recorded. Nobody receives a score or answer key until midnight UTC.':'Your answers are locked on this device, but the server has not confirmed them. Retry before the deadline.')+'</p><div class="seal-timer"><span>'+ (attempt?'Results reveal in':'Time left to file')+'</span><strong data-countdown="utc">—</strong></div>'+(!attempt?message(dailyError)+'<button class="primary" data-social="retry-submit" '+(busy?'disabled':'')+'>'+(busy?'Filing…':'Retry submission')+'</button>':'<a href="#workspace" class="primary">Train in Campaign</a>')+'<p class="small-note">One locked attempt per account. Answers, score, XP and leaderboard update at the same shared deadline.</p></section>';return;
 }
 const result=attempt??localReview,ranked=!!attempt,pending=!!localReview&&!attempt;
 const count=daily.questions.length,completed=daily.questions.filter(q=>(answers[q.id]??[]).length===q.count).length;
 const gameHeader='<div class="dispatch-hud"><div class="dispatch-hud-progress"><h2>'+(ranked?'Dispatch filed':pending?'Evidence reviewed':'Today’s assignments')+'</h2><p>'+(result?result.correct+' of '+count+' correct':completed+' of '+count+' answered')+'</p><div class="dispatch-step-meter">'+daily.questions.map(q=>'<span class="'+(result?result.results.find(r=>r.id===q.id)?.correct?'complete':'missed':(answers[q.id]??[]).length===q.count?'complete':'')+'"></span>').join('')+'</div></div><div class="dispatch-hud-score"><span>'+(ranked?'Ranked score':pending?'Unranked review':'Maximum score')+'</span><strong>'+(result?result.score:300)+'<small> pts</small></strong></div></div>';
 if(result){
  const report=detectiveReport(daily,attempt,{closed,sandbox:isSandbox});
  const reportHtml=report?'<details class="detective-report"><summary><span><strong>Detective report</strong><small>'+esc(report.overview)+'</small></span><span class="report-expand" aria-hidden="true"></span></summary><div class="report-body">'+(report.strengths.length?'<p><strong>What you did well:</strong> '+esc(report.strengths.join(', '))+'.</p>':'')+'<div class="report-focus"><h3>'+ (report.missed.length?'What to practise next':'Next challenge')+'</h3>'+ (report.missed.length?'<ul>'+report.missed.map(t=>'<li><strong>'+esc(t.skill)+':</strong> '+esc(t.guidance)+'</li>').join('')+'</ul>':'<p>'+esc(report.next)+'</p>')+'</div><a class="report-practice" href="#workspace">Practise in Campaign <span aria-hidden="true">→</span></a></div></details>':'';
  const titleText=ranked?(result.correct===3?'Perfect dispatch.':'Dispatch reviewed.'):'Evidence review complete.';
  dailyView.innerHTML=header+gameHeader+provenance+
  '<section class="social-panel dispatch-summary result-enter '+(ranked?'':'pending-summary')+'"><div class="dispatch-result-status">'+(ranked?(isSandbox?'Test score recorded':'Ranked score recorded'):busy?'Checking ranked submission…':'Ranked submission pending')+'</div><h2>'+titleText+'</h2><p>'+(ranked?(isSandbox?'Your unranked test score was recorded for ':'Your score was recorded once for ')+esc(daily.day)+' UTC.':'Your original choices are locked. The results below are a local evidence review, not a leaderboard score. '+(busy?'Waiting for the scoring service.':'Retry to submit exactly the same choices.'))+'</p>'+
  (pending?(!busy&&dailyError?'<p class="small-note" role="status">'+esc(dailyError)+'</p>':'')+'<div class="pending-actions"><button class="primary" data-social="retry-submit" '+(busy?'disabled':'')+'>'+(busy?'Checking server…':'Retry ranked submission')+'</button><span class="small-note">'+(draftSaved?'Your answers are saved on this device.':'Keep this page open; device storage was unavailable.')+'</span></div>':'')+
  reportHtml+'<div class="dispatch-findings">'+result.results.map((r,i)=>'<article class="dispatch-finding '+(r.correct?'correct':'incorrect')+'"><div><strong>'+esc(daily.questions[i].title)+'</strong><span>'+(r.correct?'✓ Correct':'✕ Incorrect')+'</span></div><p><strong>Your answer:</strong> '+esc(r.selectedLabels.join(' / '))+'</p><p><strong>Correct answer:</strong> '+esc(r.answer.join(' / '))+'</p><p>'+esc(r.explanation)+'</p><button class="reject" data-social="review-round" data-round="'+i+'">Review evidence</button></article>').join('')+'</div>'+
  (ranked?'<a class="primary" href="#squads">View '+(isSandbox?'test':'squad')+' leaderboard</a>':'<p class="small-note">Only a server-confirmed score can appear on the squad leaderboard. If retry still fails, open the site in your regular browser.</p>')+'</section>'+
  (round>=0&&round<count?renderQuestion(daily.questions[round],true):'');
  return;
 }
 dailyView.innerHTML=header+gameHeader+provenance+(!signedIn?signInNotice():!profile?profileForm():'')+message(dailyError)+
 '<nav class="dispatch-rounds" aria-label="Dispatch rounds">'+daily.questions.map((q,i)=>'<button type="button" data-social="round" data-round="'+i+'" aria-pressed="'+(round===i)+'" class="'+(round===i?'active':'')+'"><span>'+ (i+1)+'</span><strong>'+esc(q.title)+'</strong><small>'+((answers[q.id]??[]).length===q.count?'Answered':'To investigate')+'</small></button>').join('')+'</nav>'+renderQuestion(daily.questions[round],false);
}
function renderQuestion(q,review){
 const selected=review?(attempt??localReview).results.find(r=>r.id===q.id)?.selected??[]:answers[q.id]??[];
 const ordered=q.kind==='ordered',valid=selected.length===q.count,amount=q.id==='amount-gap'||q.id==='incoming-total';
 const comparison=amount?'<div class="evidence-lead"><h3>Compare these '+q.records.length+' payment records</h3><p>Each has its own transaction hash. Follow the investigation instructions and compare exact payment amounts.</p></div>':'';
 return '<article class="social-panel dispatch-question case-enter" id="dispatchQuestion"><div class="question-title"><div><h2>'+esc(q.title)+'</h2><p>'+esc(q.prompt)+'</p></div><span class="question-points">100 pts</span></div>'+assistControl(q,review)+expectedBlock(q)+comparison+'<div class="dispatch-record-grid '+(amount?'amount-comparison':'')+'">'+q.records.map((r,i)=>recordBlock(r,i,amount)).join('')+'</div><div class="dispatch-answer"><div class="answer-title"><h3>'+(review?'Your answer':ordered?'Choose in order':'Choose '+q.count+(q.count===1?' answer':' answers'))+'</h3><span>'+selected.length+' / '+q.count+'</span></div><div class="answer-options">'+q.options.map(o=>{const pos=selected.indexOf(o.id),active=pos!==-1;return '<button class="answer-option '+(active?'picked':'')+'" type="button" data-social="choose" data-option="'+esc(o.id)+'" aria-pressed="'+active+'" '+(review||draftLocked?'disabled':'')+'><span class="option-check">'+(active?(ordered?pos+1:'✓'):'')+'</span>'+esc(o.label)+'</button>';}).join('')+'</div></div>'+(!review?'<div class="dispatch-actions"><button class="reject" data-social="previous" '+(round===0?'disabled':'')+'>Previous</button><div>'+ (round<daily.questions.length-1?'<button class="primary" data-social="next" '+(!valid?'disabled':'')+'>Next investigation</button>':'<button class="primary" data-social="submit" '+(!signedIn||!profile||busy||daily.questions.some(x=>(answers[x.id]??[]).length!==x.count)?'disabled':'')+'>'+(busy?'Locking answers…':draftLocked?'Retry ranked submission':(sealed?'Lock answers':'Finish test and review'))+'</button>')+'</div></div><p class="small-note">No speed bonus. Take time to verify evidence; filed results are saved until the next reset.</p>':'')+'</article>';
}
async function loadDaily(force=false){
 if(dailyLoading)return;
 if(!force&&daily&&lastDaily===today()&&!archiveDay){renderDaily();return;}
 dailyLoading=true;dailyError='';renderDaily();
 try{
  const data=await api('daily'+(archiveDay?'?day='+encodeURIComponent(archiveDay):''));syncCareer(data);
  closed=!!data.closed;practiceOnly=!!data.practiceOnly;sealed=!isSandbox&&!closed;requestedDay=data.requestedDay??today();archiveReview=data.archiveReview; if(Number.isFinite(Date.parse(data.serverTime))){serverOffset=Date.parse(data.serverTime)-Date.now();document.dispatchEvent(new CustomEvent('orbit:server-time',{detail:serverOffset}));}
  if(closed&&!data.attempt){daily=data.dispatch;attempt=null;lastDaily='';return;}
  const key=data.draftScope?'stellar-detect-dispatch-v2:'+data.draftScope:'',changed=daily?.day!==data.dispatch.day||draftKey!==key;
  if(changed){answers={};round=0;localReview=null;draftLocked=false;draftSaved=false;fieldAssist=null;assistQuestion='';}
  daily=data.dispatch;draftKey=key;signedIn=data.signedIn;profile=data.profile;lastDaily=closed?'':daily.day;fieldAssist=data.hint??null;
  if(data.attempt)acceptRanked(data.attempt);
  else {attempt=null;if(changed)restoreDraft();}
 }
 catch(e){dailyError=errorText(e);daily=null;}
 finally{dailyLoading=false;renderDaily();}
}
function boardTable(rows=leaderboard,day=boardDay){
 const ranked=[...rows].sort((a,b)=>sort==='daily'?b.dailyScore-a.dailyScore||b.totalScore-a.totalScore||a.alias.localeCompare(b.alias):b.totalScore-a.totalScore||b.dailyScore-a.dailyScore||a.alias.localeCompare(b.alias));
 let rank=0,lastScore=null;
 return '<div class="leaderboard-table-wrap"><table class="leaderboard-table"><thead><tr><th>Rank</th><th>Investigator</th><th>'+ (day&&day!==today()?'Yesterday':'Today')+'</th><th>Total</th><th>Dispatches</th><th>Accuracy</th></tr></thead><tbody>'+ranked.map((r,i)=>{const s=sort==='daily'?r.dailyScore:r.totalScore;if(s!==lastScore){rank=i+1;lastScore=s;}return '<tr class="'+(r.isMe?'my-row':'')+'"><td><span class="board-rank">'+rank+'</span></td><td><strong>'+esc(r.alias)+'</strong>'+(r.isMe?' <small>(you)</small>':'')+'</td><td>'+r.dailyScore+' pts</td><td>'+r.totalScore+' pts</td><td>'+r.dispatches+'</td><td>'+(r.dispatches?Math.round(r.correct/(r.dispatches*3)*100)+'%':'—')+'</td></tr>';}).join('')+'</tbody></table></div>';
}
function renderSquad(){
 if(view!=='squad')return;
 publishPartnerContext('squad',{loaded:!squadLoading,signedIn,profileSaved:!!profile,hasSquad:!!squad,memberCount:squad?leaderboard.length:0,optedIn:globalOptedIn,scope:boardScope});
 const header=title(isSandbox?'Test leaderboard':'Leaderboard',isSandbox?'Only your isolated test session appears here.':'Compete across the bureau or with your private squad.','<span class="dispatch-date">UTC scoring</span>');
 if(squadLoading){squadView.innerHTML=header+'<section class="social-panel loading-panel"><span class="loading-indicator"></span><h2>Opening squad records</h2></section>';return;}
 let content='';
 if(!signedIn){content=signInNotice();}
 else{
  content=profileForm();
  content+='<div class="board-scope" role="group" aria-label="Leaderboard scope"><button type="button" data-social="scope" data-scope="global" aria-pressed="'+(boardScope==='global')+'">Bureau standings</button><button type="button" data-social="scope" data-scope="squad" aria-pressed="'+(boardScope==='squad')+'">My squad</button></div>';
  if(boardScope==='global'&&profile){
   content+='<section class="social-panel board-panel"><div class="board-header"><div><h2>Bureau standings</h2><p class="small-note">No invitation required. Only investigators who opt in are listed. Current dispatch scores stay sealed until reveal.</p></div><div class="mode-control" role="group" aria-label="Leaderboard period"><button type="button" data-social="sort" data-sort="daily" aria-pressed="'+(sort==='daily')+'">'+(globalDay&&globalDay!==today()?'Yesterday':'Today')+'</button><button type="button" data-social="sort" data-sort="total" aria-pressed="'+(sort==='total')+'">All time</button></div></div>'+message(globalError)+(globalRows.length?boardTable(globalRows,globalDay):'<div class="lab-placeholder"><strong>No investigators listed yet</strong><span>Opt in to appear on the bureau leaderboard.</span></div>')+'<div class="board-actions"><button class="'+(globalOptedIn?'reject':'primary')+'" data-social="board-visibility" '+(busy?'disabled':'')+'>'+(globalOptedIn?'Hide me from bureau standings':'Join bureau standings')+'</button><button class="reject" data-social="refresh-squad">Refresh standings</button><a class="reject" href="#daily">Play Field Test</a></div><p class="small-note">'+(globalOptedIn?'You are visible using your display alias.':'You are not listed. You can still play and use private squads.')+'</p></section>';
  }
  if(boardScope==='squad'&&profile&&!squad)content+='<div class="squad-setup"><section class="social-panel"><h2>Create a squad</h2><p>Give your squad a name and share its invitation with friends.</p><form data-social-form="create" class="compact-form"><label for="squadName">Squad name</label><input id="squadName" name="name" minlength="2" maxlength="32" required placeholder="The Orbit Detectives"><button class="primary" type="submit" '+(busy?'disabled':'')+'>Create squad</button></form></section><section class="social-panel"><h2>Join a friend</h2><p>Enter your friend’s squad code to compare scores.</p><form data-social-form="join" class="compact-form"><label for="squadCode">Invitation code</label><input id="squadCode" name="code" minlength="12" maxlength="12" required placeholder="12-character code" value="'+esc(joinCode)+'" autocomplete="off" autocapitalize="characters"><button class="primary" type="submit" '+(busy?'disabled':'')+'>Join squad</button></form></section></div>';
  if(boardScope==='squad'&&profile&&squad)content+='<div class="squad-banner"><div><h2>'+esc(squad.name)+'</h2><p>'+leaderboard.length+' investigator'+(leaderboard.length===1?'':'s')+' connected</p></div><div class="invite"><span>Invitation code</span><strong>'+esc(squad.code)+'</strong><button class="reject" data-social="copy">Copy invite link</button></div></div>'+ (inviteMessage?'<p role="status" class="small-note">'+esc(inviteMessage)+'</p>':'')+'<section class="social-panel board-panel"><div class="board-header"><h2>Standings</h2><div class="mode-control" role="group" aria-label="Leaderboard period"><button type="button" data-social="sort" data-sort="daily" aria-pressed="'+(sort==='daily')+'">Today</button><button type="button" data-social="sort" data-sort="total" aria-pressed="'+(sort==='total')+'">All time</button></div></div>'+boardTable()+(leaderboard.length===1?'<p class="small-note">You’re the first investigator. Invite a friend to start competing.</p>':'')+'<div class="board-actions"><a class="primary" href="#daily">Play Field Test</a><button class="reject" data-social="refresh-squad">Refresh standings</button><button class="quiet-button" data-social="leave">Leave squad</button></div></section>';
 }
 squadView.innerHTML=header+message(squadError)+content+'<p class="small-note privacy-note">Only revealed Field Test scores count in these standings. Survey responses are never shared. The game is public; squad invitations only grant membership in that squad.</p>';
}
async function loadBureau(){
 if(!signedIn)return;try{const d=await api('public-board');globalRows=d.leaderboard;globalDay=d.boardDay;globalOptedIn=d.optedIn;globalError='';}catch(e){globalError=errorText(e);}
}
async function loadSquad(force=false){
 if(squadLoading)return;
 if(!force&&lastStatus===today()){renderSquad();return;}
 squadLoading=true;squadError='';renderSquad();
 try{const d=await api('status');syncCareer(d);signedIn=d.signedIn;profile=d.profile;squad=d.squad;leaderboard=d.leaderboard;boardDay=d.boardDay??d.day;lastStatus=d.day;await loadBureau();}
 catch(e){squadError=errorText(e);lastStatus='';}
 finally{squadLoading=false;renderSquad();}
}
function scrollQuestion(){requestAnimationFrame(()=>$('dispatchQuestion')?.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'}));}
async function mutate(path,data){
 if(busy)return;busy=true;if(view==='daily')dailyError='';else squadError='';
 const button=document.activeElement;if(button instanceof HTMLButtonElement)button.disabled=true;
 try{
  const d=await api(path,data);
  if(path==='profile'){profile=d.profile;squad=d.squad;leaderboard=d.leaderboard;editingAlias=false;aliasDraft='';syncCareer(d);feedback('Investigator profile saved.');await loadBureau();}
  else{squad=d.squad;leaderboard=d.leaderboard;inviteMessage='';lastStatus=today();feedback(squad?'Squad connection updated.':'Squad left.');}
 }catch(e){if(view==='daily')dailyError=errorText(e);else squadError=errorText(e);}
 finally{busy=false;if(view==='daily')renderDaily();else renderSquad();}
}
document.addEventListener('submit',e=>{
 const f=e.target.closest('[data-social-form]');if(!f)return;e.preventDefault();const d=Object.fromEntries(new FormData(f)),type=f.dataset.socialForm;
 if(type==='alias'){aliasDraft=d.alias;mutate('profile',d);}
 else if(type==='create')mutate('squad/create',d);
 else if(type==='join'){joinCode=d.code;mutate('squad/join',d);}
});
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-social]');if(!b||b.disabled)return;
 const action=b.dataset.social;
 if(action==='scope'){boardScope=b.dataset.scope==='squad'?'squad':'global';renderSquad();return;}
 if(action==='board-visibility'){if(busy)return;busy=true;globalError='';renderSquad();try{const d=await api('public-board/preference',{openBoard:!globalOptedIn});globalRows=d.leaderboard;globalDay=d.boardDay;globalOptedIn=d.optedIn;feedback(globalOptedIn?'Joined bureau standings.':'Hidden from bureau standings.');}catch(e){globalError=errorText(e);}finally{busy=false;renderSquad();}return;}

 if(action==='edit-alias'){editingAlias=true;aliasDraft=profile?.alias??'';renderSquad();$('squadAlias')?.focus();return;}
 if(action==='cancel-alias'){editingAlias=false;aliasDraft='';squadError='';renderSquad();return;}
 if(action==='hint'){openAssist();return;}
 if(action==='hint-close'){$('assistDialog')?.close();return;}
 if(action==='hint-confirm'){consumeAssist();return;}
 if(action==='previous-dispatch'){archiveDay=new Date(Date.parse(today()+'T00:00:00Z')-86400000).toISOString().slice(0,10);loadDaily(true);return;}
 if(action==='today-dispatch'){archiveDay='';loadDaily(true);return;}
 if(action==='retry-daily'){loadDaily(true);return;}
 if(action==='round'||action==='review-round'){round=Number(b.dataset.round);if(action==='round')persistDraft();renderDaily();scrollQuestion();return;}
 if(action==='previous'||action==='next'){round+=action==='next'?1:-1;persistDraft();renderDaily();scrollQuestion();return;}
 if(action==='choose'){
   if(draftLocked||attempt)return;
   const q=daily.questions[round],id=b.dataset.option,a=answers[q.id]??[];
   if(a.includes(id))answers[q.id]=a.filter(x=>x!==id);
   else if(q.count===1)answers[q.id]=[id];
   else if(a.length<q.count)answers[q.id]=[...a,id];
   else {feedback('Selection is full. Remove an option first.');return;}
   persistDraft();renderDaily();const el=[...dailyView.querySelectorAll('[data-option]')].find(x=>x.dataset.option===id);el?.focus({preventScroll:true});return;
 }
 if(action==='submit'||action==='retry-submit'){fileDispatch();return;}
 if(action==='sort'){sort=b.dataset.sort;renderSquad();return;}
 if(action==='refresh-squad'){loadSquad(true);return;}
 if(action==='copy'){
  const u=new URL(location.origin+'/');u.searchParams.set('squad',squad.code);u.hash='squads';
  try{await navigator.clipboard.writeText(u.href);inviteMessage='Invitation link copied. Grant site access separately.';}catch{inviteMessage='Copy the invitation code shown above to share with your friend.';}renderSquad();return;
 }
 if(action==='leave'){if(window.confirm('Leave this squad? Your own dispatch scores will be kept.'))mutate('squad/leave',{});}
});
document.addEventListener('orbit:onboarded',e=>{profile=e.detail?.profile??profile;lastStatus='';lastDaily='';if(view==='squad')loadSquad(true);else if(view==='daily')loadDaily(true);else refreshCareer();});
route();

setInterval(()=>{if(view==='daily'&&!archiveDay&&!busy&&!dailyLoading&&lastDaily&&lastDaily!==today()){if(attempt?.sealed)archiveDay=lastDaily;loadDaily(true);}if(view==='squad'&&lastStatus&&lastStatus!==today())loadSquad(true);},1000);

let xpDay=today();setInterval(()=>{if(xpDay!==today()){xpDay=today();refreshCareer();}},30000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshCareer();});
