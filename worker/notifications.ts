import type {Database,Statement} from './api.ts';
import type {Identity,NotificationEntry,NotificationPage} from '../src/model.ts';
import {REMINDER_DAYS,reviewFor,type Recurrence} from '../src/recurrence.ts';
import {SHARED_PUSH_QUIET_MS,SHARED_PUSH_MAX_MS} from './shared-notification-window.ts';

const PAGE_SIZE=30;
export async function unreadNotifications(db:Database,owner:string){
 const row=await db.prepare('SELECT COUNT(*) n FROM notifications WHERE owner=? AND read_at IS NULL').bind(owner).first<{n:number}>();return row?.n??0;
}
export async function notificationPage(db:Database,owner:string,before:number|null=null,markRead=false):Promise<NotificationPage>{
 // Never return other accounts' rows or a destination/content for a revoked list.
 const access="EXISTS(SELECT 1 FROM members m WHERE m.list_id=n.list_id AND m.email=n.owner)";
 const rows=(await db.prepare(`SELECT n.id,n.kind,CASE WHEN ${access} THEN n.list_id ELSE NULL END list_id,
  CASE WHEN n.kind='test' OR ${access} THEN n.body ELSE 'Esta lista não está mais disponível.' END body,n.created_at,n.read_at
  FROM notifications n WHERE n.owner=? AND (? IS NULL OR n.id<?) ORDER BY n.id DESC LIMIT ?`).bind(owner,before,before,PAGE_SIZE+1).all<NotificationEntry>()).results;
 const entries=rows.slice(0,PAGE_SIZE);
 if(markRead&&entries.length){
  // Mark the entire history up to the snapshot, never a concurrently arriving notification.
  const at=new Date().toISOString();await db.prepare('UPDATE notifications SET read_at=? WHERE owner=? AND id<=? AND read_at IS NULL').bind(at,owner,entries[0].id).run();
  for(const entry of entries)entry.read_at??=at;
 }
 return {entries,unread:await unreadNotifications(db,owner),nextBefore:rows.length>PAGE_SIZE?entries.at(-1)!.id:null};
}
export async function recordTestNotification(db:Database,owner:string,body:string){
 await db.prepare("INSERT INTO notifications(owner,source_key,kind,body,created_at) VALUES(?,?,'test',?,?)").bind(owner,'test:'+crypto.randomUUID(),body,new Date().toISOString()).run();
}

/** Queue the logical account event even if no device has push enabled. Must run
 * within the same DB.batch as the item mutation and the per-device outbox. */
export function sharedInboxOutbox(db:Database,listId:string,purchaseId:string,itemId:string,actor:Identity,now:number):Statement[]{
 return [db.prepare(`INSERT INTO inbox_shared_batches(list_id,purchase_id,actor,actor_name,recipient,created_at,due_at)
  SELECT p.list_id,p.id,a.email,?,m.email,?,? FROM items i JOIN purchases p ON p.id=i.purchase_id AND p.finished_at IS NULL
  JOIN members a ON a.list_id=p.list_id AND a.email=? JOIN members m ON m.list_id=p.list_id AND m.email<>a.email
  WHERE i.id=? AND p.id=? AND p.list_id=?
  ON CONFLICT(purchase_id,actor,recipient) DO UPDATE SET due_at=MIN(MAX(inbox_shared_batches.due_at,excluded.due_at),inbox_shared_batches.created_at+?),actor_name=excluded.actor_name`)
  .bind(actor.displayName,now,now+SHARED_PUSH_QUIET_MS,actor.email,itemId,purchaseId,listId,SHARED_PUSH_MAX_MS),
  db.prepare(`INSERT OR IGNORE INTO inbox_shared_items(batch_id,item_id) SELECT b.id,i.id FROM inbox_shared_batches b JOIN items i ON i.purchase_id=b.purchase_id AND i.id=? WHERE b.list_id=? AND b.purchase_id=? AND b.actor=?`).bind(itemId,listId,purchaseId,actor.email)];
}

