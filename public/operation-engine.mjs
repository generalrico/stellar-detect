import {solve,verdict,parseAmount,assetKey} from './engine.mjs';
export const stages=['Trace the intercept','Quarantine the false claims','Reconcile the vault'];
export const bins=[{id:'eligible',label:'Eligible installment'},{id:'destination',label:'Wrong destination'},{id:'memo',label:'Wrong reference'}];
export function freshState(){return {stage:0,errors:0,route:[],classified:{},vault:[],completed:false};}
export function eligibleBin(r,c){if(r.to!==c.expected.to)return 'destination';if(r.memo!==c.expected.memo)return 'memo';return 'eligible';}
export function checkPhase(data,state){
 if(state.stage===0)return verdict(data.route.receipts,data.route,state.route).correct;
 if(state.stage===1)return data.vault.receipts.every(r=>state.classified[r.hash]===eligibleBin(r,data.vault));
 if(state.stage===2)return verdict(data.vault.receipts,data.vault,state.vault).correct;
 return false;
}
export function canSubmit(data,s){return !s.completed&&s.errors<3&&(s.stage===0?s.route.length===data.route.count:s.stage===1?data.vault.receipts.every(r=>bins.some(b=>b.id===s.classified[r.hash])):s.vault.length===data.vault.count);}
export function lockPhase(data,s){
 if(!canSubmit(data,s))throw Error('Complete the investigation stage first.');
 if(!checkPhase(data,s))return {...s,errors:s.errors+1};
 return s.stage===2?{...s,completed:true}:{...s,stage:s.stage+1};
}
export function nextRoute(data,s,hash){
 const r=data.route.receipts.find(x=>x.hash===hash),last=data.route.receipts.find(x=>x.hash===s.route.at(-1));if(!r||s.route.includes(hash)||s.route.length>=data.route.count||r.from!==(last?.to??data.route.expected.from))return s;
 return {...s,route:[...s.route,hash]};
}
export function totalVault(data,s){return s.vault.reduce((total,h)=>{const r=data.vault.receipts.find(x=>x.hash===h);return r?total+parseAmount(r.amount):total;},0n);}
export function validateOperation(data){
 if(data?.network!=='testnet'||!data.id||!Number.isFinite(Date.parse(data.verifiedAt)))throw Error('Invalid operation evidence');
 const hashes=new Set();
 for(const c of [data.route,data.vault]){
  if(!c||!Array.isArray(c.receipts)||solve(c.receipts,c).length!==c.count)throw Error('Operation is not solvable from its evidence.');
  for(const r of c.receipts){if(!/^[a-f0-9]{64}$/.test(r.hash)||hashes.has(r.hash)||r.url!=='https://horizon-testnet.stellar.org/transactions/'+r.hash)throw Error('Invalid evidence reference.');hashes.add(r.hash);}
 }
 if(data.vault.receipts.some(r=>assetKey(r)!==assetKey(data.vault.expected)))throw Error('Vault claims use mixed assets.');
 return data;
}
export function restoreState(raw,data){
 try{const s=JSON.parse(raw),valid=Array.isArray(s.route)&&Array.isArray(s.vault)&&s.classified&&Number.isInteger(s.stage)&&s.stage>=0&&s.stage<=2&&Number.isInteger(s.errors)&&s.errors>=0&&s.errors<=3&&typeof s.completed==='boolean'&&s.route.length<=data.route.count&&s.vault.length<=data.vault.count&&new Set(s.route).size===s.route.length&&new Set(s.vault).size===s.vault.length&&s.route.every(h=>data.route.receipts.some(r=>r.hash===h))&&s.vault.every(h=>data.vault.receipts.some(r=>r.hash===h))&&Object.entries(s.classified).every(([h,b])=>data.vault.receipts.some(r=>r.hash===h)&&bins.some(x=>x.id===b));
 if(!valid||s.stage>0&&!checkPhase(data,{...s,stage:0})||s.stage>1&&!checkPhase(data,{...s,stage:1})||s.completed&&(s.stage!==2||!checkPhase(data,s)))return freshState();return s;}catch{return freshState();}
}
