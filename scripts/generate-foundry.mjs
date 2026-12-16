import {generateFreshDispatch} from '../lib/foundry.mjs';
import {writeFile} from 'node:fs/promises';
const [day,path]=process.argv.slice(2);
if(!day||!path)throw Error('Usage: node scripts/generate-foundry.mjs YYYY-MM-DD output.json');
const d=await generateFreshDispatch(day,{onPhase:phase=>console.log(day,phase)});
await writeFile(path,JSON.stringify(d,null,2)+'\n');
console.log(day,d.caseTitle,d.transactionCount+' new confirmed transactions',d.questions[0].records[0].hash);
