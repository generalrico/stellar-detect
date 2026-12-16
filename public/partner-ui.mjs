import {orbitFetch,isSandbox} from './sandbox-client.mjs?v=65';
import {guideReply,contextTopic} from './partner-guide.mjs';
import {getPartnerContext,stationNames,stationLinks} from './partner-context.mjs';
const $=id=>document.getElementById(id);
let lastTopic='',busy=false,modelReady=false,offset=0,lastScope='',clockSource='device',lastStatus=0,labUsage={remaining:null,unlimited:false};
const section=()=>Object.keys(stationLinks).find(s=>stationLinks[s]===location.hash)??'campaign';
function context(){const s=section();return {section:s,...getPartnerContext(s),account:getPartnerContext('account'),daily:getPartnerContext('daily'),operation:getPartnerContext('operation'),lab:{...getPartnerContext('lab'),...labUsage},squad:getPartnerContext('squad'),test:isSandbox};}
function now(){return new Date(Date.now()+offset);}
function suggestion(label,question){const b=document.createElement('button');b.type='button';b.dataset.partnerQuestion=question;b.textContent=label;return b;}
function renderContext(){
 const c=context(),scope=c.section+':'+(c.question??c.caseId??c.stage??c.scenario??'')+':'+(c.title??'');
 if(scope!==lastScope){lastTopic='';lastScope=scope;}
 $('partnerContext').textContent=(stationNames[c.section]??'Mission control')+(c.title?' · '+c.title:'');
 const questions=c.section==='operation'?[['Explain this stage','Explain this stage'],['How do I play?','How do special operations work?'],['Integrity points','How do integrity points work?']]:
  c.section==='daily'?[['Explain this question','Explain this question'],['Field Assist','How does Field Assist work?'],['Time left','How long until the daily dispatch resets?']]:
  c.section==='campaign'?[['Explain this case','Explain this case'],['Read a receipt','How do I verify a receipt?'],['Tickets left','How many field tickets are left?']]:
  c.section==='lab'?[['Explain this case',c.title?'Explain this case':'How does the Judge Case Lab work?'],['Generate evidence','How does the lab generate a fresh case?'],['Reset time','When do lab attempts reset?']]:
  c.section==='career'?[['My progress','How much XP do I need for my next rank?'],['Rank system','Explain XP and rank thresholds'],['Daily points','How does Daily dispatch work?']]:
  c.section==='squad'?[['Join friends','How do I join a squad?'],['Ranking rules','How does the leaderboard work?'],['My profile','How do I change my alias?']]:
  [['Game director','How does Bureau Control work?'],['Case Foundry','How does automatic case generation work?'],['UTC reset','When is the next reset?']];
 $('partnerSuggestions').replaceChildren(...questions.map(([l,q])=>suggestion(l,q)));
}
async function syncStatus(){
 if(Date.now()-lastStatus<30000)return;
 lastStatus=Date.now();
 try{const r=await orbitFetch('/api/orbit/partner/status',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error();const d=await r.json();modelReady=d.ai===true;labUsage={remaining:Number.isInteger(d.labRemaining)?d.labRemaining:null,unlimited:!!d.labUnlimited};if(Number.isFinite(Date.parse(d.serverTime))){offset=Date.parse(d.serverTime)-Date.now();clockSource='bureau';} $('partnerMode').textContent=modelReady?'Context guide · AI explanations available':'Context guide · available without AI';}
 catch{$('partnerMode').textContent='Context guide · available offline';}
}
function open(value){$('partnerPanel').hidden=!value;$('partnerToggle').setAttribute('aria-expanded',String(value));if(value){renderContext();syncStatus();if(matchMedia('(min-width:761px)').matches)$('partnerInput').focus();else $('partnerClose').focus({preventScroll:true});}else $('partnerToggle').focus({preventScroll:true});}
$('partnerToggle').addEventListener('click',()=>open($('partnerPanel').hidden));$('partnerClose').addEventListener('click',()=>open(false));
document.addEventListener('orbit:open-partner',()=>open(true));
document.addEventListener('orbit:tour-start',()=>{if(!$('partnerPanel').hidden)open(false);});
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('partnerPanel').hidden)open(false);});
document.addEventListener('orbit:route',renderContext);document.addEventListener('orbit:partner-context',e=>{renderContext();if(e.detail==='lab'){lastStatus=0;if(!$('partnerPanel').hidden)syncStatus();}});
function append(role,content){const div=document.createElement('div');div.className='partner-message '+(role==='You'?'user-message':'guide-message');const name=document.createElement('strong'),p=document.createElement('p');name.textContent=role;p.textContent=content;div.append(name,p);$('partnerMessages').append(div);$('partnerMessages').scrollTop=$('partnerMessages').scrollHeight;return div;}
function showMessageStart(message){const pane=$('partnerMessages');if(message.offsetHeight>pane.clientHeight*.85){pane.scrollTop=Math.max(0,pane.scrollTop+message.getBoundingClientRect().top-pane.getBoundingClientRect().top-8);}else pane.scrollTop=pane.scrollHeight;}
function attachLink(div,local){if(!local.link||!local.linkLabel)return;const button=document.createElement('button');button.type='button';button.className='partner-route reject';button.textContent='Open '+local.linkLabel;button.addEventListener('click',()=>{open(false);const station=[...document.querySelectorAll('.station-link')].find(a=>a.getAttribute('href')===local.link);if(station)station.click();else location.hash=local.link;});div.append(button);}
async function ask(q){
 q=String(q??'').trim().slice(0,800);if(!q||busy)return;const c=context(),local=guideReply(q,lastTopic,c,now());lastTopic=local.topic;
 // Do not retain sensitive inputs in chat bubbles.
 const secret=/\bS[A-Z2-7]{55}\b|\bsk-[A-Za-z0-9_-]{16,}|seed phrase\s*:/i.test(q);
 append('You',secret?'[Sensitive text not retained]':q);$('partnerInput').value='';busy=true;$('partnerSend').disabled=true;
 const message=append('Partner · guide',local.reply+(local.topic==='time'&&clockSource==='device'?'\n\nClock source: your device.':''));
 attachLink(message,local);
 // The optional model only receives an approved public topic and style. It never sees the user's message,
 // evidence, active case ID, choices, progress, or correct answer.
 if(modelReady&&!local.protected&&/\b(?:example|analogy|simpler|explain more|in simple terms|explain further)\b/i.test(q)){
  const pending=append('Partner','Preparing another explanation…');
  try{const response=await orbitFetch('/api/orbit/partner',{method:'POST',credentials:'same-origin',body:new URLSearchParams({payload:JSON.stringify({topic:local.topic,style:local.style})}),signal:AbortSignal.timeout(30000)});const d=await response.json();if(!response.ok||d.mode!=='ai'||typeof d.reply!=='string')throw Error('Optional explanation unavailable');pending.querySelector('p').textContent=d.reply;pending.querySelector('strong').textContent='Partner · AI explanation';}catch{pending.remove();}
 }
 busy=false;$('partnerSend').disabled=false;if(!$('partnerPanel').hidden&&matchMedia('(min-width:761px)').matches)$('partnerInput').focus({preventScroll:true});showMessageStart(message);
}
$('partnerForm').addEventListener('submit',e=>{e.preventDefault();ask($('partnerInput').value);});$('partnerSuggestions').addEventListener('click',e=>{const b=e.target.closest('[data-partner-question]');if(b)ask(b.dataset.partnerQuestion);});
renderContext();syncStatus();
