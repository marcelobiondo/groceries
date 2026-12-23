import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {adapter} from './sqlite-adapter.ts';
import {handleApi} from '../worker/api.ts';
import {publishSharedInbox,publishReviewInbox,recordTestNotification} from '../worker/notifications.ts';
import {SHARED_PUSH_QUIET_MS} from '../worker/shared-notification-window.ts';
const origin='https://groceries.marcelobiondo.com.br';
const a={email:'a@example.test',displayName:'Marcelo'},b={email:'b@example.test',displayName:'Gabi'},c={email:'c@example.test',displayName:'Outra pessoa'},outsider={email:'x@example.test',displayName:'Externo'};
function fixture(){
 const sql=new DatabaseSync(':memory:');for(const file of readdirSync('migrations').filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync('migrations/'+file,'utf8'));
 const db=adapter(sql);
 async function call(path:string,method='GET',data?:unknown,person=a,status=200,requestOrigin=origin){
  const response=await handleApi(new Request(origin+'/api/'+path,{method,headers:{origin:requestOrigin,'content-type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)}),{DB:db},person);
  const v=await response.json();assert.equal(response.status,status,JSON.stringify(v));return v;
 }
 async function list(){const {id}=await call('lists','POST',{name:'Viagem',recurring:true,recurrence:'week'},a,201),base='lists/'+id,purchase=(await call(base)).purchase.id;for(const person of [b,c])await call(base+'/members','POST',{email:person.email});return {id,base,purchase,items:base+'/purchases/'+purchase+'/items'}}
 const add=(path:string,name:string)=>call(path,'POST',{name,quantity:1,unit:'un'},a,201);
 return {sql,db,call,list,add};
}
test('account inbox groups shared additions independently of devices and marks only the authenticated account as read',async t=>{
 const {sql,db,call,list,add}=fixture();let ms=Date.now();t.mock.method(Date,'now',()=>ms);
 const l=await list();
 // Two devices for Gabi, none for the third member; history is account based.
 for(const id of ['one','two'])sql.prepare('INSERT INTO push_subscriptions(endpoint,owner,p256dh,auth,created_at) VALUES(?,?,?,?,?)').run('https://web.push.apple.com/'+id,b.email,'key','auth',new Date().toISOString());
 await add(l.items,'Leite');ms+=30000;await add(l.items,'Pão');await add(l.items,'Queijo');
 assert.equal(await publishSharedInbox(db,new Date(ms+SHARED_PUSH_QUIET_MS-1)),0);
 assert.equal(await publishSharedInbox(db,new Date(ms+SHARED_PUSH_QUIET_MS)),2);
 assert.equal(await publishSharedInbox(db,new Date(ms+SHARED_PUSH_QUIET_MS)),0);
 assert.equal((await call('notifications/count','GET',undefined,a)).unread,0);
 assert.equal((await call('notifications/count','GET',undefined,outsider)).unread,0);
 assert.equal((await call('notifications/count','GET',undefined,b)).unread,1);
 const page=await call('notifications','GET',undefined,b);assert.equal(page.entries.length,1);
 assert.equal(page.entries[0].list_id,l.id);assert.equal(page.entries[0].body,'Marcelo adicionou Leite, Pão e Queijo na lista Viagem.');assert.equal(page.entries[0].read_at,null);
 await call('notifications/open','POST',{},b,403,'https://untrusted.example.test');
 const opened=await call('notifications/open','POST',{},b);assert.equal(opened.unread,0);assert.ok(opened.entries[0].read_at);
 assert.equal((await call('notifications/count','GET',undefined,c)).unread,1);
 ms+=SHARED_PUSH_QUIET_MS+1;for(const name of ['A','B','C','D','E'])await add(l.items,name);
 assert.equal(await publishSharedInbox(db,new Date(ms+SHARED_PUSH_QUIET_MS)),2);
 const recent=await call('notifications','GET',undefined,b);assert.equal(recent.unread,1);assert.equal(recent.entries[0].body,'Marcelo adicionou 5 itens na lista Viagem.');
 await call(l.base+'/members','DELETE',{email:b.email});
 const revoked=await call('notifications','GET',undefined,b);assert.ok(revoked.entries.every((n:{list_id:string|null;body:string})=>n.list_id===null&&n.body==='Esta lista não está mais disponível.'));
});
test('items removed and members revoked before publication do not generate history',async()=>{
 const {db,call,list,add}=fixture();const l=await list(),item=await add(l.items,'Removido');
 await call(l.items+'/'+item.id,'DELETE');assert.equal(await publishSharedInbox(db,new Date(Date.now()+SHARED_PUSH_QUIET_MS+1000)),0);
 await add(l.items,'Novo');await call(l.base+'/members','DELETE',{email:b.email});
 assert.equal(await publishSharedInbox(db,new Date(Date.now()+SHARED_PUSH_QUIET_MS+1000)),1);
 assert.equal((await call('notifications/count','GET',undefined,b)).unread,0);
});
test('recurrence reminders appear once per cycle and tests are paginated and open at home',async()=>{
 const {sql,db,call,list}=fixture();const l=await list();
 sql.prepare('UPDATE purchases SET started_at=?,finished_at=? WHERE id=?').run('2026-12-18T09:00:00Z','2026-12-18T13:00:00Z',l.purchase);
 const now=new Date('2026-12-23T12:00:00Z');assert.equal(await publishReviewInbox(db,now),3);assert.equal(await publishReviewInbox(db,now),0);
 const review=await call('notifications','GET',undefined,b);assert.equal(review.entries[0].kind,'review');assert.equal(review.entries[0].list_id,l.id);
 for(let i=0;i<32;i++)await recordTestNotification(db,b.email,'Teste '+i);
 const first=await call('notifications/open','POST',{},b);assert.equal(first.entries.length,30);assert.equal(first.entries[0].list_id,null);assert.equal(first.unread,0);
 const second=await call('notifications?before='+first.nextBefore,'GET',undefined,b);assert.equal(second.entries.length,3);assert.equal(second.nextBefore,null);assert.ok(second.entries.every((n:{read_at:string|null})=>n.read_at));
 assert.equal((await call('notifications/count','GET',undefined,a)).unread,1);
});
