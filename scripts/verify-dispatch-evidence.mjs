import {readFile,writeFile} from 'node:fs/promises';
import {loadCase,validateManifest} from '../lib/engine.mjs';
const manifest=validateManifest(JSON.parse(await readFile(new URL('../lib/manifest.json',import.meta.url),'utf8')));
const cases={};
for(const c of manifest.cases){
 cases[c.id]=await loadCase(c);
 console.log(c.title+': '+cases[c.id].length+' original payments verified against Horizon testnet.');
}
await writeFile(new URL('../lib/verified-evidence.json',import.meta.url),JSON.stringify({network:'testnet',verifiedAt:new Date().toISOString(),campaignId:manifest.campaignId,cases},null,2)+'\n');
