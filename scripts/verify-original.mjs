import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {loadCase,validateManifest,fetchReceipt,parseAmount} from '../lib/engine.mjs';
const read=async p=>JSON.parse(await readFile(new URL('../'+p,import.meta.url),'utf8'));
const m=validateManifest(await read('lib/manifest.json'));let campaign=0;
for(const c of m.cases){const receipts=await loadCase(c);campaign+=receipts.length;console.log(c.title+': '+receipts.length+' live payments verified');}
const special=await read('public/operation-evidence.json');
const collect=x=>Array.isArray(x)?x.flatMap(collect):x&&typeof x==='object'?x.hash&&x.from&&x.amount?[x]:Object.values(x).flatMap(collect):[];
const extras=new Map(collect(special).map(x=>[x.hash,x]));
try{for(const x of collect(await read('evidence/fresh-case.json')))extras.set(x.hash,x);}catch(e){if(e.code!=='ENOENT')throw e;}
await Promise.all([...extras.values()].map(async x=>{const actual=await fetchReceipt(x.hash,x.from);for(const field of ['hash','from','to','asset','issuer','memo','ledger'])assert.equal(actual[field],x[field],field);assert.equal(parseAmount(actual.amount),parseAmount(x.amount));}));
console.log('VERIFIED: '+campaign+' campaign and '+extras.size+' additional original testnet payment records.');
