import {handlePush} from './push.ts';
import {sharedItemOutbox} from './push-shared-items.ts';
import {notificationPage,unreadNotifications,sharedInboxOutbox} from './notifications.ts';
import {UNITS,type Identity,type ListSummary,type Purchase,type Item,type Member} from '../src/model.ts';
import {RECURRENCES,DEFAULT_RECURRENCE,type Recurrence} from '../src/recurrence.ts';
import {validTotalCents} from '../src/money.ts';
export interface Statement {bind(...args:unknown[]):Statement; first<T=Record<string,unknown>>():Promise<T|null>;all<T=Record<string,unknown>>():Promise<{results:T[]}>;run():Promise<{meta:{changes?:number}}> }
export interface Database {prepare(sql:string):Statement;batch(statements:Statement[]):Promise<unknown[]>}
export type Env={DB:Database;ACCESS_TEAM_DOMAIN?:string;ACCESS_AUD?:string;PROFILE_NAMES?:string;ASSETS?:{fetch(req:Request):Promise<Response>}};
class HttpError extends Error {status:number;constructor(status:number,message:string){super(message);this.status=status}}
const fail=(status:number,message:string):never=>{throw new HttpError(status,message)};
export const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
export const reject=(status:number,error:string)=>json({error},status);
function requiredString(v:unknown,max:number,label:string){if(typeof v!=='string'||!v.trim()||v.trim().length>max) return fail(400,label);return v.trim()}
function email(v:unknown){const e=requiredString(v,254,'Informe um e-mail válido.').toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))fail(400,'Informe um e-mail válido.');return e}
function itemInput(v:Record<string,unknown>){const name=requiredString(v.name,120,'Informe o nome do item.');if(typeof v.quantity!=='number'||!Number.isFinite(v.quantity)||v.quantity<=0||v.quantity>100000)fail(400,'Informe uma quantidade válida.');if(!UNITS.includes(v.unit as typeof UNITS[number]))fail(400,'Unidade inválida.');return {name,quantity:v.quantity,unit:v.unit}}
async function body(req:Request):Promise<Record<string,unknown>>{if(!req.headers.get('content-type')?.includes('application/json'))fail(415,'Formato inválido.');const reader=req.body?.getReader();if(!reader)return fail(400,'Dados ausentes.');const decoder=new TextDecoder();let text='',size=0;while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>65536){await reader.cancel();fail(413,'Dados muito grandes.')}text+=decoder.decode(value,{stream:true})}text+=decoder.decode();try{const v=JSON.parse(text);if(!v||typeof v!=='object'||Array.isArray(v))throw Error();return v}catch{return fail(400,'Dados inválidos.')}}
function recurrenceInput(v:Record<string,unknown>,previous:Recurrence|null=null):Recurrence|null{
 if(v.recurring!==true)return null;
 if(v.recurrence===undefined)return previous??DEFAULT_RECURRENCE;
 if(!RECURRENCES.includes(v.recurrence as Recurrence))return fail(400,'Escolha um intervalo de recorrência válido.');
 return v.recurrence as Recurrence;
}
const summarySQL=`SELECT l.id,l.name,l.recurring,l.created_at,m.role,
 CASE WHEN l.recurring=1 THEN COALESCE((SELECT interval FROM list_recurrences WHERE list_id=l.id),'month') ELSE NULL END recurrence,
 (SELECT COUNT(*) FROM members WHERE list_id=l.id) members,
 (SELECT id FROM purchases WHERE list_id=l.id AND finished_at IS NULL) active_id,
 (SELECT id FROM purchases WHERE list_id=l.id AND finished_at IS NOT NULL ORDER BY finished_at DESC,id DESC LIMIT 1) last_id,
 (SELECT finished_at FROM purchases WHERE list_id=l.id AND finished_at IS NOT NULL ORDER BY finished_at DESC,id DESC LIMIT 1) last_finished_at,
 (SELECT total_cents FROM purchase_totals WHERE purchase_id=(SELECT id FROM purchases WHERE list_id=l.id AND finished_at IS NOT NULL ORDER BY finished_at DESC,id DESC LIMIT 1)) last_total_cents,
 (SELECT COUNT(*) FROM items WHERE purchase_id=(SELECT id FROM purchases WHERE list_id=l.id AND finished_at IS NOT NULL ORDER BY finished_at DESC,id DESC LIMIT 1)) last_total,
 (SELECT COUNT(*) FROM items WHERE checked=1 AND purchase_id=(SELECT id FROM purchases WHERE list_id=l.id AND finished_at IS NOT NULL ORDER BY finished_at DESC,id DESC LIMIT 1)) last_checked,
 (SELECT COUNT(*) FROM items WHERE purchase_id=COALESCE((SELECT id FROM purchases WHERE list_id=l.id AND finished_at IS NULL),(SELECT id FROM purchases WHERE list_id=l.id ORDER BY finished_at DESC,id DESC LIMIT 1))) total,
 (SELECT COUNT(*) FROM items WHERE checked=1 AND purchase_id=COALESCE((SELECT id FROM purchases WHERE list_id=l.id AND finished_at IS NULL),(SELECT id FROM purchases WHERE list_id=l.id ORDER BY finished_at DESC,id DESC LIMIT 1))) checked
 FROM lists l JOIN members m ON m.list_id=l.id WHERE m.email=?`;
