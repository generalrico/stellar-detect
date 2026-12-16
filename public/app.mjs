import {publishPartnerContext} from './partner-context.mjs';
import {orbitFetch,gameStorage,isSandbox,freeSandbox} from './sandbox-client.mjs?v=65';
import {validateManifest,loadCase,verdict,parseAmount,formatAmount,cleanAmount,assetKey} from './engine.mjs';
import {initialProgress,availableTickets,isUnlocked,recordVerdict,restoreProgress,careerXP,rankFor,RANKS,DAILY_TICKETS} from './progress.mjs?v=63';
import {utcDay} from './game-policy.mjs';
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const short=v=>v.slice(0,10)+'…'+v.slice(-8);
const workspace=$('workspace'),nav=$('caseNav');
const chapterNames={1:'Academy',2:'Fieldwork',3:'The Nova incident'};
const modeNames={single:'Receipt audit',split:'Payment assembly',trail:'Trace reconstruction'};
let manifest,index=0,receipts=[],selected=null,loading=true,error=null,epoch=0,mode='field',gate=false,selectionHash=null;
let field=initialProgress(),preview=initialProgress(),storageKey='',storageAvailable=true;
const guestMode=()=>document.body.dataset.hostedAccount==='guest';
const guestLimit=3,guestKey='stellardetect:guest-verdicts';let guestCount=0;try{guestCount=Math.min(guestLimit,Math.max(0,Number(localStorage.getItem(guestKey)||0)||0));}catch{}
const guestLeft=()=>Math.max(0,guestLimit-guestCount);
let dispatchXP=0,account=false,fieldDay=utcDay(),fieldReady=false,filing=false,fieldFailure='',legacyCount=0;
const unlocked=(cases,i,p)=>isUnlocked(cases,i,p)||(freeSandbox&&mode==='field');
const progress=()=>mode==='field'?field:preview;
const totalXP=p=>careerXP(p.xp,mode==='field'?dispatchXP:0);
const formatXP=x=>x.toLocaleString('en-US');
const shuffled=list=>{const copy=[...list];for(let i=copy.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[copy[i],copy[j]]=[copy[j],copy[i]];}return copy;};
async function fieldApi(path='campaign',body){
 const config={cache:'no-store',credentials:'same-origin',headers:{Accept:'application/json'},signal:AbortSignal.timeout(20000)};
 if(body){config.method='POST';config.body=new URLSearchParams({payload:JSON.stringify(body)});}
 const r=await orbitFetch('/api/orbit/'+path,config);let data;try{data=await r.json();}catch{throw Error('Bureau service returned an unexpected response.');}if(!r.ok)throw Error(data.error||'Bureau service unavailable.');return data;
}
function applyField(d){if(!d.progress||!d.day)throw Error('Field record unavailable.');account=d.signedIn;fieldDay=d.day;field=d.progress;fieldReady=true;fieldFailure='';if(!account)mode='preview';}
async function syncField(){try{applyField(await fieldApi());return true;}catch(e){fieldFailure=e.message;fieldReady=false;return false;}}
function available(){return mode==='preview'&&guestMode()?guestLeft():(mode==='preview'||(freeSandbox&&fieldReady))?Infinity:fieldReady?availableTickets(field,fieldDay):0;}
function announce(text){$('announcer').textContent=text;}
function refreshStats(reason=''){
 const p=progress(),xp=totalXP(p),r=rankFor(xp),total=manifest.cases.length,closed=Object.keys(p.records).length,correct=Object.values(p.records).filter(x=>x.correct).length,tickets=available();
 const career=rankFor(careerXP(field.xp,dispatchXP));publishPartnerContext('account',{ready:fieldReady&&account,previewRank:rankFor(preview.xp).current.name,previewXP:preview.xp,previewReviewed:Object.keys(preview.records).length,rank:career.current.name,xp:careerXP(field.xp,dispatchXP),next:career.next?.name??null,remaining:career.next?career.next.min-careerXP(field.xp,dispatchXP):0,tickets:tickets===Infinity?0:tickets,unlimited:tickets===Infinity,test:isSandbox,mode,reviewed:Object.keys(field.records).length,total,streak:field.streak});
 $('hudBadge').className='rank-emblem badge-'+RANKS.indexOf(r.current);
 $('rank').textContent=r.current.name;$('rankInsignia').textContent=r.current.insignia;$('rankNote').textContent=r.next?formatXP(r.next.min-xp)+' XP to '+r.next.name:'Highest rank achieved';
 $('xp').textContent=formatXP(xp)+' XP';$('streak').textContent=p.streak;$('streakNote').textContent='Best: '+p.best;
 $('caseRecord').textContent=closed+' of '+total+' reviewed';$('mobileCaseRecord').textContent=closed+'/'+total+' reviewed';$('campaignMeter').innerHTML=manifest.cases.map((c,i)=>'<span class="campaign-segment '+(p.records[c.id]?'completed':i===index?'current':'')+'"></span>').join('');$('accuracy').textContent=closed?Math.round(correct/closed*100)+'%':'—';$('accuracyNote').textContent=closed?correct+' correct / '+closed:'No verdicts';
 const pct=r.next?Math.max(0,Math.min(100,100*(xp-r.current.min)/(r.next.min-r.current.min))):100;
 $('progressFill').style.transform='scaleX('+pct/100+')';document.querySelector('.progress-track').setAttribute('aria-valuenow',String(Math.round(pct)));
 $('tickets').textContent=tickets===Infinity?'∞':tickets;$('ticketLabel').textContent=tickets===Infinity?(mode==='preview'?' preview verdicts':' test verdicts'):' of '+DAILY_TICKETS+' available';
 $('ticketPips').innerHTML=Array.from({length:DAILY_TICKETS},(_,i)=>'<span class="ticket '+(tickets===Infinity||i<tickets?'available':'used')+'"></span>').join('');
 $('passDate').textContent=mode==='preview'?'Preview':fieldDay+' UTC';
 $('pass').querySelector('.countdown-line').hidden=tickets===Infinity||guestMode();
 $('passNote').textContent=guestMode()?'Guest trial · '+guestLeft()+' of 3 practice verdicts left. Sign in to keep playing.':tickets===Infinity?(mode==='preview'?'No daily limit. Separate preview record.':'No daily limit for this test record.'):!fieldReady?'Bureau service unavailable.':tickets?'Renews at midnight UTC. Archive review is free.':'Pass spent. Next pass at midnight UTC.';
 $('modeDescription').textContent=mode==='preview'?(guestMode()?'Guest practice · '+guestLeft()+' verdicts remaining.':'Unlimited practice · separate from ranked account XP.'):fieldReady?(isSandbox?'Isolated test record · no live account XP or tickets affected.':'Account record · tickets, XP and verdicts verified by Bureau Control.'):'Bureau Control could not load. No ticket or XP will be changed.';
 if(legacyCount&&mode==='field'&&!Object.keys(field.records).length)$('modeDescription').insertAdjacentHTML('beforeend',' Your previous device record is preserved under Campaign preview.');
 if(!account){$('modeDescription').insertAdjacentHTML('beforeend',' <a href="/signin-with-chatgpt?return_to=%2F" target="_top">Sign in to use field passes.</a>');}
 if(fieldFailure)$('modeDescription').insertAdjacentHTML('beforeend',' <button type="button" class="reject" id="retryField">Reconnect to bureau</button>');
 $('retryField')?.addEventListener('click',async()=>{if(await syncField()){mode=account?'field':'preview';openCase(firstUnreviewed());}else refreshStats();});
 document.querySelectorAll('[data-mode]').forEach(b=>(b.setAttribute('aria-pressed',String(b.dataset.mode===mode)),b.disabled=filing||(b.dataset.mode==='field'&&(!account||!fieldReady))));
 $('resetPreview').hidden=mode!=='preview'||guestMode();
 if(guestMode())document.dispatchEvent(new CustomEvent('orbit:guest-limit',{detail:{remaining:guestLeft()}}));
 renderCareer();
 if(reason==='verdict'){
  for(const el of [$('xp'),$('rank'),$('streak'),$('ticketPips')]){el.classList.remove('ticket-change');void el.offsetWidth;el.classList.add('ticket-change');}
 }
}
let careerName='';
document.addEventListener('orbit:profile',e=>{careerName=e.detail||'';if($('recordAlias'))$('recordAlias').textContent=careerName||'Current field rank';});
document.addEventListener('orbit:career-xp',e=>{const n=Number(e.detail);if(!Number.isSafeInteger(n)||n<0)return;dispatchXP=n;if(manifest)refreshStats();});
document.addEventListener('orbit:operation-completed',()=>{if(manifest)renderCareer();});
function renderCareer(){
 const p=field,xp=careerXP(p.xp,dispatchXP),r=rankFor(xp),ri=RANKS.indexOf(r.current),done=Object.values(p.records),correct=done.filter(x=>x.correct).length;
 const pct=r.next?Math.round(100*(xp-r.current.min)/(r.next.min-r.current.min)):100;
 const emblem=i=>'<span class="rank-emblem badge-'+i+'" aria-hidden="true"><span class="rank-insignia">'+RANKS[i].insignia+'</span></span>';
 $('careerRecord').innerHTML='<section class="record-hero"><div class="record-credential">'+emblem(ri)+'<div><span class="small-note" id="recordAlias">Current field rank</span><h2>'+esc(r.current.name)+'</h2><strong class="record-xp">'+formatXP(xp)+' XP</strong><span class="small-note">'+formatXP(p.xp)+' campaign · '+formatXP(dispatchXP)+' dispatch</span></div></div><div class="promotion"><span class="small-note">'+(r.next?'Next promotion':'Maximum rank')+'</span><div class="promotion-next">'+(r.next?emblem(ri+1):'')+'<div><h3>'+esc(r.next?.name??r.current.name)+'</h3><strong>'+(r.next?formatXP(r.next.min-xp)+' XP to unlock':'All ranks earned')+'</strong></div></div><div class="record-progress" role="progressbar" aria-label="Promotion progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+pct+'"><span style="width:'+pct+'%"></span></div><div class="record-progress-label"><span>'+formatXP(xp)+' XP</span><span>'+formatXP(r.next?r.next.min:xp)+' XP</span></div></div></section><div class="record-stats"><article><span>Cases reviewed</span><strong>'+done.length+' / '+manifest.cases.length+'</strong></article><article><span>Accuracy</span><strong>'+(done.length?Math.round(correct/done.length*100)+'%':'—')+'</strong></article><article><span>Current streak</span><strong>'+p.streak+'</strong><small>Best '+p.best+'</small></article><article><span>Field passes</span><strong>'+(fieldReady&&account?(freeSandbox?'∞':availableTickets(p,fieldDay)+' / '+DAILY_TICKETS):'Sign in')+'</strong><small>Refills in <b data-countdown="utc">—</b></small></article></div><section class="social-panel rank-track-panel"><h2>Rank progression</h2><div class="rank-track">'+RANKS.map((rank,i)=>'<article class="rank-stage '+(i===ri?'current':i>ri?'locked':'earned')+'">'+emblem(i)+'<h3>'+esc(rank.name)+'</h3><span>'+formatXP(rank.min)+' XP</span><strong>'+(i===ri?'Current rank':i>ri?'Locked':'Earned')+'</strong></article>').join('')+'</div></section><section class="social-panel record-cases"><h2>Campaign record</h2><div class="record-case-list">'+manifest.cases.map((c,i)=>'<div><span>'+String(i+1).padStart(2,'0')+'</span><strong>'+esc(c.title)+'</strong><span class="'+(p.records[c.id]?.correct?'case-passed':'')+'">'+(p.records[c.id]?(p.records[c.id].correct?'Solved':'Reviewed')+' · '+p.records[c.id].award+' XP':unlocked(manifest.cases,i,p)?'Available':'Locked')+'</span></div>').join('')+'</div><p class="small-note">Campaign and revealed dispatch XP are verified and saved to your account. Preview, lab and special-operation practice medals do not earn career XP.</p></section>';
 if(careerName)$('recordAlias').textContent=careerName;
 try{const score=Number(gameStorage.getItem('stellar-detect-operation:operation-blackout-v1:best')||0);if([250,275,300].includes(score))$('careerRecord').insertAdjacentHTML('beforeend','<section class="social-panel operation-achievement"><span class="op-achievement-medal" aria-hidden="true">✓</span><div><h2>Operation Blackout completed</h2><p>Best operation score: <strong>'+score+' / 300</strong> · Practice medal</p></div><a class="reject" href="#operations">Replay operation</a></section>');}catch{}
}
function renderNav(reason=''){
 const p=progress();let last=0;
 nav.innerHTML=manifest.cases.map((c,i)=>{
  const header=c.chapter!==last?'<p class="chapter-label">'+esc('Chapter '+c.chapter+': '+(chapterNames[c.chapter]??'Case files'))+'</p>':'';last=c.chapter;
  const availableCase=unlocked(manifest.cases,i,p),record=p.records[c.id],newlyAvailable=reason==='verdict'&&index+1===i&&availableCase&&!record;
  return header+'<button type="button" class="case-link '+(i===index?'active ':'')+(!availableCase?'locked ':'')+(newlyAvailable?'nav-reveal ':'')+(record?.correct?'solved':'')+'" data-case="'+i+'" '+(!availableCase?'disabled':'')+' aria-current="'+(i===index?'step':'false')+'"><span class="case-num">'+(i+1)+'</span><span class="case-name"><span class="name">'+esc(c.title)+'</span><span class="category">'+esc(c.category)+'</span></span><span class="completion" aria-label="'+(record?(record.correct?'Correct':'Reviewed'):availableCase?'Available':'Locked')+'">'+(record?(record.correct?'✓':'–'):availableCase?'':'<span class="lock-mark" aria-hidden="true"></span>')+'</span></button>';
 }).join('');
}
function label(hash){return 'Receipt '+String.fromCharCode(65+receipts.findIndex(r=>r.hash===hash));}
function address(value,name){
 return '<div class="field"><span>'+esc(name)+'</span><details class="address"><summary class="address-summary" title="Expand full '+esc(name.toLowerCase())+'">'+esc(short(value))+'</summary><span class="address-full">'+esc(value)+'</span></details></div>';
}
function renderReceipt(r,i,c,done,reason){
 const pos=selected?.indexOf(r.hash)??-1,chosen=pos!==-1,found=done?.findings.find(v=>v.hash===r.hash),used=c.usedHashes.includes(r.hash);
 return '<article class="receipt '+(chosen?'selected ':'')+(found?(found.included?'good ':'bad '):'')+(reason==='selection'&&selectionHash===r.hash?'selection-enter':'')+'">'+
 '<div class="receipt-top"><b>Receipt '+String.fromCharCode(65+i)+'</b><span>Confirmed</span></div>'+
 '<div><span class="receipt-label">Recorded amount</span><div class="amount">'+esc(cleanAmount(r.amount))+'<small>'+esc(r.asset)+'</small></div></div>'+
 (r.issuer?address(r.issuer,'Asset issuer'):'<div class="field"><span>Asset identity</span><strong>Native XLM</strong></div>')+
 '<div class="field"><span>Memo</span><strong>'+esc(r.memo)+'</strong></div>'+
 (c.mode==='trail'?address(r.from,'Sender'):'')+address(r.to,'Recipient')+
 '<p class="receipt-meta">Ledger '+esc(r.ledger)+'</p>'+
 '<details class="source-detail"><summary>Inspect on-chain record</summary><dl><dt>Hash</dt><dd>'+esc(r.hash)+'</dd><dt>Ledger time (UTC)</dt><dd>'+esc(new Date(r.createdAt).toISOString().replace("T"," ").slice(0,19))+'</dd><dt>Sender</dt><dd>'+esc(r.from)+'</dd></dl><a href="'+esc('https://stellar.expert/explorer/testnet/tx/'+r.hash)+'" target="_blank" rel="noopener noreferrer">Explore transaction</a><a href="'+esc(r.url)+'" target="_blank" rel="noopener noreferrer">Horizon transaction JSON</a><a href="'+esc(r.url+'/operations')+'" target="_blank" rel="noopener noreferrer">Payment operation JSON</a></details>'+
 (used?'<span class="redeemed">Previously redeemed in the fictional merchant log</span>':'')+
 (found?'<div class="finding">'+esc(found.explanation)+'</div>':'')+
 '<button type="button" data-receipt="'+esc(r.hash)+'" aria-pressed="'+chosen+'" '+(done?'disabled':'')+'>'+(chosen?(c.mode==='trail'?'Remove hop '+(pos+1):'Selected ✓'):(c.mode==='trail'?'Add to trail':c.mode==='split'?'Add installment':'Select receipt'))+'</button></article>';
}
function selectedBoard(c){
 if(c.mode==='single')return '';
 const count=c.count,chosen=(selected??[]).map(h=>receipts.find(r=>r.hash===h)).filter(Boolean);
 let detail='';
 if(c.mode==='split'){
  if(!chosen.length)detail='Select '+count+' installments to reconstruct the total.';
  else if(chosen.some(r=>assetKey(r)!==assetKey(chosen[0])))detail='These assets have different identities and cannot be combined.';
  else detail='Combined: '+formatAmount(chosen.reduce((n,r)=>n+parseAmount(r.amount),0n))+' '+chosen[0].asset+'. Target: '+c.expected.amount+' '+c.expected.asset+'.';
 }else detail='Follow the sender and recipient addresses in ledger order.';
 return '<div class="assembly"><div class="assembly-head"><h3>'+(c.mode==='trail'?'Reconstructed trail':'Payment assembly')+'</h3><span>'+chosen.length+' of '+count+' selected</span></div><p>'+esc(detail)+'</p><div class="slots">'+Array.from({length:count},(_,i)=>'<div class="slot '+(chosen[i]?'filled':'')+'"><span>'+(c.mode==='trail'?'Hop ':'Installment ')+(i+1)+'</span><strong>'+(chosen[i]?esc(label(chosen[i].hash)):'Choose evidence')+'</strong>'+(chosen[i]&&c.mode==='trail'?'<small>'+esc(short(chosen[i].from))+' to '+esc(short(chosen[i].to))+'</small>':'')+'</div>').join('')+'</div></div>';
}
const instructions=c=>c.mode==='trail'?'Reconstruct '+c.count+' chronologically ordered transfers. The recipient of the first must be the sender of the next.':c.mode==='split'?'Assemble '+c.count+' eligible installments that total the invoice amount.':'Choose the receipt that satisfies the invoice, or reject all the claims.';
function renderResult(c,p,record,result,reason){
 const closed=Object.keys(p.records).length===manifest.cases.length,correct=result.correct;
 const solution=result.answer.length?result.answer.map(label).join(c.mode==='trail'?' followed by ':' + '):'Reject all receipts';
 const priorXP=manifest.cases.slice(0,index).reduce((sum,item)=>sum+(p.records[item.id]?.award??0),0);
 const extra=mode==='field'?dispatchXP:0;const oldRank=rankFor(careerXP(priorXP,extra)).current.name,newRank=rankFor(careerXP(priorXP+record.award,extra)).current.name;
 const next=manifest.cases[index+1],chapterClear=next&&next.chapter!==c.chapter;
 const achievements=(oldRank!==newRank?'<div class="clearance"><span class="clearance-mark" aria-hidden="true">R</span><div><b>Rank promotion</b><strong>'+esc(newRank)+'</strong></div></div>':'')+(chapterClear?'<div class="clearance"><span class="clearance-mark" aria-hidden="true">'+next.chapter+'</span><div><b>Chapter cleared</b><strong>'+esc(chapterNames[next.chapter])+' available</strong></div></div>':'');
 return '<section class="result '+(correct?'':'incorrect ')+(reason==='verdict'?'result-enter':'')+'" id="result" tabindex="-1" aria-label="Case verdict"><div class="result-head"><div class="verdict-heading"><div class="verdict-medal" aria-hidden="true">'+(correct?'✓':'–')+'</div><div><span class="verdict-stamp">'+(correct?'Verified resolution':'Reviewed investigation')+'</span><h2 class="result-title">'+(correct?'Case solved.':'Case reviewed.')+'</h2></div></div><div class="earned"><strong>+'+record.award+' XP</strong><span>'+(record.bonus?'Includes '+record.bonus+' streak bonus':correct?'Experience awarded':'Learning experience')+'</span></div></div>'+
 '<p><b>Verified solution:</b> '+esc(solution)+'.</p><p>'+(c.mode==='trail'?'The ledger confirms a chronological account path, not a claim that specific tokens moved between those accounts.':c.mode==='split'?'The valid installments must share the stated destination, memo and asset identity, and add up to the exact amount.':'A confirmed payment must also satisfy the scenario requirements. See each receipt’s finding below.')+'</p>'+
 (achievements?'<div class="achievement-row">'+achievements+'</div>':'')+
 (closed?'<div class="campaign-end"><h3>Campaign completed</h3><p>All '+manifest.cases.length+' assignments reviewed. '+p.best+' is your best accuracy streak.</p></div>':'<div class="case-end-actions"><p>'+(!correct?'Your accuracy streak starts again with the next correct verdict.':record.streak>1?'Accuracy streak: '+record.streak+' consecutive correct verdicts.':'Your investigation record has been updated.')+'</p><button class="primary" type="button" data-action="next">Open next assignment</button></div>')+'</section>';
}
function render(reason=''){
 if(!manifest)return;renderNav(reason);refreshStats(reason);
 const c=manifest.cases[index],p=progress(),record=p.records[c.id],e=c.expected;publishPartnerContext('campaign',{caseId:c.id,title:c.title,kind:c.mode,count:c.count??1,reviewed:!!record,caseIndex:index+1,caseTotal:manifest.cases.length});$('chapterTitle').textContent='Chapter '+c.chapter+': '+(chapterNames[c.chapter]??'Case files');
 const briefing='<article class="dossier '+(reason==='case'?'case-enter':'')+'"><div class="case-brief"><h2 class="case-heading">'+esc(c.title)+'</h2><p class="case-meta">Case '+(index+1)+' of '+manifest.cases.length+'. '+esc(c.difficulty)+' / '+esc(modeNames[c.mode])+' / <span class="reward">+'+c.xp+' XP</span></p><p class="story">'+esc(c.story)+'</p><p class="task-line">'+esc(instructions(c))+'</p></div>'+
 '<aside class="invoice"><h3>'+(c.mode==='trail'?'Route intelligence':'Merchant invoice')+'</h3><span class="invoice-note">Fictional scenario record</span><div class="invoice-amount">'+esc(e.amount)+'<small>'+esc(e.asset)+'</small></div><div class="facts"><div class="field"><span>Order memo</span><strong>'+esc(e.memo)+'</strong></div>'+
 (e.issuer?address(e.issuer,'Authorized issuer'):'')+(e.from?address(e.from,'Starting sender'):'')+address(e.to,'Expected recipient: '+c.shop)+'</div></aside></article>';
 let html='';
 if(gate&&guestMode())html='<section class="shift-closed case-enter"><div class="gate-symbol" aria-hidden="true">✓</div><h2>Guest trial complete</h2><p>Create a verified investigator account to continue the campaign, earn real career XP and enter the daily dispatch. You can still review your completed practice cases.</p><div class="gate-actions"><a class="primary" href="/auth?mode=register">Create account</a><a class="reject" href="/auth">Sign in</a></div></section>';
 else if(gate)html='<section class="shift-closed case-enter"><div class="gate-symbol" aria-hidden="true">✓</div><h2>Field shift complete.</h2><p>Your field tickets are unavailable. The next pass arrives at midnight UTC. Completed case files remain available; reconnect if the bureau is offline.</p><div class="gate-actions"><button type="button" class="reject" data-action="retry">Check field pass</button><button type="button" class="primary" data-action="preview">Open campaign preview</button></div><small>Preview has a separate score and does not spend field tickets.</small></section>';
 else if(loading)html='<section class="loading-panel" role="status"><span class="loading-indicator" aria-hidden="true"></span><h2>Checking the ledger</h2><p>Retrieving verified Stellar testnet payments.</p></section>';
 else if(error)html='<section class="loading-panel"><h2>Evidence unavailable</h2><p class="error-message">'+esc(error)+'</p><p>No testnet records were substituted, and no ticket was spent.</p><button type="button" class="primary" data-action="retry">Retry evidence lookup</button></section>';
 else{
  const result=record?verdict(receipts,c,record.selected):null,ready=selected!==null&&(c.mode==='single'||selected.length===c.count);
  html=(record?renderResult(c,p,record,result,reason):'')+'<section class="evidence '+(reason==='case'?'case-enter':'')+'"><div class="evidence-header"><h2>Evidence ledger</h2><span class="status">'+receipts.length+' verified on testnet</span></div>'+selectedBoard(c)+'<div class="receipt-grid">'+receipts.map((r,i)=>renderReceipt(r,i,c,result,reason)).join('')+'</div>';
  if(!record)html+='<div class="actions"><p class="action-info">'+(selected===null?'Choose evidence to file a verdict.':selected.length===0?'No valid receipt selected.':'Selected '+selected.length+' '+(selected.length===1?'record':'records')+'.')+'</p>'+
  (c.mode==='single'?'<button type="button" class="reject '+(selected?.length===0?'selected':'')+'" data-action="none" aria-pressed="'+(selected?.length===0)+'">Reject all receipts</button>':'<button type="button" class="reject" data-action="clear">Clear selection</button>')+
  '<button type="button" class="primary" data-action="submit" '+(!ready||filing?'disabled':'')+'>'+(filing?'Filing…':'File verdict')+(mode==='field'?' (1 ticket)':'')+'</button></div>';
  html+='</section>';
 }
 workspace.innerHTML=briefing+html;workspace.setAttribute('aria-busy',String(loading&&!gate));
}
function firstUnreviewed(){const i=manifest.cases.findIndex(c=>!progress().records[c.id]);return i===-1?manifest.cases.length-1:i;}
async function openCase(i){
 if(filing||!manifest?.cases[i]||!unlocked(manifest.cases,i,progress()))return;
 const task=++epoch,c=manifest.cases[i];index=i;selected=progress().records[c.id]?.selected??null;receipts=[];error=null;selectionHash=null;
 gate=!progress().records[c.id]&&available()<=0;loading=!gate;render('case');
 announce(gate?'Field pass spent.':'Opening '+c.title+'.');
 if(gate)return;
 try{const live=await loadCase(c);if(task!==epoch)return;receipts=shuffled(live);}
 catch(e){if(task!==epoch)return;error=e.message||'Network unavailable.';}
 finally{if(task===epoch){loading=false;render('case');announce(error?'Evidence unavailable.':receipts.length+' verified records ready.');}}
}
function switchMode(newMode){if(filing||!manifest||mode===newMode||(newMode==='field'&&(!account||!fieldReady)))return;mode=newMode;openCase(firstUnreviewed());}
const smallScreen=matchMedia('(max-width:1000px)');
function adaptNav(){ $('casebook').open=!smallScreen.matches; }
adaptNav();smallScreen.addEventListener?.('change',adaptNav);
const stationLinks=[...document.querySelectorAll('.station-link')];
function activateStation(hash){stationLinks.forEach(link=>{if(link.getAttribute('href')===hash)link.setAttribute('aria-current','location');else link.removeAttribute('aria-current');});}
stationLinks.forEach(link=>link.addEventListener('click',()=>activateStation(link.getAttribute('href'))));
nav.addEventListener('click',e=>{const b=e.target.closest('[data-case]');if(b&&!b.disabled){document.dispatchEvent(new CustomEvent('orbit:view',{detail:'campaign'}));if(smallScreen.matches){$('casebook').open=false;workspace.scrollIntoView({block:'start'});}activateStation('#workspace');openCase(Number(b.dataset.case));}});
document.querySelectorAll('[data-mode]').forEach(b=>b.addEventListener('click',()=>switchMode(b.dataset.mode)));
workspace.addEventListener('click',async e=>{
 if(!manifest||filing)return;const b=e.target.closest('[data-receipt]'),a=e.target.closest('[data-action]'),c=manifest.cases[index],p=progress();
 if(b&&!loading&&!error&&!gate&&!p.records[c.id]){
  const h=b.dataset.receipt;
  if(c.mode==='single')selected=[h];else{selected=selected??[];if(selected.includes(h))selected=selected.filter(x=>x!==h);else if(selected.length<c.count)selected=[...selected,h];else {announce('Selection is full. Remove an earlier record to change it.');return;}}
  selectionHash=h;render('selection');workspace.querySelector('[data-receipt="'+h+'"]')?.focus({preventScroll:true});announce(selected.length+' evidence records selected.');return;
 }
 if(!a)return;
 switch(a.dataset.action){
  case 'retry':if(mode==='field')await syncField();openCase(index);break;
  case 'preview':switchMode('preview');break;
  case 'next':openCase(firstUnreviewed());workspace.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});break;
  case 'clear':if(!p.records[c.id]){selected=null;render();announce('Selection cleared.');}break;
  case 'none':if(!p.records[c.id]){selected=[];render();announce('Reject all receipts selected.');}break;
  case 'submit':
   if(!loading&&!error&&!gate&&selected!==null&&!p.records[c.id]&&(c.mode==='single'||selected.length===c.count)){
    try{
     if(mode==='field'){
      filing=true;render();a.disabled=true;announce('Filing verdict with Bureau Control…');
      try{applyField(await fieldApi('campaign/submit',{day:fieldDay,caseId:c.id,selected:[...selected]}));}
      catch(err){await syncField();if(!field.records[c.id])throw err;}
      selected=field.records[c.id].selected;
     }else{if(guestMode()&&guestLeft()<=0){gate=true;render();return;}const v=verdict(receipts,c,selected);preview=recordVerdict(p,c,{...v,selected},'preview',utcDay());if(guestMode()){guestCount++;try{localStorage.setItem(guestKey,String(guestCount));gameStorage.setItem(storageKey,JSON.stringify(preview));}catch{}}}
     filing=false;render('verdict');$('result')?.focus({preventScroll:true});$('result')?.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});const record=progress().records[c.id];announce((record.correct?'Case solved.':'Case reviewed.')+' '+record.award+' XP awarded.');
    }catch(err){filing=false;render();announce(err.message);workspace.insertAdjacentHTML('beforeend','<p class="error-message" role="alert">'+esc(err.message)+'</p>');}
   }break;
 }
});
$('resetPreview').addEventListener('click',()=>{if(mode==='preview'){preview=initialProgress();openCase(0);}});
$('helpToggle').addEventListener('click',()=>{document.dispatchEvent(new CustomEvent('orbit:view',{detail:'campaign'}));const h=$('help');h.hidden=!h.hidden;$('helpToggle').setAttribute('aria-expanded',String(!h.hidden));if(!h.hidden)h.scrollIntoView({block:'start'});});
async function boot(){
 try{const r=await fetch('/cases.json',{cache:'no-store'});if(!r.ok)throw Error('Case manifest unavailable.');
 manifest=validateManifest(await r.json());storageKey='stellar-detect:'+manifest.campaignId+':'+manifest.generatedAt;
 try{preview=restoreProgress(gameStorage.getItem(storageKey),manifest.cases);legacyCount=Object.keys(preview.records).length;}catch{storageAvailable=false;preview=initialProgress();}
 // Device history remains available in practice; it cannot mint authoritative XP.
 if(!await syncField()){mode='preview';field=initialProgress();}
 if(account&&Object.keys(preview.records).length&&!Object.keys(field.records).length)announce('Legacy device progress is preserved in Campaign preview. New field XP belongs to your account.');
 openCase(firstUnreviewed());}
 catch(e){workspace.setAttribute('aria-busy','false');workspace.innerHTML='<section class="loading-panel"><h2>Unable to open the campaign</h2><p class="error-message">'+esc(e.message)+'</p><button type="button" id="retryManifest" class="primary">Retry</button></section>';$('retryManifest').addEventListener('click',boot);}
}
boot();
setInterval(async()=>{if(!manifest||filing||!account||fieldDay===utcDay())return;if(await syncField()){if(mode==='field')openCase(index);else refreshStats();}},15000);
document.addEventListener('orbit:route',async e=>{if(!manifest||filing||!account||!['campaign','career'].includes(e.detail))return;if(await syncField()){if(mode==='field'&&e.detail==='campaign')openCase(index);else refreshStats();}});