// Finish a bounded set of batches in a single transaction. Stable source keys and
// the transactional insert/delete guarantee one history entry per recipient.
export async function publishSharedInbox(db:Database,now=new Date()){
 const ready='SELECT id FROM inbox_shared_batches WHERE due_at<=? ORDER BY due_at,id LIMIT 100';
 const result=await db.batch([db.prepare(`WITH ready AS (${ready}), ordered AS (
  SELECT b.id,b.recipient,b.actor_name,b.list_id,l.name list_name,i.name item_name,
   ROW_NUMBER() OVER (PARTITION BY b.id ORDER BY e.rowid) pos
  FROM ready r JOIN inbox_shared_batches b ON b.id=r.id JOIN lists l ON l.id=b.list_id
  JOIN purchases p ON p.id=b.purchase_id AND p.list_id=l.id AND p.finished_at IS NULL
  JOIN members a ON a.list_id=l.id AND a.email=b.actor JOIN members m ON m.list_id=l.id AND m.email=b.recipient
  JOIN inbox_shared_items e ON e.batch_id=b.id JOIN items i ON i.id=e.item_id AND i.purchase_id=p.id
 ), grouped AS (
 SELECT id,recipient,actor_name,list_id,list_name,COUNT(*) n,
 MAX(CASE WHEN pos=1 THEN item_name END) a,MAX(CASE WHEN pos=2 THEN item_name END) b,MAX(CASE WHEN pos=3 THEN item_name END) c
 FROM ordered GROUP BY id,recipient,actor_name,list_id,list_name
 ) INSERT OR IGNORE INTO notifications(owner,source_key,kind,list_id,body,created_at)
 SELECT recipient,'shared:'||id,'shared_items',list_id,actor_name||' adicionou '||CASE n WHEN 1 THEN a WHEN 2 THEN a||' e '||b WHEN 3 THEN a||', '||b||' e '||c ELSE n||' itens' END||' na lista '||list_name||'.',? FROM grouped ORDER BY id`)
 .bind(+now,now.toISOString()),db.prepare(`DELETE FROM inbox_shared_batches WHERE id IN (${ready})`).bind(+now)]);
 return (result[0] as {meta?:{changes?:number}}).meta?.changes??0;
}

type Review={owner:string;list_id:string;name:string;recurrence:Recurrence;last_id:string;last_finished_at:string;active_id:null};
export async function publishReviewInbox(db:Database,now=new Date()){
 const rows=(await db.prepare(`WITH due AS (
 SELECT l.id list_id,l.name,COALESCE(r.interval,'month') recurrence,m.email owner,
 (SELECT p.id FROM purchases p WHERE p.list_id=l.id AND p.finished_at IS NOT NULL ORDER BY p.finished_at DESC,p.id DESC LIMIT 1) last_id
 FROM lists l JOIN members m ON m.list_id=l.id LEFT JOIN list_recurrences r ON r.list_id=l.id
 WHERE l.recurring=1 AND NOT EXISTS(SELECT 1 FROM purchases a WHERE a.list_id=l.id AND a.finished_at IS NULL)
 ) SELECT d.*,p.finished_at last_finished_at,NULL active_id FROM due d JOIN purchases p ON p.id=d.last_id
 WHERE NOT EXISTS(SELECT 1 FROM notifications n WHERE n.owner=d.owner AND n.source_key='review:'||d.list_id||':'||d.last_id)`).all<Review>()).results;
 const due=rows.filter(row=>{const review=reviewFor(row,now);return review&&review.days<=REMINDER_DAYS});let count=0;
 for(let i=0;i<due.length;i+=20){
  const result=await db.batch(due.slice(i,i+20).map(row=>db.prepare(`INSERT OR IGNORE INTO notifications(owner,source_key,kind,list_id,body,created_at)
   SELECT m.email,?,'review',l.id,'Tá na hora de revisar sua lista '||l.name||'.',? FROM lists l JOIN members m ON m.list_id=l.id
   WHERE l.id=? AND m.email=? AND l.recurring=1 AND NOT EXISTS(SELECT 1 FROM purchases a WHERE a.list_id=l.id AND a.finished_at IS NULL)
   AND (SELECT p.id FROM purchases p WHERE p.list_id=l.id AND p.finished_at IS NOT NULL ORDER BY p.finished_at DESC,p.id DESC LIMIT 1)=?`)
   .bind('review:'+row.list_id+':'+row.last_id,now.toISOString(),row.list_id,row.owner,row.last_id)));
  count+=result.reduce<number>((n,r)=>n+((r as {meta?:{changes?:number}}).meta?.changes??0),0);
 }
 return count;
}
