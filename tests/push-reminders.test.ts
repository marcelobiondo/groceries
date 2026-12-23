import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createECDH,randomBytes} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {adapter} from './sqlite-adapter.ts';
import {sendShoppingReminders} from '../worker/push-reminders.ts';
test('only current enrolled members receive one reminder per completed cycle; failures retry; active/nonrecurring stay silent',async()=>{
 const sql=new DatabaseSync(':memory:');
 for(const file of ['0001_initial.sql','0002_item_positions.sql','0003_recurrence_purchase_totals.sql','0004_web_push.sql'])sql.exec(readFileSync('migrations/'+file,'utf8'));
 const db=adapter(sql);
 function subscribe(owner:string,endpoint:string){
  const ecdh=createECDH('prime256v1');ecdh.generateKeys();sql.prepare('INSERT INTO push_subscriptions(endpoint,owner,p256dh,auth,created_at) VALUES(?,?,?,?,?)').run('https://fcm.googleapis.com/fcm/send/'+endpoint,owner,ecdh.getPublicKey().toString('base64url'),randomBytes(16).toString('base64url'),'2026-12-17T13:00:00Z');
 }
 for(const [id,recurring] of [['due',1],['active',1],['future',1],['once',0]] as const){
  sql.prepare('INSERT INTO lists(id,name,recurring,owner_email) VALUES(?,?,?,?)').run(id,id,recurring,'a');
  sql.prepare("INSERT INTO members VALUES(?,?,'owner')").run(id,'a');
  sql.prepare('INSERT INTO list_recurrences VALUES(?,?)').run(id,'week');
  sql.prepare('INSERT INTO purchases(id,list_id,started_at,finished_at) VALUES(?,?,?,?)').run(id+'-p',id,'2026-12-18T09:00:00Z',id==='future'?'2026-12-23T13:00:00Z':'2026-12-18T13:00:00Z');
 }
 sql.prepare("INSERT INTO purchases(id,list_id) VALUES('active-next','active')").run();
 sql.prepare("INSERT INTO members VALUES('due','b','member')").run();
 subscribe('a','a1');subscribe('b','b1');subscribe('c','c1');
 const options={title:'Groceries',origin:'https://groceries.marcelobiondo.com.br'},now=new Date('2026-12-23T12:00:00Z');
 const seen:string[]=[];
 const transport=async(url:RequestInfo|URL)=>{seen.push(String(url));return new Response(null,{status:String(url).endsWith('/b1')?503:201})};
 assert.deepEqual(await sendShoppingReminders(db,options,now,transport as typeof fetch),{sent:1,failed:1});
 assert.equal(seen.length,2);
 seen.length=0;
 assert.deepEqual(await sendShoppingReminders(db,options,now,async(url)=>{seen.push(String(url));return new Response(null,{status:201})}),{sent:1,failed:0});
 assert.equal(seen.length,1);assert.ok(seen[0].endsWith('/b1'));
 assert.deepEqual(await sendShoppingReminders(db,options,now,transport as typeof fetch),{sent:0,failed:0});
 sql.prepare("INSERT INTO purchases(id,list_id) VALUES('due-next','due')").run();
 sql.prepare("DELETE FROM push_subscriptions WHERE owner='a'").run();
 sql.prepare("DELETE FROM members WHERE email='b'").run();
 assert.deepEqual(await sendShoppingReminders(db,options,new Date('2026-12-28T12:00:00Z'),transport as typeof fetch),{sent:0,failed:0});
});
