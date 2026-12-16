import {gameStorage,isSandbox} from './sandbox-client.mjs?v=65';
const panel=document.getElementById('stationGuide'),replay=document.getElementById('stationGuideReplay');
const sections={
 daily:{title:'Field Test: Daily Dispatch',text:'I am your detective guide. This is the ranked Field Test. Every day you investigate real Stellar testnet transfers, inspect authentic transaction receipts, and choose answers for three investigations. Lock all answers before 00:00 UTC. Everyone’s score, XP and correct answers unlock together at that deadline. You have one ranked attempt and one Field Assist.',action:'Start investigating'},
 campaign:{title:'Campaign practice',text:'This is your training ground. Work through the same question formats with fictional receipts and independently shuffled values. You can see the answers immediately and repeat practice. Nothing here reveals the real Field Test or changes ranked points.',action:'Start practice'},
 career:{title:'Investigator record',text:'This is your career record. Check your rank, revealed Field Test XP and progress toward the next promotion. Locked daily scores do not appear until the shared reveal.',action:'View my record'},
 squad:{title:'Leaderboard',text:'This is where you compare revealed Field Test scores. Opt into the public standings with your username, or create a private squad and invite friends. Your email and survey answers stay private.',action:'See standings'},
 operation:{title:'Special operations',text:'This is a multi-stage investigation for extra practice. Reconstruct routes, classify evidence and reconcile settlements. Follow the instructions at each stage; practice medals do not change ranked Field Test points.',action:'Open operation'},
 lab:{title:'Judge Case Lab',text:'Here you can create a fresh, real testnet investigation on demand. Pick a scenario, wait while the machine signs and verifies transactions, then solve that case. These runs are unranked and separate from today’s Field Test.',action:'Explore the lab'},
 director:{title:'Bureau Control',text:'This is the private administrator dashboard. The Case Foundry generates, verifies and queues daily cases automatically; no manual approval is required. Monitor generation, release status and isolated test controls here.',action:'View machine status'}
};
const hashSection=()=>({'#daily':'daily','#workspace':'campaign','#career':'career','#squads':'squad','#operations':'operation','#case-lab':'lab','#director':'director'}[location.hash]??'daily');
let current=hashSection(),name=document.body.dataset.investigator||'',ready=false,seen=new Set();
const key=()=>('stellardetect:station-guide-v2:'+name.toLowerCase()+(isSandbox?':test':''));
function load(){seen=new Set();try{seen=new Set(JSON.parse(gameStorage.getItem(key())||'[]'));}catch{}}
function save(){seen.add(current);try{gameStorage.setItem(key(),JSON.stringify([...seen]));}catch{}}
function show(force=false){
 if(!ready||!name||!sections[current]||(!force&&seen.has(current))||(current==='director'&&document.getElementById('directorNav')?.hidden)){panel.hidden=true;return;}
 const item=sections[current];panel.replaceChildren();
 const mark=document.createElement('span');mark.className='station-guide-avatar';mark.textContent='✦';mark.setAttribute('aria-hidden','true');
 const body=document.createElement('div'),intro=document.createElement('p'),h=document.createElement('h2'),msg=document.createElement('p'),actions=document.createElement('div'),finish=document.createElement('button'),ask=document.createElement('button');
 intro.className='station-guide-intro';intro.textContent='Welcome, '+name+'!';
 h.id='stationGuideTitle';h.textContent=item.title;msg.textContent=(current==='daily'?'':'I’m your detective guide. ')+item.text;
 actions.className='station-guide-actions';finish.className='primary';finish.type='button';finish.textContent=item.action;finish.addEventListener('click',()=>{save();panel.hidden=true;});ask.className='reject';ask.type='button';ask.textContent='Ask my guide';ask.addEventListener('click',()=>{save();panel.hidden=true;document.dispatchEvent(new CustomEvent('orbit:open-partner'));});
 actions.append(finish,ask);body.append(intro,h,msg,actions);panel.append(mark,body);panel.hidden=false;
}
function activate(alias){if(!alias)return;name=alias;ready=true;load();show();}
document.addEventListener('orbit:route',e=>{current=e.detail;show();});
document.addEventListener('orbit:onboarded',e=>activate(e.detail?.profile?.alias||name));
replay.addEventListener('click',()=>{if(!name){name='Investigator';ready=true;load();}show(true);panel.scrollIntoView({block:'start',behavior:'instant'});});
if(name){fetch('/api/orbit/onboarding',{credentials:'same-origin',cache:'no-store'}).then(r=>r.json()).then(d=>{if(d.signedIn&&d.onboarded)activate(d.profile?.alias||name);}).catch(()=>{});}
