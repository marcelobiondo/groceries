import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {adapter} from './sqlite-adapter.ts';
import {handleApi} from '../worker/api.ts';
const owner={email:'a@example.test',displayName:'A'},guest={email:'b@example.test',displayName:'B'},stranger={email:'c@example.test',displayName:'C'};
test('shared recurring purchase lifecycle, authorization and immutable history',async()=>{
 const sql=new DatabaseSync(':memory:');sql.exec(readFileSync('migrations/0001_initial.sql','utf8'));sql.exec(readFileSync('migrations/0002_item_positions.sql','utf8'));sql.exec(readFileSync('migrations/0003_recurrence_purchase_totals.sql','utf8'));sql.exec(readFileSync('migrations/0004_web_push.sql','utf8'));sql.exec(readFileSync('migrations/0005_shared_item_push.sql','utf8'));sql.exec(readFileSync('migrations/0006_notification_center.sql','utf8'));const env={DB:adapter(sql)};
 async function call(path:string,method='GET',data?:unknown,person=owner,status=200){const r=await handleApi(new Request('https://groceries.example.test/api/'+path,{method,headers:data===undefined?{}:{'content-type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)}),env,person);const v=await r.json();assert.equal(r.status,status,JSON.stringify(v));return v}
 const {id}=await call('lists','POST',{name:'Mercado',recurring:true},owner,201);
 const l='lists/'+id;let d=await call(l);const pid=d.purchase.id,p=l+'/purchases/'+pid;
 await call(l,'GET',undefined,guest,404);await call(l+'/members','POST',{email:guest.email});
 assert.equal((await call('lists','GET',undefined,guest)).length,1);
 const a=await call(p+'/items','POST',{name:'Leite',quantity:2,unit:'L'},guest,201);
 const b=await call(p+'/items','POST',{name:'Arroz',quantity:1,unit:'kg'},owner,201);
 await call(p+'/items/'+a.id,'PATCH',{checked:true},guest);await call(p+'/items/'+b.id,'PATCH',{quantity:0,name:'x',unit:'un'},owner,400);
 await call(p+'/items/'+a.id,'PATCH',{checked:false},stranger,404);
 await call(l,'DELETE',undefined,guest,403);await call(p+'/finish','POST',undefined,guest);
 await call(p+'/items/'+a.id,'PATCH',{checked:false},owner,409);
 const {id:newId}=await call(l+'/purchases','POST',{itemIds:[a.id]},owner,201);d=await call(l);
 assert.equal(d.purchase.id,newId);assert.equal(d.items.length,1);assert.equal(d.items[0].name,'Leite');assert.equal(d.items[0].checked,0);
 const old=await call(l+'?purchase='+pid);assert.equal(old.items.length,2);assert.equal(old.items.find((x:any)=>x.id===a.id).checked,1);
 await call(l+'/purchases','POST',{itemIds:[]},owner,409);
 await call(l+'/members','DELETE',{email:guest.email});await call(l,'GET',undefined,guest,404);
 await call(l,'DELETE');await call(l,'GET',undefined,owner,404);assert.equal(sql.prepare('SELECT COUNT(*) n FROM items').get()?.n,0);
});

test('participants can reorder pending items; stale, foreign and checked-item changes are rejected',async()=>{
 const sql=new DatabaseSync(':memory:');
 for(const file of ['0001_initial.sql','0002_item_positions.sql','0003_recurrence_purchase_totals.sql','0004_web_push.sql','0005_shared_item_push.sql','0006_notification_center.sql'])sql.exec(readFileSync('migrations/'+file,'utf8'));
 const env={DB:adapter(sql)};
 async function call(path:string,method='GET',data?:unknown,person=owner,status=200){
  const r=await handleApi(new Request('https://groceries.example.test/api/'+path,{method,headers:data===undefined?{}:{'content-type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)}),env,person);
  const v=await r.json();assert.equal(r.status,status,JSON.stringify(v));return v;
 }
 const {id}=await call('lists','POST',{name:'Mercado',recurring:true},owner,201),base='lists/'+id;
 await call(base+'/members','POST',{email:guest.email});
 const pid=(await call(base)).purchase.id,p=base+'/purchases/'+pid,items=p+'/items';
 for(const name of ['Maçã','Leite','Arroz'])await call(items,'POST',{name,quantity:1,unit:'un'},owner,201);
 const original=(await call(base)).items.map((i:any)=>i.id),reversed=[...original].reverse();
 await call(items+'/order','PATCH',{expectedIds:original,itemIds:reversed},stranger,404);
 await call(items+'/order','PATCH',{expectedIds:original,itemIds:reversed},guest);
 assert.deepEqual((await call(base)).items.map((i:any)=>i.id),reversed);
 await call(items+'/order','PATCH',{expectedIds:original,itemIds:original},owner,409);
 await call(items+'/order','PATCH',{expectedIds:reversed,itemIds:[reversed[0],reversed[1],'foreign']},owner,400);
 await call(items+'/'+reversed[0],'PATCH',{checked:true},guest);
 await call(items+'/order','PATCH',{expectedIds:reversed,itemIds:original},owner,409);
 const reordered=[reversed[0],reversed[2],reversed[1]];
 await call(items+'/order','PATCH',{expectedIds:reversed,itemIds:reordered},owner);
 const added=await call(items,'POST',{name:'Feijão',quantity:1,unit:'un'},guest,201);
 const ordered=[...reordered,added.id];
 assert.deepEqual((await call(base)).items.map((i:any)=>i.id),ordered);
 await call(items+'/order','PATCH',{expectedIds:reordered,itemIds:reversed},guest,409);
 // Unchecking and checking never destroys the stored position.
 await call(items+'/'+reversed[0],'PATCH',{checked:false},guest);
 assert.deepEqual((await call(base)).items.map((i:any)=>i.id),ordered);
 for(const item of ordered)await call(items+'/'+item,'PATCH',{checked:true},owner);
 const names=(await call(base)).items.map((i:any)=>i.name);
 await call(p+'/finish','POST',undefined,owner);
 await call(items+'/order','PATCH',{expectedIds:ordered,itemIds:[...ordered].reverse()},owner,409);
 await call(base+'/purchases','POST',{itemIds:[...ordered].reverse()},owner,201);
 assert.deepEqual((await call(base)).items.map((i:any)=>i.name),names);
 assert.deepEqual((await call(base+'?purchase='+pid)).items.map((i:any)=>i.id),ordered);
 await call(base,'DELETE',undefined,owner);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM item_positions').get()?.n,0);
});

test('recurrence intervals and purchase totals persist, are shared and cannot overwrite a completed purchase',async()=>{
 const sql=new DatabaseSync(':memory:');
 for(const file of ['0001_initial.sql','0002_item_positions.sql','0003_recurrence_purchase_totals.sql','0004_web_push.sql','0005_shared_item_push.sql','0006_notification_center.sql'])sql.exec(readFileSync('migrations/'+file,'utf8'));
 const env={DB:adapter(sql)};
 async function call(path:string,method='GET',data?:unknown,person=owner,status=200){
  const r=await handleApi(new Request('https://groceries.example.test/api/'+path,{method,headers:data===undefined?{}:{'content-type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)}),env,person);
  const v=await r.json();assert.equal(r.status,status,JSON.stringify(v));return v;
 }
 const {id}=await call('lists','POST',{name:'Mercado',recurring:true,recurrence:'two_weeks'},owner,201),base='lists/'+id;
 assert.equal((await call(base)).list.recurrence,'two_weeks');
 await call(base+'/members','POST',{email:guest.email});
 await call(base,'PATCH',{name:'Mercado',recurring:true,recurrence:'week'},guest,403);
 await call(base,'PATCH',{name:'Mercado',recurring:true,recurrence:'invalid'},owner,400);
 await call(base,'PATCH',{name:'Mercado',recurring:true,recurrence:'three_weeks'},owner);
 assert.equal((await call(base,'GET',undefined,guest)).list.recurrence,'three_weeks');
 const pid=(await call(base)).purchase.id,p=base+'/purchases/'+pid;
 await call(p+'/finish','POST',{totalCents:-1},guest,400);
 await call(p+'/finish','POST',{totalCents:12.3},guest,400);
 await call(p+'/finish','POST',{totalCents:'12'},guest,400);
 await call(p+'/finish','POST',{totalCents:24590},stranger,404);
 await call(p+'/finish','POST',{totalCents:24590},guest);
 const finished=await call(base);
 assert.equal(finished.purchase.total_cents,24590);
 assert.equal(finished.list.last_total_cents,24590);
 assert.equal(finished.list.last_finished_at,finished.purchase.finished_at);
 assert.equal(finished.purchases[0].total_cents,24590);
 await call(p+'/finish','POST',{totalCents:500},owner,409);
 assert.equal((await call(base)).purchase.total_cents,24590);
 const {id:newId}=await call(base+'/purchases','POST',{itemIds:[]},guest,201);
 assert.equal((await call(base)).purchase.total_cents,null);
 await call(base+'/purchases/'+newId+'/finish','POST',{totalCents:0},owner);
 assert.equal((await call(base)).list.last_total_cents,0);
 const {id:thirdId}=await call(base+'/purchases','POST',{itemIds:[]},owner,201);
 await call(base+'/purchases/'+thirdId+'/finish','POST',undefined,owner);
 assert.equal((await call(base)).purchase.total_cents,null);
 assert.equal((await call(base+'?purchase='+pid)).purchase.total_cents,24590);
 await call(base,'PATCH',{name:'Mercado',recurring:false,recurrence:null},owner);
 assert.equal((await call(base)).list.recurrence,null);
 await call(base,'PATCH',{name:'Mercado',recurring:true},owner);
 assert.equal((await call(base)).list.recurrence,'month');
 await call(base,'DELETE',undefined,owner);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM purchase_totals').get()?.n,0);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM list_recurrences').get()?.n,0);
});
