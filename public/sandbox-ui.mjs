import {isSandbox,freeSandbox,resetTest,testURL} from './sandbox-client.mjs?v=65';
if(isSandbox){
 const bar=document.getElementById('sandboxBar');bar.hidden=false;
 bar.innerHTML='<div class="qa-status"><span class="qa-dot"></span><div><strong>Administrator test session</strong><small>Checking operator access…</small></div></div><div class="qa-actions"><a class="reject" href="/#director">Exit to live Bureau</a></div>';
 const actions=bar.querySelector('.qa-actions'),note=bar.querySelector('small');
 try{
  const r=await fetch('/api/orbit/sandbox/access',{credentials:'same-origin',cache:'no-store'});if(!r.ok)throw Error('Operator access required.');
  note.textContent=(freeSandbox?'All cases unlocked · unlimited tickets':'Normal campaign gates · 3 daily tickets')+' · No real scores or rankings change';
  actions.insertAdjacentHTML('afterbegin','<button class="reject" data-qa="reset">Restart from onboarding</button><button class="reject" data-qa="replay-dispatch">Replay daily dispatch</button>'+(!freeSandbox?'<a class="reject" href="'+testURL(true)+'">Unlock all cases</a>':''));
  actions.addEventListener('click',async e=>{const button=e.target.closest('[data-qa]');if(!button)return;actions.querySelectorAll('button').forEach(b=>b.disabled=true);note.textContent='Resetting only your test data…';try{await resetTest(button.dataset.qa,freeSandbox);}catch(err){note.textContent=err.message;actions.querySelectorAll('button').forEach(b=>b.disabled=false);}});
 }catch{note.textContent='Operator access required. Exit and activate Bureau Control first.';document.querySelectorAll('.desk > :not(#sandboxBar)').forEach(el=>{el.inert=true;});}
}
