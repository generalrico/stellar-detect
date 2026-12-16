export function remaining(zone,now=new Date()){const end=new Date(now);if(zone==='utc')end.setUTCHours(24,0,0,0);else end.setHours(24,0,0,0);const ms=Math.max(0,end-now);const m=Math.floor(ms/60000);return m?Math.floor(m/60)+'h '+String(m%60).padStart(2,'0')+'m':Math.floor(ms/1000)+'s';}
let serverOffset=0;document.addEventListener('orbit:server-time',e=>{serverOffset=Number(e.detail)||0;updateClocks();});
export function updateClocks(){document.querySelectorAll('[data-countdown]').forEach(e=>{e.textContent=remaining(e.dataset.countdown,new Date(Date.now()+serverOffset));e.title=e.dataset.countdown==='utc'?'Resets at midnight UTC':'Resets at midnight in your device timezone';});}
updateClocks();setInterval(updateClocks,1000);
