import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {adapter} from './sqlite-adapter.ts';
import {handleApi} from '../worker/api.ts';
const owner={email:'a@example.test',displayName:'A'},guest={email:'b@example.test',displayName:'B'},stranger={email:'c@example.test',displayName:'C'};
test('shared recurring purchase lifecycle, authorization and immutable history',async()=>{
 const sql=new DatabaseSync(':memory:');sql.exec(readFileSync('migrations/0001_initial.sql','utf8'));const env={DB:adapter(sql)};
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
