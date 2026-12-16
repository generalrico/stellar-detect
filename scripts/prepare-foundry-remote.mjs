// Authorized Sites service caller. Input is newline-terminated JSON via stdin;
// never log, persist or place the bearer in arguments.
let input='';
for await(const chunk of process.stdin)input+=chunk;
const {origin,bearer}=JSON.parse(input);
const base=new URL(origin);
if(base.protocol!=='https:'||!base.hostname.endsWith('.chatgpt.site')||typeof bearer!=='string'||!bearer)throw Error('Valid Site service access is required.');
const headers={'OAI-Sites-Authorization':'Bearer '+bearer,Accept:'application/json'};
async function request(path,post=false){
 const r=await fetch(new URL('/api/orbit/foundry/'+path,base),{method:post?'POST':'GET',headers:post?{...headers,'Content-Type':'application/json'}:headers,...(post?{body:'{}'}:{}),redirect:'error',signal:AbortSignal.timeout(120000)});
 let data;try{data=await r.json();}catch{throw Error('Foundry returned a non-JSON response (HTTP '+r.status+').');}
 if(!r.ok)throw Error('Foundry HTTP '+r.status);return data;
}
const prepared=await request('prepare',true),state=await request('status');
console.log(JSON.stringify({prepared:{day:prepared.day,ready:prepared.ready,fresh:prepared.fresh,transactionCount:prepared.transactionCount,job:prepared.job?.phase??null},readback:state.next},null,2));
