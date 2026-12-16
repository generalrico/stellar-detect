import {solve,parseAmount,formatAmount,inspect} from './engine.mjs';
const N=10000000n;
const randomInt=n=>crypto.getRandomValues(new Uint32Array(1))[0]%n;
const shuffle=items=>{const a=[...items];for(let i=a.length-1;i>0;i--){const j=randomInt(i+1);[a[i],a[j]]=[a[j],a[i]];}return a;};
const dayIndex=day=>Math.floor(Date.parse(day+'T00:00:00Z')/86400000);
const recordOptions=records=>records.map((r,i)=>({id:r.hash,label:'Record '+String.fromCharCode(65+i)}));
const amountOptions=(value,asset='XLM')=>shuffle([value,value+1n,value+N,value+2n*N].map(v=>({id:String(v),label:formatAmount(v)+' '+asset})));
const expectedMemo=(r,e)=>r.memo===e.memo&&r.asset===e.asset&&!r.issuer;
export function assembleDispatch(day,c,verifiedRecords,{verifiedAt=new Date().toISOString(),setupHash=null,practice=false,formats=null}={}){
 const n=dayIndex(day),e=c.expected,records=shuffle(verifiedRecords);
 if(records.length!==c.plan.length||new Set(records.map(r=>r.hash)).size!==records.length)throw Error('Missing or duplicate confirmed payment evidence.');
 const solution=solve(records,{mode:c.mode,count:c.count,expected:e,usedHashes:[]});
 if(solution.length!==c.count)throw Error('No unique fresh case solution.');
 const opts=recordOptions(records),firstId=practice?formats?.[0]?.id:null;
 const q1kind=({'amount-gap':0,'ledger-order':1,'reference-check':2,'incoming-total':3}[firstId]??((n%4)+4)%4);
 let first;
 if(firstId==='latest-ledger'||firstId==='reconstruct-order'){
  const ordered=[...records].sort((a,b)=>a.ledger-b.ledger),latest=firstId==='latest-ledger';
  first={id:firstId,title:latest?'Read the latest ledger':'Reconstruct the sequence',kind:latest?'select':'ordered',count:latest?1:records.length,prompt:latest?'Which simulated record entered the latest ledger?':'Arrange the simulated records in increasing ledger order.',records,options:opts,answer:latest?[ordered.at(-1).hash]:ordered.map(r=>r.hash),explanation:latest?'The greatest ledger number is the latest.':'The ledger numbers increase chronologically.'};
 }else if(q1kind===0){
  const amounts=records.map(r=>parseAmount(r.amount)),hi=amounts.reduce((a,b)=>a>b?a:b),lo=amounts.reduce((a,b)=>a<b?a:b),delta=hi-lo;
  first={id:'amount-gap',title:'Measure the discrepancy',kind:'select',count:1,prompt:'Compare the confirmed payment amounts. What is the exact difference between the largest and smallest amounts?',records,options:amountOptions(delta),answer:[String(delta)],explanation:formatAmount(hi)+' minus '+formatAmount(lo)+' = '+formatAmount(delta)+' XLM. Do not round ledger amounts.'};
 }else if(q1kind===1){
  const earliest=Math.min(...records.map(r=>r.ledger)),matches=records.filter(r=>r.ledger===earliest);
  first={id:'ledger-order',title:'Find the first signal',kind:'select',count:matches.length,prompt:'Which transfer or transfers entered the earliest ledger in this dossier?',records,options:opts,answer:matches.map(r=>r.hash),explanation:'The smallest ledger number is '+earliest+'. Inclusion sequence is not proof of causation.'};
 }else if(q1kind===2){
  const matches=records.filter(r=>r.memo===e.memo);
  first={id:'reference-check',title:'Recover the reference',kind:'select',count:matches.length,prompt:'Gather every confirmed transfer bearing the exact reference '+e.memo+'. Do not reject a matching memo just because another field differs.',reference:e.memo,records,options:opts,answer:matches.map(r=>r.hash),explanation:'These transfers match the reference exactly. The memo alone does not prove settlement.'};
 }else{
  const incoming=records.filter(r=>r.to===e.to),sum=incoming.reduce((a,r)=>a+parseAmount(r.amount),0n);
  first={id:'incoming-total',title:'Audit the incoming balance',kind:'select',count:1,prompt:'Add the amounts of ALL confirmed transfers sent to the destination in the brief, including those with an incorrect reference. What is the gross incoming amount?',records,expected:e,options:amountOptions(sum),answer:[String(sum)],explanation:'Only payments sent to the specified destination count toward the gross total. Their amounts sum to '+formatAmount(sum)+' XLM.'};
 }
 const rule=c.mode==='trail'?'route':'settlement';
 const rejects=records.filter(r=>rule==='route'?(!expectedMemo(r,e)||parseAmount(r.amount)!==parseAmount(e.amount)):(!expectedMemo(r,e)||r.to!==e.to));
 if(!rejects.length||rejects.length===records.length)throw Error('Ambiguous evidence triage.');
 let middle={id:'triage',title:rule==='route'?'Quarantine corrupted signals':'Quarantine ineligible claims',kind:'select',count:rejects.length,rule,prompt:rule==='route'?'Flag every transfer that has the wrong amount, asset or reference for the trail. Ignore the sender and recipient at this stage.':'Flag every transfer with the wrong receiver, asset or order reference. An eligible installment may be smaller than the invoice.',records,expected:e,options:opts,answer:rejects.map(r=>r.hash),explanation:rule==='route'?'These records break the specified amount, asset or reference rule. Valid endpoints are assessed separately.':'These claims fail the destination, asset or reference check. An eligible installment need not settle the entire invoice.'};
 if(practice&&formats?.[1]?.id==='diagnosis'){
  const r=records[randomInt(records.length)],expected={to:r.to,asset:r.asset,issuer:r.issuer,amount:r.amount,memo:r.memo};
  const faults=['Destination does not match the invoice.','Wrong asset.','Wrong amount.','Different order reference.'];
  switch(randomInt(4)){case 0:expected.to='Training Other Account';break;case 1:expected.asset='USD';expected.issuer='Training Issuer';break;case 2:expected.amount=formatAmount(parseAmount(r.amount)+N);break;default:expected.memo+='-OTHER';}
  const issues=inspect(r,{mode:'single',expected,usedHashes:[]}),options=shuffle(faults).map((label,i)=>({id:'reason-'+i,label}));
  if(issues.length!==1)throw Error('Practice diagnosis is ambiguous.');
  middle={id:'diagnosis',title:'Pinpoint the fault',kind:'select',count:1,prompt:'Which single fictional invoice rule makes this simulated payment ineligible?',records:[r],expected,options,answer:[options.find(o=>o.label===issues[0]).id],explanation:issues[0]};
 }
 const last={id:'advanced',title:c.mode==='trail'?'Reconstruct the hidden route':'Reconcile the final settlement',kind:c.mode==='trail'?'ordered':'select',count:c.count,prompt:c.mode==='trail'?'Connect the specified starting sender to the destination in exactly '+c.count+' transfers. The ledger numbers must increase, and each transfer must satisfy the amount, memo and asset.':'Pin the exact '+c.count+' genuine installments that total the invoice. All must match the destination, reference and asset.',records,expected:e,options:opts,answer:solution,explanation:c.mode==='trail'?'The verified accounts connect in increasing ledger order. This proves an account path, not that specific tokens traversed it.':'The selected installments match the invoice fields and total '+e.amount+' XLM exactly.'};
 const questions=[first,middle,last];
 for(const q of questions)if(q.answer.length!==q.count||new Set(q.answer).size!==q.count||q.answer.some(x=>!q.options.some(o=>o.id===x)))throw Error('Invalid generated investigation.');
 if(practice)for(const q of questions){const f=formats?.find(f=>f.id===q.id);if(f?.title)q.title=f.title;q.prompt=q.prompt.replace(/confirmed/gi,'simulated').replace(/genuine/gi,'eligible');q.explanation=q.explanation.replace(/verified accounts/gi,'fictional accounts');}
 return {day,verifiedAt:practice?null:verifiedAt,source:practice?'Fictional training receipts · not blockchain records':'Case Foundry · newly created and verified Stellar testnet payments',fresh:!practice,practice,caseTitle:c.story.title,caseStory:c.story.story,setupHash,transactionCount:records.length,questions};
}
