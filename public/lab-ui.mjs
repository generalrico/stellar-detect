import {publishPartnerContext} from './partner-context.mjs';
import {orbitFetch,gameStorage,isSandbox,freeSandbox} from './sandbox-client.mjs?v=65';
import {cleanAmount} from './engine.mjs';
const $=id=>document.getElementById(id),esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const short=v=>v.slice(0,13)+'…'+v.slice(-8);
const phases=['funding','accounts','payment-1','payment-2','payment-3','payment-4','verifying','ready'];
const labels=['Funding a temporary testnet account','Creating two recipient accounts','Sending payment 1 of 4','Sending payment 2 of 4','Sending payment 3 of 4','Sending payment 4 of 4','Verifying every confirmed payment','All four payments verified'];
let run=null,selected=[],busy=false,polling=false,pollTimer=null,runId='',tour=-1,opened=false;
const localKey='stellar-detect-lab-run-v1';
function saveId(id){try{gameStorage.setItem(localKey,id);}catch{}}
function restoreId(){try{return gameStorage.getItem(localKey)||'';}catch{return '';}}
async function api(path,body,timeout=120000){
 const config={credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(timeout),headers:{Accept:'application/json'}};
 if(body!==undefined){config.method='POST';config.body=new URLSearchParams({payload:JSON.stringify(body)});}
 const r=await orbitFetch('/api/orbit/'+path,config);let d;try{d=await r.json();}catch{throw Error('The lab could not reach the shared service.');}
 if(!r.ok){const e=Error(d.error||'Lab request failed.');e.status=r.status;throw e;}return d;
}
const status=(heading,message='',phase='')=>{
 const el=$('labStatus');el.hidden=false;
 const i=phases.indexOf(phase);
 el.innerHTML='<strong>'+esc(heading)+'</strong>'+(i>=0?'<progress max="8" value="'+(i+1)+'" aria-label="Generation progress"></progress>':'')+(message?'<p>'+esc(message)+'</p>':'');
};
function resetCase(){
 run=null;selected=[];publishPartnerContext('lab',{loaded:false,scenario:null,title:null});$('labCase').innerHTML='<div class="lab-placeholder"><span class="nav-icon icon-target"></span><strong>Awaiting confirmed payments</strong><span>New blockchain evidence will appear here.</span></div>';$('labAnswer').textContent='';$('labResult').textContent='';$('labFile').disabled=true;
}
function setBusy(value){busy=value;$('labStart').disabled=value;$('labStart').textContent=value?(isSandbox?'Loading verified practice case…':'Generating testnet case…'):(isSandbox?'Open practice case':'Generate fresh case');document.querySelectorAll('[name=labScenario]').forEach(x=>x.disabled=value);}
function renderCase(){
 const c=run.case;if(!c)return;
 const label=h=>'Record '+String.fromCharCode(65+c.receipts.findIndex(r=>r.hash===h));
 $('labCase').innerHTML='<div class="lab-case-title"><h2>'+esc(c.title)+'</h2><p>'+esc(c.story)+'</p></div><aside class="dispatch-invoice"><h3>Fictional merchant invoice</h3><dl class="dispatch-facts"><dt>Required amount</dt><dd>'+esc(c.expected.amount)+' XLM</dd><dt>Memo</dt><dd>'+esc(c.expected.memo)+'</dd><dt>Recipient</dt><dd style="overflow-wrap:anywhere">'+esc(c.expected.to)+'</dd>'+(c.usedHashes.length?'<dt>Already redeemed</dt><dd>'+c.usedHashes.map(h=>esc(label(h))+' · '+esc(short(h))).join(', ')+'</dd>':'')+'</dl></aside><p class="small-note">'+c.receipts.length+' original testnet payments verified '+esc(c.verifiedAt.replace('T',' ').slice(0,19))+' UTC. '+(c.sandbox?'Reused verified practice records; no new transaction created.':'<a href="https://stellar.expert/explorer/testnet/tx/'+esc(c.setupHash)+'" target="_blank" rel="noopener noreferrer">View account setup transaction</a>.')+'</p><div class="dispatch-record-grid">'+c.receipts.map((r,i)=>'<article class="dispatch-record '+(selected.includes(r.hash)?'lab-picked':'')+'"><div class="dispatch-record-top"><strong>Record '+String.fromCharCode(65+i)+'</strong><span>Confirmed</span></div><div class="dispatch-amount">'+esc(cleanAmount(r.amount))+' <small>XLM</small></div><dl class="dispatch-facts"><dt>Memo</dt><dd>'+esc(r.memo)+'</dd><dt>Recipient</dt><dd style="overflow-wrap:anywhere">'+esc(r.to)+'</dd><dt>Ledger</dt><dd>'+r.ledger+'</dd><dt>Hash</dt><dd title="'+esc(r.hash)+'">'+esc(short(r.hash))+'</dd></dl><details class="source-detail"><summary>Full blockchain record</summary><dl><dt>Hash</dt><dd>'+esc(r.hash)+'</dd><dt>Sender</dt><dd>'+esc(r.from)+'</dd><dt>Time</dt><dd>'+esc(r.createdAt)+'</dd></dl><a href="https://stellar.expert/explorer/testnet/tx/'+esc(r.hash)+'" target="_blank" rel="noopener noreferrer">Open Stellar explorer ↗</a><a href="'+esc(r.url)+'" target="_blank" rel="noopener noreferrer">Horizon transaction JSON ↗</a><a href="'+esc(r.url+'/operations')+'" target="_blank" rel="noopener noreferrer">Payment operation JSON ↗</a></details><button type="button" class="lab-pick" data-lab-hash="'+esc(r.hash)+'" aria-pressed="'+selected.includes(r.hash)+'" '+(run.result?'disabled':'')+'>'+(selected.includes(r.hash)?'✓ Evidence selected':'Select this record')+'</button></article>').join('')+'</div>';
 $('labInstruction').textContent='Select exactly '+c.count+' payment record'+(c.count===1?'':'s')+' that satisfies the invoice. This practice verdict does not affect XP or rankings.';
 $('labAnswer').innerHTML='<p><strong>'+selected.length+' / '+c.count+'</strong> evidence selected'+(selected.length?' · '+selected.map(label).join(', '):'')+'</p>';
 $('labFile').disabled=!!run.result||selected.length!==c.count;
 if(run.result){
  const r=run.result;$('labFile').textContent='Verdict filed';
  $('labResult').innerHTML='<div class="lab-verdict-summary '+(r.correct?'':'incorrect')+'"><h3>'+(r.correct?'Case solved.':'Case reviewed.')+'</h3><p>Correct evidence: '+r.answer.map(label).join(', ')+'</p>'+r.findings.map(f=>'<article class="'+(f.included?'good':'')+'"><strong>'+label(f.hash)+(f.included?' · Valid evidence':' · Excluded')+'</strong><p>'+esc(f.explanation)+'</p></article>').join('')+'<p class="small-note">This conclusion was computed from the verified transactions and simulated invoice. The fictional merchant log is not part of Stellar.</p></div>';
 }else{$('labFile').textContent='File verdict';$('labResult').textContent='';}
}
function apply(data){
 run=data;const stage=data.phase;publishPartnerContext('lab',{loaded:true,phase:stage,scenario:data.case?.scenario??null,title:data.case?.title??null});
 if(stage==='ready'){setBusy(false);selected=data.result?.selected??[];status(isSandbox?'Practice case ready':'Fresh case verified',isSandbox?'Original, previously verified records; no new payments were sent.':'All four transactions were confirmed and re-read from Horizon.','ready');renderCase();return true;}
 if(stage==='failed'){setBusy(false);status('Generation stopped',data.error);return true;}
 setBusy(true);status(labels[phases.indexOf(stage)]||'Preparing case','The live ledger may take a minute. Do not close this page during generation.',stage);return false;
}
async function poll(id){
 if(polling)return;polling=true;
 try{const d=await api('lab/status?id='+encodeURIComponent(id),undefined,12000);if(id===runId&&apply(d)){clearInterval(pollTimer);pollTimer=null;}}
 catch(e){if(e.status===401){clearInterval(pollTimer);pollTimer=null;setBusy(false);status('Sign-in required','Sign in to your site account. No wallet is needed.');}}
 finally{polling=false;}
}
$('labStart').addEventListener('click',async()=>{
 if(busy)return;
 if(pollTimer)clearInterval(pollTimer);
 resetCase();setBusy(true);runId=crypto.randomUUID();saveId(runId);
 const id=runId,scenario=document.querySelector('[name=labScenario]:checked').value;
 status(isSandbox?'Opening practice case':'Creating your case',isSandbox?'Loading previously verified receipts.':'Preparing temporary testnet accounts.',isSandbox?'verifying':'funding');pollTimer=setInterval(()=>poll(id),2200);
 try{const result=await api('lab/generate',{id,scenario},180000);if(id===runId&&apply(result)){clearInterval(pollTimer);pollTimer=null;}}
 catch(e){if(id!==runId)return;clearInterval(pollTimer);pollTimer=null;setBusy(false);if(e.status===401||e.status===429){status('Generation unavailable',e.message);return;}status('Connection interrupted','The case may still be generating. Checking again…');try{const d=await api('lab/status?id='+encodeURIComponent(id),undefined,12000);if(!apply(d))pollTimer=setInterval(()=>poll(id),2500);}catch{status('Could not confirm generation','No unverified evidence is displayed. Reopen the lab to check the saved run, or try another case.');}}
});
$('labCase').addEventListener('click',e=>{
 const b=e.target.closest('[data-lab-hash]');if(!b||!run?.case||run.result)return;
 const h=b.dataset.labHash;const details=[...$('labCase').querySelectorAll('details')].map(d=>d.open);
 if(selected.includes(h))selected=selected.filter(x=>x!==h);else if(run.case.count===1)selected=[h];else if(selected.length<run.case.count)selected.push(h);else return;
 renderCase();$('labCase').querySelectorAll('details').forEach((d,i)=>d.open=details[i]);[...$('labCase').querySelectorAll('[data-lab-hash]')].find(x=>x.dataset.labHash===h)?.focus({preventScroll:true});
});
$('labFile').addEventListener('click',async()=>{
 if(!run?.case||run.result)return;$('labFile').disabled=true;
 try{run=await api('lab/verdict',{id:run.id,selected});renderCase();$('labResult').scrollIntoView({block:'nearest',behavior:'smooth'});}
 catch(e){$('labResult').textContent=e.message;$('labFile').disabled=false;}
});
const steps=[
 ['labScenario','Choose what to investigate','Pick a particular type, or Surprise me. Each generated case has new accounts and a new order reference.'],
 ['labGenerate','Create real transactions','Generate signs and submits four actual payments using temporary testnet accounts. No personal wallet or funds are needed. Watch each verification stage.'],
 ['labEvidence','Inspect the confirmed evidence','Once ready, compare the fictional invoice with real payment records. Open Full blockchain record to see each hash, explorer, and raw Horizon data.'],
 ['labVerdict','Make your finding','Select the right payment or combination, then file your verdict. The lab explains every included or excluded record, without touching your ranked or campaign progress.']
];
const tourHome=$('labTour').parentElement;
function closeTour(){document.querySelectorAll('.tour-focus').forEach(el=>el.classList.remove('tour-focus'));const box=$('labTour');box.hidden=true;tourHome.insertBefore(box,$('directorView'));tour=-1;document.body.classList.remove('lab-tour-active');try{gameStorage.setItem('orbit-lab-tour-seen','1');}catch{}}
function showTour(i){
 if(i>=steps.length){closeTour();$('labGuide').focus({preventScroll:true});return;}
 tour=Math.max(0,i);document.querySelectorAll('.tour-focus').forEach(e=>e.classList.remove('tour-focus'));
 const [id,title,body]=steps[tour],target=$(id),box=$('labTour');target.classList.add('tour-focus');
 // Place the guide IN the layout immediately before the highlighted topic. This guarantees
 // no overlap at any viewport height, including enlarged text and the mobile browser keyboard.
 target.before(box);box.style.removeProperty('left');box.style.removeProperty('top');
 $('tourStep').textContent='Step '+(tour+1)+' of '+steps.length;$('tourTitle').textContent=title;
 $('tourText').textContent=isSandbox&&tour===1?'Open a verified practice dossier. Test mode reuses original confirmed records, rather than creating new payments.':body;
 $('tourPrev').disabled=tour===0;$('tourNext').textContent=tour===steps.length-1?'Finish':'Next';box.hidden=false;
 document.body.classList.add('lab-tour-active');document.dispatchEvent(new CustomEvent('orbit:tour-start'));
 box.scrollIntoView({block:'start',behavior:'instant'});$('tourNext').focus({preventScroll:true});
}
$('labGuide').addEventListener('click',()=>showTour(0));$('tourSkip').addEventListener('click',()=>{closeTour();$('labGuide').focus();});$('tourPrev').addEventListener('click',()=>showTour(tour-1));$('tourNext').addEventListener('click',()=>showTour(tour+1));
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&tour>=0){closeTour();$('labGuide').focus();}});
async function enter(){
 if(opened)return;opened=true;
 try{if(!gameStorage.getItem('orbit-lab-tour-seen'))setTimeout(()=>{if(!$('labView').hidden)showTour(0);},150);}catch{}
 runId=restoreId();if(runId){try{const d=await api('lab/status?id='+encodeURIComponent(runId),undefined,12000);if(!apply(d))pollTimer=setInterval(()=>poll(runId),2500);}catch{}}
}
document.addEventListener('orbit:lab',enter);
document.addEventListener('orbit:route',e=>{if(e.detail!=='lab'&&tour>=0)closeTour();});
if(location.hash==='#case-lab')enter();

if(isSandbox){$('labStart').textContent='Open practice case';document.querySelector('#labGenerate .small-note').textContent=freeSandbox?'Unlimited practice runs · no new transactions':'3 practice runs per UTC day';const intro=document.querySelector('#labView .social-heading p');if(intro)intro.textContent='Test the lab with previously verified receipts. For newly generated blockchain evidence, exit testing and use the live Case Lab.';}
