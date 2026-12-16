import {assembleDispatch} from './dispatch-template.mjs?v=68';
import {formatAmount} from './engine.mjs';
const N=10000000n;
const random=n=>crypto.getRandomValues(new Uint32Array(1))[0]%n;
const units=n=>(BigInt(n)*N)+BigInt(random(99))*100000n;
// This has no connection to Horizon, the actual day's dossier, or an account.
// SIM identifiers deliberately cannot be mistaken for real Stellar addresses/hashes.
export function makePracticeDispatch(day=new Date().toISOString().slice(0,10),variant=null,formats=null){
 const base=Math.floor(Date.parse(day+'T00:00:00Z')/86400000);
 if(variant===null)variant=((base%8)+8)%8;
 const offset=((variant-base)%8+8)%8;
 const shapeDay=new Date((base+offset)*86400000).toISOString().slice(0,10);
 const trail=formats?.[2]?.id==='advanced'?formats[2].kind==='ordered':variant%2!==0,count=random(2)+2;
 const ref='SIM-'+String(random(90000)+10000),accounts=['Origin','Relay One','Relay Two','Vault','Decoy'].map(x=>'Training '+x);
 const p=(from,to,amount,memo=ref)=>({from,to,amount:formatAmount(amount),memo});
 let plan,expected;
 if(trail){
  const amount=units(14+random(26)),path=count===3?[0,1,2,3]:[0,1,3];
  plan=[...path.slice(0,-1).map((x,i)=>p(x,path[i+1],amount)),p(0,4,amount),p(4,3,amount,ref+'X'),p(0,3,amount-units(1+random(6)))];
  expected={from:accounts[0],to:accounts[3],amount:formatAmount(amount),memo:ref,asset:'XLM',issuer:null};
 }else{
  const parts=Array.from({length:count},()=>units(8+random(12))),sum=parts.reduce((a,b)=>a+b,0n);
  plan=[...parts.map((amount,i)=>p(i%2?2:0,3,amount)),p(0,4,sum),p(2,3,sum,ref+'X'),p(0,3,N)];
  expected={to:accounts[3],amount:formatAmount(sum),memo:ref,asset:'XLM',issuer:null};
 }
 const ledger=1000+random(7000);
 const records=plan.map((r,i)=>({hash:ref+'-RECEIPT-'+(i+1),from:accounts[r.from],to:accounts[r.to],amount:r.amount,memo:r.memo,asset:'XLM',issuer:null,ledger:ledger+i,url:null,simulated:true}));
 const c={plan,expected,count,mode:trail?'trail':'split',story:{title:trail?'Training dossier · relay route':'Training dossier · settlement audit',story:'Fictional practice payments. No real transfer, account, transaction hash or blockchain receipt is involved.'}};
 const d=assembleDispatch(shapeDay,c,records,{practice:true,formats});
 return {...d,day,practice:true,fresh:false,setupHash:null};
}
