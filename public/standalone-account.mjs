const name=document.querySelector('#authUsername'),status=document.querySelector('#usernameStatus');
if(name&&status){
 let timer,seq=0;
 name.addEventListener('input',()=>{
  clearTimeout(timer);const n=++seq;name.setCustomValidity('');
  if(!/^[A-Za-z0-9][A-Za-z0-9_]{2,23}$/.test(name.value)){status.textContent='3–24 letters, numbers or underscores; start with a letter or number.';status.className='';return;}
  status.textContent='Checking username…';
  timer=setTimeout(async()=>{try{const response=await fetch('/auth/username?username='+encodeURIComponent(name.value),{cache:'no-store'});if(!response.ok)throw Error();const result=await response.json();if(n!==seq)return;status.textContent=result.available?'✓ Username available':'That username is already in use.';status.className=result.available?'available-name':'unavailable-name';name.setCustomValidity(result.available?'':'Choose another username.');}catch{if(n===seq)status.textContent='Availability will be checked when you submit.';}},350);
 });
}
const resend=document.querySelector('[data-wait]');
if(resend){let left=Number(resend.dataset.wait);if(left>0){const timer=setInterval(()=>{left--;resend.textContent=left>0?'Resend in '+left+'s':'Resend code';if(left<=0){resend.disabled=false;clearInterval(timer);}},1000);}}
function updateLinks(){for(const link of document.querySelectorAll('a[href^="/auth"]')){const u=new URL(link.href);u.searchParams.set('return_to',location.pathname+location.search+location.hash);link.href=u.pathname+u.search;}}
if(document.body.dataset.hostedAccount){
 updateLinks();window.addEventListener('hashchange',updateLinks);
 document.addEventListener('click',event=>{const a=event.target.closest('a[href^="/auth"]');if(a){const u=new URL(a.href);u.searchParams.set('return_to',location.pathname+location.search+location.hash);a.href=u.pathname+u.search;}const menu=document.querySelector('.account-menu');if(menu&&!menu.contains(event.target))menu.open=false;});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'){const menu=document.querySelector('.account-menu');if(menu)menu.open=false;}});
}
const reminder=document.querySelector('#guestReminder');
if(reminder){
 let left=3,last=3,lastShown=0;
 function show(){if(document.querySelector('dialog[open]'))return;document.querySelector('#guestReminderText').textContent=left===0?'Your 3 guest verdicts are used. Verify your email to continue.':left+' of 3 guest verdicts left. Sign in to save XP and play ranked investigations.';reminder.hidden=false;lastShown=Date.now();}
 document.addEventListener('orbit:guest-limit',e=>{left=e.detail.remaining;if(left<last&&left<=1)show();last=left;});
 reminder.querySelector('.guest-dismiss').addEventListener('click',()=>reminder.hidden=true);
 setTimeout(()=>{if(!lastShown)show();},90000);
 setInterval(()=>{if(Date.now()-lastShown>=180000)show();},180000);
}
