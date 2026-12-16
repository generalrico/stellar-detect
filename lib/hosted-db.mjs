import {DatabaseSync} from 'node:sqlite';
import {mkdir,readdir,readFile} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
export function sqliteAdapter(sql){
 return {prepare(query){let params=[];return {bind(...v){params=v;return this;},first(){return sql.prepare(query).get(...params)??null;},all(){return {results:sql.prepare(query).all(...params)};},run(){return {meta:{changes:Number(sql.prepare(query).run(...params).changes)}};}};},batch(statements){sql.exec('BEGIN');try{const r=statements.map(s=>s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}},close(){sql.close();}};
}
const value=v=>v==null?{type:'null'}:typeof v==='string'?{type:'text',value:v}:typeof v==='number'?(Number.isSafeInteger(v)?{type:'integer',value:String(v)}:{type:'float',value:v}):(()=>{throw Error('Unsupported database parameter.');})();
const decoded=v=>v.type==='null'?null:v.type==='integer'||v.type==='float'?Number(v.value):v.value;
const rows=r=>r.rows.map(row=>Object.fromEntries(r.cols.map((c,i)=>[c.name,decoded(row[i])])));
const outcome=r=>({meta:{changes:r.affected_row_count}});
const sqlStatement=(sql,args=[],want_rows=false)=>({sql,args:args.map(value),want_rows});
export function remoteSQLite({url,authToken,fetcher=fetch}){
 const host=new URL(url.replace(/^libsql:/,'https:'));
 if(host.protocol!=='https:'||host.username||host.password||host.pathname!=='/'||host.search||host.hash||!authToken)throw Error('Invalid hosted SQLite configuration.');
 const endpoint=host.origin+'/v2/pipeline';
 async function pipeline(request){
  const response=await fetcher(endpoint,{method:'POST',headers:{Authorization:'Bearer '+authToken,'Content-Type':'application/json'},body:JSON.stringify({requests:[request,{type:'close'}]}),signal:AbortSignal.timeout(20000),redirect:'error'});
  if(!response.ok)throw Error('Persistent database HTTP '+response.status);
  const obj=await response.json(),r=obj.results?.[0];
  if(r?.type!=='ok')throw Error(r?.error?.code||'Persistent database request failed.');
  return r.response.result;
 }
 function prepare(query){let args=[];return {bind(...v){args=v;return this;},statement(){return sqlStatement(query,args);},async first(){return rows(await pipeline({type:'execute',stmt:sqlStatement(query,args,true)}))[0]??null;},async all(){return {results:rows(await pipeline({type:'execute',stmt:sqlStatement(query,args,true)}))};},async run(){return outcome(await pipeline({type:'execute',stmt:sqlStatement(query,args)}));}};}
 async function batch(statements){
  if(!statements.length)return [];
  const steps=[{stmt:sqlStatement('BEGIN IMMEDIATE')}];
  for(const s of statements)steps.push({condition:{type:'ok',step:steps.length-1},stmt:s.statement()});
  steps.push({condition:{type:'ok',step:steps.length-1},stmt:sqlStatement('COMMIT')});
  const commit=steps.length-1;
  steps.push({condition:{type:'not',cond:{type:'ok',step:commit}},stmt:sqlStatement('ROLLBACK')});
  const result=await pipeline({type:'batch',batch:{steps}});
  if(!result.step_results[commit]){const e=result.step_errors.find(Boolean);throw Error(e?.code||'Persistent transaction failed.');}
  return result.step_results.slice(1,commit).map(outcome);
 }
 return {prepare,batch,close(){}};
}
export async function openHostedDB({root,dbPath,env=process.env}){
 let db,persistent=false;
 if(env.TURSO_DATABASE_URL||env.TURSO_AUTH_TOKEN){
  db=remoteSQLite({url:env.TURSO_DATABASE_URL||'',authToken:env.TURSO_AUTH_TOKEN});persistent=true;
 }else{
  await mkdir(dirname(dbPath),{recursive:true});const sql=new DatabaseSync(dbPath);
  sql.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;');db=sqliteAdapter(sql);persistent=env.ORBIT_PERSISTENT_STORAGE==='1';
 }
 await db.prepare('CREATE TABLE IF NOT EXISTS local_migrations(name TEXT PRIMARY KEY)').run();
 for(const name of (await readdir(resolve(root,'drizzle'))).filter(p=>p.endsWith('.sql')).sort()){
  if(await db.prepare('SELECT name FROM local_migrations WHERE name=?').bind(name).first())continue;
  const statements=(await readFile(resolve(root,'drizzle',name),'utf8')).split(';').map(s=>s.trim()).filter(s=>s.replace(/--[^\n]*/g,'').trim());
  await db.batch([...statements.map(s=>db.prepare(s).bind()),db.prepare('INSERT INTO local_migrations VALUES(?)').bind(name)]);
 }
 return {db,persistent};
}
