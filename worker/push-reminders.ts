import type {Database} from './api.ts';
import {REMINDER_DAYS,reviewFor,type Recurrence} from '../src/recurrence.ts';
import {deliverPush,vapidKeys,type Subscription,type PushOptions} from './push.ts';
type Candidate=Subscription&{list_id:string; name:string;recurrence:Recurrence;last_id:string;last_finished_at:string;active_id:null};
export async function sendShoppingReminders(db:Database,options:PushOptions,now=new Date(),transport:typeof fetch=(input,init)=>globalThis.fetch(input,init)){
 // Only current members, recurring lists with a completed cycle, and no new purchase.
 const rows=(await db.prepare(`WITH due AS (
  SELECT l.id list_id,l.name,COALESCE(r.interval,'month') recurrence,m.email,
   (SELECT p.id FROM purchases p WHERE p.list_id=l.id AND p.finished_at IS NOT NULL ORDER BY p.finished_at DESC,p.id DESC LIMIT 1) last_id
  FROM lists l JOIN members m ON m.list_id=l.id LEFT JOIN list_recurrences r ON r.list_id=l.id
  WHERE l.recurring=1 AND NOT EXISTS(SELECT 1 FROM purchases a WHERE a.list_id=l.id AND a.finished_at IS NULL)
 )
 SELECT s.endpoint,s.owner,s.p256dh,s.auth,d.list_id,d.name,d.recurrence,d.last_id,p.finished_at last_finished_at,NULL active_id
 FROM due d JOIN purchases p ON p.id=d.last_id JOIN push_subscriptions s ON s.owner=d.email
 WHERE NOT EXISTS(SELECT 1 FROM push_deliveries x WHERE x.endpoint=s.endpoint AND x.cycle=d.list_id||':'||d.last_id)
 ORDER BY p.finished_at,d.list_id,s.endpoint`).all<Candidate>()).results;
 const due=rows.filter(row=>{const review=reviewFor(row,now);return review&&review.days<=REMINDER_DAYS}).slice(0,30);
 if(!due.length)return {sent:0,failed:0};
 const keys=await vapidKeys(db);
 let sent=0,failed=0;
 for(const row of due){
  const cycle=row.list_id+':'+row.last_id;
  // The claim prevents repeated sends across cron retries. Re-check membership, active cycle and opt-in atomically.
  const result=await db.prepare(`INSERT OR IGNORE INTO push_deliveries(endpoint,cycle,sent_at)
   SELECT s.endpoint,?,? FROM push_subscriptions s JOIN members m ON m.email=s.owner JOIN lists l ON l.id=m.list_id
   WHERE s.endpoint=? AND s.owner=? AND l.id=? AND l.recurring=1 AND NOT EXISTS(SELECT 1 FROM purchases WHERE list_id=l.id AND finished_at IS NULL)
   AND (SELECT id FROM purchases WHERE list_id=l.id AND finished_at IS NOT NULL ORDER BY finished_at DESC,id DESC LIMIT 1)=?`).bind(cycle,now.toISOString(),row.endpoint,row.owner,row.list_id,row.last_id).run();
  if(!result.meta.changes)continue;
  try{
   const status=await deliverPush(db,row,keys,{title:'Groceries',body:'Tá na hora de revisar sua lista '+row.name+'.',url:'/?list='+encodeURIComponent(row.list_id),tag:'review-'+row.list_id},options,transport);
   if(status>=200&&status<300){sent++;continue}
   if(status===404||status===410)continue;
   failed++;
  }catch{failed++}
  // Transient failures are eligible for next day's run.
  await db.prepare('DELETE FROM push_deliveries WHERE endpoint=? AND cycle=?').bind(row.endpoint,cycle).run();
 }
 return {sent,failed};
}
