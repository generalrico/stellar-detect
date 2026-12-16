import http from 'node:http';
import {readFile,mkdir,readdir,stat} from 'node:fs/promises';
import {resolve,dirname,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {handleOrbit} from './lib/orbit-api.mjs';
import {snapshotLoader} from './lib/evidence.mjs';
const root=dirname(fileURLToPath(import.meta.url)), publicDir=resolve(root,'public');
const readJson=async p=>JSON.parse(await readFile(resolve(root,p),'utf8'));
const manifest=await readJson('lib/manifest.json'),snapshot=await readJson('lib/verified-evidence.json');
const loader=snapshotLoader(manifest,snapshot);
await mkdir(resolve(root,'.local-demo'),{recursive:true});
const sql=new DatabaseSync(resolve(root,'.local-demo','orbit.sqlite'));
sql.exec('PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS local_migrations(name TEXT PRIMARY KEY)');
for(const name of (await readdir(resolve(root,'drizzle'))).filter(p=>p.endsWith('.sql')).sort()){
 if(sql.prepare('SELECT name FROM local_migrations WHERE name=?').get(name))continue;
 sql.exec('BEGIN');try{sql.exec(await readFile(resolve(root,'drizzle',name),'utf8'));sql.prepare('INSERT INTO local_migrations VALUES(?)').run(name);sql.exec('COMMIT');}catch(e){sql.exec('ROLLBACK');throw e;}
}
// Executes each batch synchronously before yielding: transaction cannot interleave.
const db={prepare(query){let params=[];return {bind(...v){params=v;return this;},first(){return sql.prepare(query).get(...params)??null;},all(){return {results:sql.prepare(query).all(...params)};},run(){return {meta:{changes:Number(sql.prepare(query).run(...params).changes)}};}};},batch(statements){sql.exec('BEGIN');try{const results=statements.map(s=>s.run());sql.exec('COMMIT');return results;}catch(e){sql.exec('ROLLBACK');throw e;}}};
const mime={'.html':'text/html; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.woff':'font/woff','.woff2':'font/woff2','.svg':'image/svg+xml'};
const port=Number(process.env.PORT||4173), email='judge@localhost.test';
const server=http.createServer(async(req,res)=>{
 try{
  const host=req.headers.host;
  if(!['localhost:'+port,'127.0.0.1:'+port].includes(host)){res.writeHead(403);res.end('Loopback access only');return;}
  const url=new URL(req.url,'http://'+host);
  if(url.pathname.startsWith('/api/orbit/')){
   const headers=new Headers();
   for(const [key,value] of Object.entries(req.headers))if(value&&!key.startsWith('oai-authenticated-'))headers.set(key,Array.isArray(value)?value.join(','):value);
   // Identity is assigned by this loopback-only server, not accepted from browsers.
   headers.set('oai-authenticated-user-id','local-judge');
   headers.set('oai-authenticated-user-full-name','Judge');
   headers.set('oai-authenticated-user-email',email);
   // Reject cross-origin requests even where no Origin is required in the hosted adapter.
   if(req.method==='POST'&&(headers.get('origin')!=='http://'+host||headers.get('sec-fetch-site')==='cross-site')){res.writeHead(403);res.end('Same-origin writes only');return;}
   let body;
   if(req.method==='POST'){const chunks=[];let n=0;for await(const chunk of req){n+=chunk.length;if(n>16000){res.writeHead(413);res.end('Request too large');return;}chunks.push(chunk);}body=Buffer.concat(chunks);}
   const response=await handleOrbit(new Request(url,{method:req.method,headers,...(body?{body}:{})}),db,manifest,{loader,verifiedAt:snapshot.verifiedAt,adminEmail:email,foundryEnabled:true,seeds:{}});
   res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));return;
  }
  if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405);res.end();return;}
  if(url.pathname==='/'){const html=(await readFile(resolve(root,'ui/index.html'),'utf8')).replace('</body>','<div style="position:fixed;z-index:50;bottom:0;left:0;background:#101621;color:#aabccf;padding:4px 8px;font:11px system-ui;pointer-events:none">LOCAL JUDGE DEMO · isolated data</div></body>');
   res.writeHead(200,{'Content-Type':mime['.html']});res.end(req.method==='HEAD'?'':html);return;}
  const file=resolve(publicDir,'.'+decodeURIComponent(url.pathname));
  if(!file.startsWith(publicDir+sep)||!(await stat(file)).isFile()){res.writeHead(404);res.end('Not found');return;}
  res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream','X-Content-Type-Options':'nosniff'});res.end(req.method==='HEAD'?'':await readFile(file));
 }catch(e){if(!res.headersSent)res.writeHead(e.code==='ENOENT'?404:500);res.end(e.code==='ENOENT'?'Not found':'Request failed');if(e.code!=='ENOENT')console.error(e.message);}
});
server.listen(port,'127.0.0.1',()=>console.log('Stellar Detect local judge demo: http://127.0.0.1:'+port));
