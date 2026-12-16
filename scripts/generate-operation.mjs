// Creates original Stellar TESTNET evidence for a first-party operation.
// Run explicitly, never as part of build. Temporary signing keys are not saved.
import {Keypair,Account,TransactionBuilder,Networks,Operation,Asset,Memo} from '@stellar/stellar-sdk';
import {fetchReceipt,HORIZON,solve} from '../lib/engine.mjs';
import {writeFile} from 'node:fs/promises';
const fetchJson=async(url,opts={})=>{const r=await fetch(url,{...opts,signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('Testnet HTTP '+r.status+' at '+new URL(url).hostname);return r.json();};
async function openAccounts(n){
 const keys=Array.from({length:n},()=>Keypair.random());
 const pk=keys.map(k=>k.publicKey()),from=pk[0];await fetchJson('https://friendbot.stellar.org/?addr='+from);
 const account=await fetchJson(HORIZON+'/accounts/'+from);
 const sender=new Account(from,account.sequence);let builder=new TransactionBuilder(sender,{fee:'1000',networkPassphrase:Networks.TESTNET}).setTimeout(120);
 pk.slice(1).forEach(destination=>builder.addOperation(Operation.createAccount({destination,startingBalance:'250'})));
 const setup=builder.build();setup.sign(keys[0]);const created=await fetchJson(HORIZON+'/transactions',{method:'POST',body:new URLSearchParams({tx:setup.toXDR()})});if(!created.successful)throw Error('Account setup failed');
 const accounts=[sender,...await Promise.all(pk.slice(1).map(async address=>new Account(address,(await fetchJson(HORIZON+'/accounts/'+address)).sequence)))];
 return {pk,setupHash:created.hash,async pay(fromIndex,toIndex,amount,memo){
  const tx=new TransactionBuilder(accounts[fromIndex],{fee:'1000',networkPassphrase:Networks.TESTNET}).setTimeout(120).addMemo(Memo.text(memo)).addOperation(Operation.payment({destination:pk[toIndex],asset:Asset.native(),amount:String(amount)})).build();tx.sign(keys[fromIndex]);const hash=tx.hash().toString('hex');
  const result=await fetchJson(HORIZON+'/transactions',{method:'POST',body:new URLSearchParams({tx:tx.toXDR()})});
  if(result.hash!==hash||!result.successful)throw Error('Transaction was not confirmed');
  return fetchReceipt(hash,pk[fromIndex]);
 }};
}
const ref='ORB-'+crypto.randomUUID().slice(0,8).toUpperCase();
async function trail(){
 const a=await openAccounts(4),memo=ref+'-TRACE',amount=37,plan=[[0,1,amount,memo],[0,2,amount,memo],[1,3,amount,memo],[2,0,amount,memo],[2,3,amount,memo+'X'],[0,3,amount-2,memo]];
 const receipts=[];for(const p of plan){receipts.push(await a.pay(...p));console.log('Trace evidence confirmed',receipts.length);}
 const c={mode:'trail',count:2,usedHashes:[],expected:{from:a.pk[0],to:a.pk[3],amount:String(amount),memo,asset:'XLM',issuer:null},receipts,setupHash:a.setupHash,accounts:a.pk};
 if(solve(receipts,c).length!==2)throw Error('Trail ambiguous');return c;
}
async function split(){
 const a=await openAccounts(3),memo=ref+'-VAULT',total=37,plan=[[0,1,13,memo],[0,1,24,memo],[0,1,9,memo],[0,2,37,memo],[0,1,37,memo+'X']];
 const receipts=[];for(const p of plan){receipts.push(await a.pay(...p));console.log('Vault evidence confirmed',receipts.length);}
 const c={mode:'split',count:2,usedHashes:[],expected:{to:a.pk[1],amount:String(total),memo,asset:'XLM',issuer:null},receipts,setupHash:a.setupHash,accounts:a.pk};if(solve(receipts,c).length!==2)throw Error('Split ambiguous');return c;
}
const [route,vault]=await Promise.all([trail(),split()]);
const result={id:'operation-blackout-v1',network:'testnet',verifiedAt:new Date().toISOString(),route,vault};
await writeFile(new URL('../public/operation-evidence.json',import.meta.url),JSON.stringify(result,null,2)+'\n');
console.log('11 original payments verified',result.verifiedAt);
