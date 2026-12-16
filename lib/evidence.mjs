import {solve,parseAmount} from './engine.mjs';
export function snapshotLoader(manifest,snapshot){
 if(snapshot.network!=='testnet'||snapshot.campaignId!==manifest.campaignId||!Number.isFinite(Date.parse(snapshot.verifiedAt)))throw Error('Verified evidence snapshot does not match the original campaign.');
 return async c=>{
  const records=snapshot.cases[c.id];
  if(!Array.isArray(records)||records.length!==c.hashes.length||c.hashes.some(h=>!records.some(r=>r.hash===h&&r.from===c.sources[h])))throw Error('Snapshot is missing original payment evidence.');
  for(const r of records)parseAmount(r.amount);
  solve(records,c);return records;
 };
}
