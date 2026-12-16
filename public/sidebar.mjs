const rail=document.getElementById('gameRail'),openButton=document.getElementById('navToggle'),closeButton=document.getElementById('navClose'),scrim=document.getElementById('navScrim');
const mobile=matchMedia('(max-width: 900px)');
const foreground=()=>[document.querySelector('.desk'),document.getElementById('mobileTopbar'),document.getElementById('partnerToggle'),document.getElementById('partnerPanel'),document.getElementById('guestReminder')].filter(Boolean);
let opened=false,previousInert=new Map();
function focusable(){return [...rail.querySelectorAll('a[href],button:not(:disabled),summary,[tabindex="0"]')].filter(el=>!el.closest('[hidden]')&&el.getClientRects().length);}
function setOpen(value,{restore=true}={}){
 const wasOpen=opened;
 opened=!!value&&mobile.matches;
 document.body.classList.toggle('nav-open',opened);
 openButton.setAttribute('aria-expanded',String(opened));
 rail.inert=mobile.matches&&!opened;
 if(opened){
  rail.setAttribute('role','dialog');rail.setAttribute('aria-modal','true');
  if(!wasOpen){previousInert=new Map(foreground().map(el=>[el,el.inert]));for(const el of previousInert.keys())el.inert=true;closeButton.focus({preventScroll:true});}
 }else{
  rail.removeAttribute('role');rail.removeAttribute('aria-modal');
  for(const [el,inert] of previousInert)el.inert=inert;
  previousInert.clear();
  if(wasOpen&&restore&&mobile.matches)openButton.focus({preventScroll:true});
 }
}
openButton.addEventListener('click',()=>setOpen(true));
closeButton.addEventListener('click',()=>setOpen(false));
scrim.addEventListener('click',()=>setOpen(false));
rail.addEventListener('click',e=>{if(opened&&e.target.closest('.station-link,.rail-footer button'))setOpen(false);});
document.addEventListener('orbit:route',()=>{if(opened)setOpen(false);});
document.addEventListener('keydown',e=>{
 if(!opened)return;
 if(e.key==='Escape'){e.preventDefault();setOpen(false);return;}
 if(e.key!=='Tab')return;
 const items=focusable(),first=items[0],last=items.at(-1);
 if(e.shiftKey&&(document.activeElement===first||!rail.contains(document.activeElement))){e.preventDefault();last?.focus();}
 else if(!e.shiftKey&&(document.activeElement===last||!rail.contains(document.activeElement))){e.preventDefault();first?.focus();}
});
mobile.addEventListener('change',()=>setOpen(false,{restore:false}));
setOpen(false,{restore:false});
