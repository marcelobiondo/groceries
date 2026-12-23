import type {Database,Statement} from './api.ts';
import {deliverPush,vapidKeys,type Subscription,type PushOptions} from './push.ts';
import {displayNameFor} from './profile.ts';

import {SHARED_PUSH_QUIET_MS,SHARED_PUSH_MAX_MS} from './shared-notification-window.ts';
export {SHARED_PUSH_QUIET_MS,SHARED_PUSH_MAX_MS} from './shared-notification-window.ts';
const MAX_AGE_MS=60*60_000;
const MAX_BATCHES_PER_RUN=6;

/** These statements must follow the actual item insert in the same D1 batch.
 * Existing opt-in devices and members are selected at creation time; no backfill.
 */
export function sharedItemOutbox(db:Database,listId:string,purchaseId:string,itemId:string,actor:string,now=Date.now()):Statement[]{
 return [
  db.prepare(`INSERT INTO shared_push_batches(endpoint,list_id,purchase_id,actor,recipient,created_at,due_at)
   SELECT s.endpoint,p.list_id,p.id,author.email,m.email,?,?
   FROM items i JOIN purchases p ON p.id=i.purchase_id AND p.finished_at IS NULL
   JOIN members author ON author.list_id=p.list_id AND author.email=?
   JOIN members m ON m.list_id=p.list_id AND m.email<>author.email
   JOIN push_subscriptions s ON s.owner=m.email
   WHERE i.id=? AND p.id=? AND p.list_id=?
   ON CONFLICT(endpoint,recipient,actor,purchase_id) WHERE claimed_at IS NULL DO UPDATE SET
   due_at=MIN(MAX(shared_push_batches.due_at,excluded.due_at),shared_push_batches.created_at+?)`)
   .bind(now,now+SHARED_PUSH_QUIET_MS,actor,itemId,purchaseId,listId,SHARED_PUSH_MAX_MS),
  db.prepare(`INSERT OR IGNORE INTO shared_push_items(batch_id,item_id)
   SELECT b.id,i.id FROM shared_push_batches b
   JOIN push_subscriptions s ON s.endpoint=b.endpoint AND s.owner=b.recipient
   JOIN items i ON i.purchase_id=b.purchase_id AND i.id=?
   WHERE b.list_id=? AND b.purchase_id=? AND b.actor=? AND b.claimed_at IS NULL`)
   .bind(itemId,listId,purchaseId,actor)
 ];
}

type Addition=Subscription&{actor:string;list_id:string;list_name:string;item_name:string;item_count:number};
export function sharedItemMessage(actor:string,listName:string,names:string[],count:number){
 const summary=count<=3?new Intl.ListFormat('pt-BR',{style:'long',type:'conjunction'}).format(names):`${count} itens`;
 return `${actor} adicionou ${summary} na lista ${listName}.`;
}

export async function sendSharedItemNotifications(db:Database,options:PushOptions,profileNames?:string,now=new Date(),transport:typeof fetch=(input,init)=>globalThis.fetch(input,init)){
 const time=+now;
 // Expire old/abandoned batches. Claimed batches are never replayed: a lost
 // response could mean the push was delivered, and the user wants no spam.
 await db.prepare('DELETE FROM shared_push_batches WHERE created_at<=?').bind(time-MAX_AGE_MS).run();
 const due=(await db.prepare(`SELECT id FROM shared_push_batches WHERE claimed_at IS NULL AND due_at<=? ORDER BY due_at,id LIMIT ?`).bind(time,MAX_BATCHES_PER_RUN).all<{id:number}>()).results;
 if(!due.length)return {sent:0,failed:0,skipped:0};
 const keys=await vapidKeys(db);let sent=0,failed=0,skipped=0;
 for(const {id} of due){
  // A later addition can have moved the deadline. Claim only once, atomically.
  const claim=await db.prepare('UPDATE shared_push_batches SET claimed_at=? WHERE id=? AND claimed_at IS NULL AND due_at<=?').bind(time,id,time).run();
  if(!claim.meta.changes)continue;
  try{
   // Revalidate membership, device owner, active purchase and surviving items.
   const rows=(await db.prepare(`SELECT s.endpoint,s.owner,s.p256dh,s.auth,b.actor,b.list_id,l.name list_name,
    i.name item_name,COUNT(*) OVER() item_count
    FROM shared_push_batches b JOIN lists l ON l.id=b.list_id
    JOIN purchases p ON p.id=b.purchase_id AND p.list_id=l.id AND p.finished_at IS NULL
    JOIN members a ON a.list_id=l.id AND a.email=b.actor
    JOIN members m ON m.list_id=l.id AND m.email=b.recipient
    JOIN push_subscriptions s ON s.endpoint=b.endpoint AND s.owner=m.email AND s.owner<>a.email
    JOIN shared_push_items e ON e.batch_id=b.id JOIN items i ON i.id=e.item_id AND i.purchase_id=p.id
    WHERE b.id=? AND b.claimed_at=? ORDER BY e.rowid LIMIT 3`).bind(id,time).all<Addition>()).results;
   const row=rows[0];
   if(!row){skipped++;continue}
   const body=sharedItemMessage(displayNameFor(row.actor,profileNames),row.list_name,rows.map(r=>r.item_name),row.item_count);
   const status=await deliverPush(db,row,keys,{title:options.title,body,url:'/?list='+encodeURIComponent(row.list_id),tag:'shared-items-'+id},options,transport);
   if(status>=200&&status<300)sent++;
   else if(status===404||status===410)skipped++;
   else failed++;
  }catch{failed++}
  finally{await db.prepare('DELETE FROM shared_push_batches WHERE id=? AND claimed_at=?').bind(id,time).run()}
 }
 return {sent,failed,skipped};
}
