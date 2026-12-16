const query=new URLSearchParams(location.search);
export const isSandbox=query.get('sandbox')==='1';
export const freeSandbox=isSandbox&&query.get('gates')!=='1';
const prefix='orbit-qa:';
export function orbitFetch(path,init){if(!isSandbox||!path.startsWith('/api/orbit/'))return fetch(path,init);const url=new URL(path,location.origin);url.pathname=url.pathname.replace('/api/orbit/','/api/orbit/sandbox/');if(!freeSandbox)url.searchParams.set('gates','1');return fetch(url,init);}
export const gameStorage={getItem:k=>localStorage.getItem((isSandbox?prefix:'')+k),setItem:(k,v)=>localStorage.setItem((isSandbox?prefix:'')+k,v),removeItem:k=>localStorage.removeItem((isSandbox?prefix:'')+k)};
export function clearTestStorage(onlyDaily=false){try{for(const k of Object.keys(localStorage))if(k.startsWith(prefix)&&(!onlyDaily||k.includes('dispatch')))localStorage.removeItem(k);}catch{}}
export function testURL(free=true,hash='#workspace'){return '/?sandbox=1'+(free?'':'&gates=1')+hash;}
export async function resetTest(action='reset',free=freeSandbox){const r=await fetch('/api/orbit/sandbox/'+action,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:'{}'});const data=await r.json();if(!r.ok)throw Error(data.error||'Unable to reset test session.');clearTestStorage(action==='replay-dispatch');if(isSandbox&&free===freeSandbox){location.hash=action==='reset'?'#workspace':'#daily';location.reload();}else location.assign(testURL(free,action==='reset'?'#workspace':'#daily'));}
