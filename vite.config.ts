import {defineConfig} from 'vite';
import {resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,readFileSync} from 'node:fs';
import {adapter} from './tests/sqlite-adapter.ts';
import {handleApi} from './worker/api.ts';
// Local development only; this plugin is never part of the deployed Worker.
export default defineConfig({resolve:{alias:{'~@ibm/plex':resolve('node_modules/@ibm/plex')}},plugins:[{name:'groceries-local-api',configureServer(server){
 mkdirSync('.local',{recursive:true});const sqlite=new DatabaseSync('.local/groceries.sqlite');
 if(!sqlite.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='lists'").get())sqlite.exec(readFileSync('migrations/0001_initial.sql','utf8'));
 sqlite.exec(readFileSync('migrations/0002_item_positions.sql','utf8'));
 sqlite.exec(readFileSync('migrations/0003_recurrence_purchase_totals.sql','utf8'));
 sqlite.exec(readFileSync('migrations/0004_web_push.sql','utf8'));
 sqlite.exec(readFileSync('migrations/0005_shared_item_push.sql','utf8'));
 sqlite.exec(readFileSync('migrations/0006_notification_center.sql','utf8'));
 const env={DB:adapter(sqlite)};
 server.middlewares.use(async(req,res,next)=>{
  if(!req.url?.startsWith('/api/'))return next();
  const chunks:Buffer[]=[];for await(const chunk of req)chunks.push(Buffer.from(chunk));
  const base='http://'+req.headers.host;const headers=new Headers();for(const [key,value] of Object.entries(req.headers))if(value)headers.set(key,Array.isArray(value)?value.join(','):value);
  const r=await handleApi(new Request(base+req.url,{method:req.method,headers,body:['GET','HEAD'].includes(req.method||'GET')?undefined:Buffer.concat(chunks)}),env,{email:'demo@example.test',displayName:'Demo'});
  res.statusCode=r.status;r.headers.forEach((v,k)=>res.setHeader(k,v));res.end(await r.text())
 });
}}]});
