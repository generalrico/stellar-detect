import {orbitFetch,gameStorage,isSandbox,freeSandbox} from './sandbox-client.mjs?v=65';
const $=id=>document.getElementById(id),dialog=$('onboardingDialog'),form=$('onboardingForm');
let busy=false;
async function api(path,data){const cfg={cache:'no-store',credentials:'same-origin',headers:{Accept:'application/json'},signal:AbortSignal.timeout(12000)};if(data!==undefined){cfg.method='POST';cfg.body=new URLSearchParams({payload:JSON.stringify(data)});}const response=await orbitFetch('/api/orbit/'+path,cfg);const d=await response.json();if(!response.ok)throw Error(d.error||'Could not save your profile.');return d;}
async function save(skip){
 if(busy)return;
 const alias=$('onboardAlias').value.trim();
 if(!alias){$('onboardError').textContent='Choose a display name to continue.';$('onboardAlias').focus();return;}
 const fd=new FormData(form),body={alias,skip,experience:fd.get('experience'),trading:fd.get('trading'),confidence:Number(fd.get('confidence')),openBoard:$('onboardPublic').checked};
 busy=true;$('onboardSubmit').disabled=true;$('onboardSkip').disabled=true;$('onboardError').textContent='';
 try{const d=await api('onboarding',body);dialog.close();document.dispatchEvent(new CustomEvent('orbit:onboarded',{detail:d}));}
 catch(e){$('onboardError').textContent=e.message||'Profile could not be saved. Please retry.';}finally{busy=false;$('onboardSubmit').disabled=false;$('onboardSkip').disabled=false;}
}
form.addEventListener('submit',e=>{e.preventDefault();save(false);});$('onboardSkip').addEventListener('click',()=>save(true));
// Escape is a non-destructive dismissal. The survey returns on a later entry until saved/skipped.
dialog.addEventListener('cancel',()=>{});
api('onboarding').then(d=>{if(d.signedIn&&!d.onboarded){$('onboardAlias').value=d.suggestedAlias||'';if(d.suggestedAlias)$('onboardTitle').textContent='Welcome, '+d.suggestedAlias+'!';if(document.body.dataset.hostedAccount==='verified'){$('onboardAlias').readOnly=true;document.querySelector('label[for=onboardAlias]').textContent='Verified username';$('onboardAlias').nextElementSibling.textContent='This is your unique investigator username.';}$('onboardPublic').checked=false;if(typeof dialog.showModal==='function')dialog.showModal();}}).catch(()=>{});
