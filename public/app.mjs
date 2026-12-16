import {publishPartnerContext} from './partner-context.mjs';
import {orbitFetch,gameStorage,isSandbox} from './sandbox-client.mjs?v=65';
import {makePracticeDispatch} from './practice-dispatch.mjs?v=68';
import {reviewDispatch,validateSelections} from './dispatch-review.mjs';
import {rankFor,RANKS} from './progress.mjs';
import {cleanAmount} from './engine.mjs';
const $=id=>document.getElementById(id),practice=$('workspace');
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const guest=()=>document.body.dataset.hostedAccount==='guest';
const guestKey='stellardetect:guest-practice-rounds';let guestCount=0;try{guestCount=Math.min(3,Math.max(0,Number(localStorage.getItem(guestKey)||0)||0));}catch{}
let pack,round=0,answers={},review=null,alias='',rankXP=0,legacyXP=0,legacyCount=0,signedIn=!guest(),accountLoaded=false,practiceCompleted=0;
const format=n=>Number(n).toLocaleString('en-US');
let practiceFormat=null,formatRequest=null;
function newPack(){pack=makePracticeDispatch(practiceFormat?.day??undefined,null,practiceFormat?.formats??null);round=0;answers={};review=null;render();}
function render(){
 const q=pack.questions[round],count=Object.keys(answers).filter(id=>answers[id].length===pack.questions.find(q=>q.id===id).count).length;
 publishPartnerContext('campaign',{question:q.id,kind:q.kind,rule:q.rule,count:q.count,title:q.title,reviewed:!!review,round:round+1,answered:count,total:3,practice:true});
 if(guest()&&guestCount>=3&&!review){practice.innerHTML='<section class="social-panel"><h2>Guest practice complete</h2><p>Sign in with Google to practice freely and enter the ranked Field Test.</p><a class="primary" href="/auth">Continue with Google</a><a class="reject" href="#daily">View Field Test</a></section>';return;}
 const head='<section class="foundry-brief"><div><span class="foundry-label">Fictional training · unranked</span><h2>'+esc(pack.caseTitle)+'</h2><p>Same investigation mechanics as Field Test, with independent shuffled practice receipts. No ranked XP or access to live answers.</p></div><div class="foundry-proof"><strong>'+count+'/3</strong><span>Answered</span></div></section>';
 if(review){practice.innerHTML=head+'<section class="social-panel dispatch-summary result-enter"><h2>Practice review · '+review.correct+'/3 correct</h2><p>Immediate feedback is available here only. The ranked Field Test reveals everyone’s results together at 00:00 UTC.</p><div class="dispatch-findings">'+review.results.map((r,i)=>'<article class="dispatch-finding '+(r.correct?'correct':'incorrect')+'"><div><strong>'+esc(pack.questions[i].title)+'</strong><span>'+(r.correct?'✓ Correct':'✕ Incorrect')+'</span></div><p>Your answer: '+esc(r.selectedLabels.join(' / '))+'</p><p>Correct answer: '+esc(r.answer.join(' / '))+'</p><p>'+esc(r.explanation)+'</p></article>').join('')+'</div><div class="board-actions"><button class="primary" data-practice="new">New shuffled practice</button><a class="reject" href="#daily">Enter ranked Field Test</a></div></section>';return;}
 const selected=answers[q.id]??[],e=q.expected;
 const facts=e?'<aside class="dispatch-invoice"><h3>Fictional training brief</h3><dl class="dispatch-facts"><dt>Amount</dt><dd>'+esc(e.amount)+' '+esc(e.asset)+'</dd><dt>Memo</dt><dd>'+esc(e.memo)+'</dd>'+(e.from?'<dt>Starting account</dt><dd>'+esc(e.from)+'</dd>':'')+'<dt>Destination</dt><dd>'+esc(e.to)+'</dd></dl></aside>':'';
 practice.innerHTML=head+'<nav class="dispatch-rounds" aria-label="Practice questions">'+pack.questions.map((v,i)=>'<button type="button" data-practice="round" data-round="'+i+'" aria-pressed="'+(round===i)+'" class="'+(round===i?'active':'')+'"><span>'+(i+1)+'</span><strong>'+esc(v.title)+'</strong><small>'+((answers[v.id]??[]).length===v.count?'Answered':'Practice')+'</small></button>').join('')+'</nav><article class="social-panel dispatch-question" id="practiceQuestion"><div class="question-title"><div><h2>'+esc(q.title)+'</h2><p>'+esc(q.prompt)+'</p></div><span class="question-points">Practice</span></div>'+facts+'<div class="dispatch-record-grid">'+q.records.map((r,i)=>'<article class="dispatch-record"><div class="dispatch-record-top"><strong>Record '+String.fromCharCode(65+i)+'</strong><span>Simulated</span></div><div class="dispatch-amount">'+esc(cleanAmount(r.amount))+' <small>XLM</small></div><dl class="dispatch-facts"><dt>Training ID</dt><dd>'+esc(r.hash)+'</dd><dt>Memo</dt><dd>'+esc(r.memo)+'</dd><dt>Simulated ledger</dt><dd>'+r.ledger+'</dd><dt>Sender</dt><dd>'+esc(r.from)+'</dd><dt>Recipient</dt><dd>'+esc(r.to)+'</dd></dl></article>').join('')+'</div><div class="dispatch-answer"><div class="answer-title"><h3>'+(q.kind==='ordered'?'Choose in order':'Choose '+q.count+' answer'+(q.count===1?'':'s'))+'</h3><span>'+selected.length+'/'+q.count+'</span></div><div class="answer-options">'+q.options.map(o=>{const pos=selected.indexOf(o.id);return '<button class="answer-option '+(pos>=0?'picked':'')+'" data-practice="choose" data-option="'+esc(o.id)+'" aria-pressed="'+(pos>=0)+'"><span class="option-check">'+(pos>=0?(q.kind==='ordered'?pos+1:'✓'):'')+'</span>'+esc(o.label)+'</button>';}).join('')+'</div></div><div class="dispatch-actions"><button class="reject" data-practice="prev" '+(round===0?'disabled':'')+'>Previous</button><div>'+(round<2?'<button class="primary" data-practice="next" '+(selected.length!==q.count?'disabled':'')+'>Next investigation</button>':'<button class="primary" data-practice="submit" '+(!validateSelections(pack,answers,{complete:true})?'disabled':'')+'>Review practice answers</button>')+'</div></div></article>';
}
practice.addEventListener('click',e=>{
 const b=e.target.closest('[data-practice]');if(!b||b.disabled)return;
 const a=b.dataset.practice,q=pack.questions[round];
 if(a==='new'){newPack();return;}
 if(a==='choose'){const v=b.dataset.option,s=answers[q.id]??[];answers[q.id]=s.includes(v)?s.filter(x=>x!==v):q.count===1?[v]:s.length<q.count?[...s,v]:s;render();[...practice.querySelectorAll('[data-option]')].find(x=>x.dataset.option===v)?.focus({preventScroll:true});return;}
 if(a==='round')round=Number(b.dataset.round);else if(a==='prev')round--;else if(a==='next')round++;else if(a==='submit'){
  if(!validateSelections(pack,answers,{complete:true}))return;review=reviewDispatch(pack,answers);practiceCompleted++;if(guest()){guestCount++;try{localStorage.setItem(guestKey,String(guestCount));}catch{}document.dispatchEvent(new CustomEvent('orbit:guest-limit',{detail:{remaining:3-guestCount}}));}
 }
 render();practice.scrollIntoView({block:'start',behavior:'instant'});
});
$('helpToggle').addEventListener('click',()=>{document.dispatchEvent(new CustomEvent('orbit:view',{detail:'campaign'}));const h=$('help');h.hidden=!h.hidden;$('helpToggle').setAttribute('aria-expanded',String(!h.hidden));if(!h.hidden)h.scrollIntoView({block:'start'});});
function renderCareer(){
 const xp=rankXP+legacyXP,r=rankFor(xp),ri=RANKS.indexOf(r.current),pct=r.next?Math.round(100*(xp-r.current.min)/(r.next.min-r.current.min)):100;
 const emblem=i=>'<span class="rank-emblem badge-'+i+'" aria-hidden="true"><span class="rank-insignia">'+RANKS[i].insignia+'</span></span>';
 $('careerRecord').innerHTML='<section class="record-hero"><div class="record-credential">'+emblem(ri)+'<div><span class="small-note">'+esc(alias||'Investigator')+'</span><h2>'+esc(r.current.name)+'</h2><strong class="record-xp">'+format(xp)+' XP</strong><span class="small-note">'+format(rankXP)+' revealed Field Test XP'+(legacyXP?' · '+format(legacyXP)+' legacy campaign XP':'')+'</span></div></div><div class="promotion"><span class="small-note">'+(r.next?'Next promotion':'Maximum rank')+'</span><div class="promotion-next">'+(r.next?emblem(ri+1):'')+'<div><h3>'+esc(r.next?.name??r.current.name)+'</h3><strong>'+(r.next?format(r.next.min-xp)+' XP to unlock':'All ranks earned')+'</strong></div></div><div class="record-progress" role="progressbar" aria-label="Promotion progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+pct+'"><span style="width:'+pct+'%"></span></div></div></section><section class="social-panel"><h2>Rank progression</h2><div class="rank-track">'+RANKS.map((rank,i)=>'<article class="rank-stage '+(i===ri?'current':i>ri?'locked':'earned')+'">'+emblem(i)+'<h3>'+esc(rank.name)+'</h3><span>'+format(rank.min)+' XP</span><strong>'+(i===ri?'Current rank':i>ri?'Locked':'Earned')+'</strong></article>').join('')+'</div><p class="small-note">Ranked XP comes from Field Test results after the shared reveal. Campaign practice never changes ranked points. '+(legacyXP?'Previously earned campaign XP is retained; '+legacyCount+' historical assignments.':'')+'</p><a class="primary" href="#daily">Open Field Test</a></section>';
 try{const score=Number(gameStorage.getItem('stellar-detect-operation:operation-blackout-v1:best')||0);if([250,275,300].includes(score))$('careerRecord').insertAdjacentHTML('beforeend','<section class="social-panel operation-achievement"><span class="op-achievement-medal" aria-hidden="true">✓</span><div><h2>Operation Blackout completed</h2><p>Best operation score: <strong>'+score+' / 300</strong> · Practice medal</p></div><a class="reject" href="#operations">Replay operation</a></section>');}catch{}
 publishPartnerContext('account',{ready:accountLoaded&&signedIn,mode:'practice',rank:r.current.name,xp,next:r.next?.name??null,remaining:r.next?r.next.min-xp:0,reviewed:practiceCompleted,total:practiceCompleted,streak:0,test:isSandbox,unlimited:!guest()});
}
document.addEventListener('orbit:operation-completed',renderCareer);
document.addEventListener('orbit:profile',e=>{alias=e.detail||'';renderCareer();});
document.addEventListener('orbit:career-xp',e=>{if(Number.isSafeInteger(e.detail)&&e.detail>=0){rankXP=e.detail;renderCareer();}});
async function account(){try{const r=await orbitFetch('/api/orbit/campaign',{credentials:'same-origin',cache:'no-store'});if(!r.ok)return;const d=await r.json();signedIn=!!d.signedIn;legacyXP=Number(d.progress?.xp)||0;legacyCount=Object.keys(d.progress?.records??{}).length;accountLoaded=true;renderCareer();}catch{}}
async function syncPracticeFormat(){
 if(formatRequest)return formatRequest;
 formatRequest=(async()=>{try{
  const r=await orbitFetch('/api/orbit/practice-format',{cache:'no-store',signal:AbortSignal.timeout(5000)});
  if(r.ok){const f=await r.json();if(/^\d{4}-\d{2}-\d{2}$/.test(f.day)){
   const changed=JSON.stringify(f)!==JSON.stringify(practiceFormat);practiceFormat=f;
   if(changed&&pack&&!review&&!Object.values(answers).some(a=>a.length))newPack();
  }}
 }catch{}finally{if(!pack)newPack();formatRequest=null;}})();
 return formatRequest;
}
document.addEventListener('orbit:route',e=>{if(e.detail==='career')account();if(e.detail==='campaign')syncPracticeFormat();});
practice.innerHTML='<p class="small-note">Preparing today’s fictional training exercise…</p>';renderCareer();account();syncPracticeFormat();