const purchaseSQL=`SELECT p.id,p.started_at,p.finished_at,(SELECT total_cents FROM purchase_totals WHERE purchase_id=p.id) total_cents,COUNT(i.id) total,COALESCE(SUM(i.checked),0) checked FROM purchases p LEFT JOIN items i ON i.purchase_id=p.id WHERE p.list_id=? GROUP BY p.id ORDER BY p.started_at DESC,p.id DESC`;
// Unpositioned items (including legacy and newly added items) append in creation order.
const itemOrder='pos.position IS NULL,pos.position,i.created_at,i.id';
const now=()=>new Date().toISOString();
export async function handleApi(req:Request,env:Env,identity:Identity):Promise<Response>{
 const db=env.DB,who=identity.email;
 const st=(q:string,...a:unknown[])=>db.prepare(q).bind(...a);
 const listFor=async(id:string)=>{const r=await st(summarySQL+' AND l.id=?',who,id).first<ListSummary>();return r??fail(404,'Lista não encontrada.')};
 const own=(l:ListSummary)=>{if(l.role!=='owner')fail(403,'Somente o dono pode fazer isso.')};
 const changed=async(s:Statement)=>{const r=await s.run();if(!r.meta.changes)fail(409,'A compra mudou. Atualize a lista e tente novamente.')};
 // Every item mutation checks membership and active purchase inside the write, not merely before it.
 const activeGuard=`EXISTS(SELECT 1 FROM purchases p JOIN members m ON m.list_id=p.list_id WHERE p.id=? AND p.list_id=? AND p.finished_at IS NULL AND m.email=?)`;
 try {
  const url=new URL(req.url),parts=url.pathname.split('/').filter(Boolean),method=req.method;
  if(!['GET','POST','PATCH','DELETE'].includes(method))return reject(405,'Método não permitido.');
  if(method!=='GET'&&req.headers.has('origin')&&req.headers.get('origin')!==url.origin)return reject(403,'Origem não permitida.');
  if(url.pathname.startsWith('/api/push/'))return await handlePush(req,db,who,{title:'Groceries',origin:'https://groceries.marcelobiondo.com.br'},body);
  if(parts.length===2&&parts[1]==='me'&&method==='GET')return json(identity);
  if(parts[1]==='notifications'){
   if(parts.length===3&&parts[2]==='count'&&method==='GET')return json({unread:await unreadNotifications(db,who)});
   if(parts.length===3&&parts[2]==='open'&&method==='POST'&&req.headers.get('origin')===url.origin)return json(await notificationPage(db,who,null,true));
   if(parts.length===2&&method==='GET'){const raw=url.searchParams.get('before'),before=raw===null?null:Number(raw);if(before!==null&&(!Number.isSafeInteger(before)||before<=0))return reject(400,'Página inválida.');return json(await notificationPage(db,who,before));}
   return reject(404,'Não encontrado.');
  }
  if(parts[1]!=='lists')return reject(404,'Não encontrado.');
  if(parts.length===2&&method==='GET')return json((await st(summarySQL+' ORDER BY l.created_at DESC',who).all<ListSummary>()).results);
  if(parts.length===2&&method==='POST'){
   const v=await body(req),name=requiredString(v.name,80,'Informe o nome da lista.'),id=crypto.randomUUID(),pid=crypto.randomUUID(),recurrence=recurrenceInput(v);
   await db.batch([st('INSERT INTO lists(id,name,recurring,owner_email) VALUES(?,?,?,?)',id,name,recurrence?1:0,who),st("INSERT INTO members VALUES(?,?,'owner')",id,who),st('INSERT INTO purchases(id,list_id) VALUES(?,?)',pid,id),...(recurrence?[st('INSERT INTO list_recurrences(list_id,interval) VALUES(?,?)',id,recurrence)]:[])]);
   return json({id},201);
  }
  const id=parts[2];if(!id)return reject(404,'Não encontrado.');
  const list=await listFor(id);
  if(parts.length===3&&method==='GET'){
   const purchases=(await st(purchaseSQL,id).all<Purchase>()).results;
   const requested=url.searchParams.get('purchase'),purchase=requested?purchases.find(p=>p.id===requested):purchases.find(p=>!p.finished_at)||purchases[0];
   if(requested&&!purchase)return reject(404,'Compra não encontrada.');
   const members=(await st('SELECT email,role FROM members WHERE list_id=? ORDER BY role DESC,email',id).all<Member>()).results;
   const items=purchase?(await st('SELECT i.id,i.name,i.quantity,i.unit,i.checked,i.checked_by FROM items i LEFT JOIN item_positions pos ON pos.item_id=i.id WHERE i.purchase_id=? ORDER BY '+itemOrder,purchase.id).all<Item>()).results:[];
   return json({list,purchases,members,purchase:purchase??null,items});
  }
  if(parts.length===3&&method==='PATCH'){
   own(list);const v=await body(req),recurrence=recurrenceInput(v,list.recurrence);
   await db.batch([st('UPDATE lists SET name=?,recurring=? WHERE id=? AND owner_email=?',requiredString(v.name,80,'Informe o nome da lista.'),recurrence?1:0,id,who),
    recurrence?st('INSERT INTO list_recurrences(list_id,interval) SELECT id,? FROM lists WHERE id=? AND owner_email=? ON CONFLICT(list_id) DO UPDATE SET interval=excluded.interval',recurrence,id,who):st('DELETE FROM list_recurrences WHERE list_id=? AND EXISTS(SELECT 1 FROM lists WHERE id=? AND owner_email=?)',id,id,who)]);
   return json({ok:true});
  }
  if(parts.length===3&&method==='DELETE'){own(list);await st('DELETE FROM lists WHERE id=? AND owner_email=?',id,who).run();return json({ok:true})}
  if(parts.length===4&&parts[3]==='members'&&method==='POST'){
   own(list);const e=email((await body(req)).email);await st("INSERT OR IGNORE INTO members SELECT id,?,'member' FROM lists WHERE id=? AND owner_email=?",e,id,who).run();return json({ok:true});
  }
  if(parts.length===4&&parts[3]==='members'&&method==='DELETE'){
   own(list);const e=email((await body(req)).email);await st("DELETE FROM members WHERE list_id=? AND email=? AND role='member' AND EXISTS(SELECT 1 FROM lists WHERE id=? AND owner_email=?)",id,e,id,who).run();return json({ok:true});
  }
  if(parts.length===4&&parts[3]==='purchases'&&method==='POST'){
   if(list.active_id)fail(409,'Já existe uma compra em andamento.');
   if(!list.recurring)fail(409,'Ative a recorrência para iniciar outra compra.');
   const v=await body(req),selected=v.itemIds??[];if(!Array.isArray(selected)||selected.length>1000||selected.some(x=>typeof x!=='string')||new Set(selected).size!==selected.length)return fail(400,'Seleção inválida.');
   const pid=crypto.randomUUID(),last=list.last_id;
   const previous=last?(await st('SELECT i.id,i.name,i.quantity,i.unit FROM items i LEFT JOIN item_positions pos ON pos.item_id=i.id WHERE i.purchase_id=? AND i.checked=1 ORDER BY '+itemOrder,last).all<Item>()).results:[];
   const chosen=previous.filter(i=>(selected as string[]).includes(i.id));
   if(chosen.length!==selected.length)fail(400,'Selecione itens da última compra.');
   try{await db.batch([st('INSERT INTO purchases(id,list_id) SELECT ?,l.id FROM lists l JOIN members m ON m.list_id=l.id WHERE l.id=? AND m.email=? AND l.recurring=1',pid,id,who),...chosen.flatMap((i,index)=>{const itemId=crypto.randomUUID();return [st('INSERT INTO items(id,purchase_id,name,quantity,unit) VALUES(?,?,?,?,?)',itemId,pid,i.name,i.quantity,i.unit),st('INSERT INTO item_positions(item_id,position) VALUES(?,?)',itemId,index)]})]);}catch{return reject(409,'Não foi possível iniciar outra compra. Atualize a lista.')}
   return json({id:pid},201);
  }
  if(parts[3]!=='purchases'||!parts[4])return reject(404,'Não encontrado.');
  const pid=parts[4];
  if(parts.length===6&&parts[5]==='finish'&&method==='POST'){
   // Old clients can still finalize without a body. The optional BRL total
   // is inserted in the same transaction and can never overwrite history.
   const v=req.body&&req.headers.get('content-type')?.includes('application/json')?await body(req):{};
   const cents=v.totalCents??null;
   if(cents!==null&&!validTotalCents(cents))return fail(400,'Informe um valor total válido em reais.');
   const finish=st('UPDATE purchases SET finished_at=? WHERE id=? AND list_id=? AND finished_at IS NULL AND EXISTS(SELECT 1 FROM members WHERE list_id=? AND email=?)',now(),pid,id,id,who);
   if(cents===null)await changed(finish);
   else{
    const result=await db.batch([st('INSERT INTO purchase_totals(purchase_id,total_cents) SELECT p.id,? FROM purchases p JOIN members m ON m.list_id=p.list_id WHERE p.id=? AND p.list_id=? AND p.finished_at IS NULL AND m.email=?',cents,pid,id,who),finish]);
    if(!(result[1] as {meta?:{changes?:number}})?.meta?.changes)return fail(409,'A compra mudou. Atualize a lista e tente novamente.');
   }
   return json({ok:true});
  }
  if(parts[5]!=='items')return reject(404,'Não encontrado.');
  if(parts.length===6&&method==='POST'){
   const v=itemInput(await body(req));const itemId=crypto.randomUUID();
   const eventTime=Date.now();
   const result=await db.batch([st('INSERT INTO items(id,purchase_id,name,quantity,unit) SELECT ?,?,?,?,? WHERE '+activeGuard,itemId,pid,v.name,v.quantity,v.unit,pid,id,who),...sharedItemOutbox(db,id,pid,itemId,who,eventTime),...sharedInboxOutbox(db,id,pid,itemId,identity,eventTime)]);
   if(!(result[0] as {meta?:{changes?:number}})?.meta?.changes)return fail(409,'A compra mudou. Atualize a lista e tente novamente.');
   return json({id:itemId},201);
  }
  if(parts.length===7&&parts[6]==='order'&&method==='PATCH'){
   const v=await body(req),expected=v.expectedIds,desired=v.itemIds;
   const validIds=(ids:unknown):ids is string[]=>Array.isArray(ids)&&ids.length>0&&ids.length<=1000&&ids.every(x=>typeof x==='string'&&x.length<=64)&&new Set(ids).size===ids.length;
   if(!validIds(expected)||!validIds(desired)||expected.length!==desired.length||desired.some(x=>!expected.includes(x)))return fail(400,'Ordem de itens inválida.');
   // One atomic write: reject stale orders, foreign items, checked-item moves,
   // finished purchases and users whose membership was removed mid-request.
   const q=`WITH current_order AS (
     SELECT i.id,i.checked,ROW_NUMBER() OVER (ORDER BY ${itemOrder})-1 AS idx
     FROM items i LEFT JOIN item_positions pos ON pos.item_id=i.id WHERE i.purchase_id=?
    ), expected AS (SELECT CAST(key AS INTEGER) idx,value id FROM json_each(?)),
    desired AS (SELECT CAST(key AS INTEGER) idx,value id FROM json_each(?))
    INSERT INTO item_positions(item_id,position)
    SELECT d.id,d.idx FROM desired d WHERE
      (SELECT COUNT(*) FROM current_order)=(SELECT COUNT(*) FROM expected)
      AND NOT EXISTS(SELECT 1 FROM current_order c LEFT JOIN expected e ON e.idx=c.idx WHERE e.id IS NULL OR e.id<>c.id)
      AND NOT EXISTS(SELECT 1 FROM current_order c JOIN desired d ON d.idx=c.idx WHERE c.checked=1 AND d.id<>c.id)
      AND ${activeGuard}
    ON CONFLICT(item_id) DO UPDATE SET position=excluded.position`;
   await changed(st(q,pid,JSON.stringify(expected),JSON.stringify(desired),pid,id,who));
   return json({ok:true});
  }
  if(parts.length===7&&method==='PATCH'){
   const v=await body(req),iid=parts[6];
   if(typeof v.checked==='boolean')await changed(st('UPDATE items SET checked=?,checked_by=? WHERE id=? AND purchase_id=? AND '+activeGuard,v.checked?1:0,v.checked?who:null,iid,pid,pid,id,who));
   else {const item=itemInput(v);await changed(st('UPDATE items SET name=?,quantity=?,unit=? WHERE id=? AND purchase_id=? AND '+activeGuard,item.name,item.quantity,item.unit,iid,pid,pid,id,who));}
   return json({ok:true});
  }
  if(parts.length===7&&method==='DELETE'){await changed(st('DELETE FROM items WHERE id=? AND purchase_id=? AND '+activeGuard,parts[6],pid,pid,id,who));return json({ok:true})}
  return reject(404,'Não encontrado.');
 }catch(e){if(e instanceof HttpError)return reject(e.status,e.message);console.error('Groceries API error',e instanceof Error?e.name:'unknown');return reject(500,'Não foi possível concluir. Tente novamente.')}
}
