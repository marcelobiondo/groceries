import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createECDH,randomBytes} from 'node:crypto';
import {createRequire} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import {readdirSync,readFileSync} from 'node:fs';
import {adapter} from './sqlite-adapter.ts';
import {handleApi} from '../worker/api.ts';
import {sendSharedItemNotifications,SHARED_PUSH_QUIET_MS,SHARED_PUSH_MAX_MS} from '../worker/push-shared-items.ts';
const ece=createRequire(import.meta.url)('http_ece');
const origin='https://groceries.marcelobiondo.com.br',options={title:'Groceries',origin};
const marcelo={email:'marcelo@example.test',displayName:'Marcelo'},gabi={email:'gabi@example.test',displayName:'Gabi'},other={email:'other@example.test',displayName:'Other'},outside={email:'outside@example.test',displayName:'Outside'};
const profiles=JSON.stringify({[marcelo.email]:'Marcelo',[gabi.email]:'Gabi'});
function fixture(){
 const sql=new DatabaseSync(':memory:');for(const file of readdirSync('migrations').filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync('migrations/'+file,'utf8'));
 const db=adapter(sql);const devices=new Map<string,{ecdh:ReturnType<typeof createECDH>;auth:Buffer;owner:string}>();
 const messages:{endpoint:string;body:string;tag:string;url:string}[]=[];
 async function subscribe(owner:string,id:string){
  const ecdh=createECDH('prime256v1');ecdh.generateKeys();const auth=randomBytes(16),endpoint='https://web.push.apple.com/synthetic-'+id;
  sql.prepare('INSERT INTO push_subscriptions(endpoint,owner,p256dh,auth,created_at) VALUES(?,?,?,?,?)').run(endpoint,owner,ecdh.getPublicKey().toString('base64url'),auth.toString('base64url'),new Date().toISOString());
  devices.set(endpoint,{ecdh,auth,owner});return endpoint;
 }
 async function call(path:string,method='GET',data?:unknown,person=marcelo,status=200){
  const req=new Request(origin+'/api/'+path,{method,headers:{origin,'content-type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});
  const r=await handleApi(req,{DB:db,PROFILE_NAMES:profiles},person);const v=await r.json();assert.equal(r.status,status,JSON.stringify(v));return v;
 }
 async function list(name:string,shared=true){
  const {id}=await call('lists','POST',{name,recurring:true},marcelo,201);const base='lists/'+id,purchase=(await call(base)).purchase.id;
  if(shared)await call(base+'/members','POST',{email:gabi.email});
  return {id,base,purchase,items:base+'/purchases/'+purchase+'/items'};
 }
 const add=(path:string,name:string,person=marcelo)=>call(path,'POST',{name,quantity:1,unit:'un'},person,201);
 const transport:typeof fetch=async(url,init)=>{
  const endpoint=String(url),d=devices.get(endpoint);assert.ok(d,'Only test devices receive messages');
  const headers=new Headers(init?.headers);assert.equal(headers.get('ttl'),'900');assert.equal(init?.redirect,'manual');
  const data=JSON.parse(ece.decrypt(Buffer.from(init!.body as Uint8Array),{version:'aes128gcm',privateKey:d.ecdh,authSecret:d.auth}).toString());
  messages.push({endpoint,...data});return new Response(null,{status:201});
 };
 const dispatch=(ts:number,send=transport)=>sendSharedItemNotifications(db,options,profiles,new Date(ts),send);
 return {sql,db,subscribe,call,list,add,messages,dispatch};
}

test('shared additions are grouped by person/list and device, with two minutes of inactivity and accurate wording',async t=>{
 const {sql,subscribe,list,call,add,messages,dispatch}=fixture();let ms=Date.now();t.mock.method(Date,'now',()=>ms);
 const a=await subscribe(marcelo.email,'marcelo'),b=await subscribe(gabi.email,'gabi'),b2=await subscribe(gabi.email,'gabi-2');await subscribe(outside.email,'outside');
 const viag=await list('Viagem'),privateList=await list('Particular',false);
 await call(viag.base+'/members','POST',{email:other.email}); // member with no push opt-in
 await add(privateList.items,'item pessoal');
 await add(viag.items,'Leite');ms+=30_000;await add(viag.items,'Pão');ms+=30_000;await add(viag.items,'Queijo');
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM shared_push_batches').get()?.n,2);
 assert.equal((await dispatch(ms+SHARED_PUSH_QUIET_MS-1)).sent,0);
 const first=await dispatch(ms+SHARED_PUSH_QUIET_MS);assert.deepEqual(first,{sent:2,failed:0,skipped:0});
 assert.deepEqual(messages.map(x=>x.endpoint).sort(),[b,b2].sort());
 assert.ok(messages.every(x=>x.body==='Marcelo adicionou Leite, Pão e Queijo na lista Viagem.'&&x.url==='/?list='+viag.id));
 assert.equal((await dispatch(ms+SHARED_PUSH_QUIET_MS)).sent,0);
 messages.length=0;
 ms+=SHARED_PUSH_QUIET_MS+1;for(const name of ['Maçã','Banana','Uva','Pera','Café'])await add(viag.items,name);
 await add(viag.items,'Água',gabi);
 const second=await dispatch(ms+SHARED_PUSH_QUIET_MS);assert.equal(second.sent,3);
 assert.equal(messages.filter(x=>x.body==='Marcelo adicionou 5 itens na lista Viagem.').length,2);
 assert.deepEqual(messages.filter(x=>x.endpoint===a).map(x=>x.body),['Gabi adicionou Água na lista Viagem.']);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM shared_push_batches').get()?.n,0);
});

test('maximum delay, deleted/renamed items, membership changes, unsubscribe and finished lists',async t=>{
 const {sql,subscribe,list,call,add,messages,dispatch}=fixture();let ms=Date.now();t.mock.method(Date,'now',()=>ms);
 const b=await subscribe(gabi.email,'gabi'),viag=await list('Viagem'),begin=ms;
 const first=await add(viag.items,'Pão');
 ms+=90_000;await add(viag.items,'Café');
 ms+=90_000;const third=await add(viag.items,'Queijo');
 ms+=90_000;await add(viag.items,'Suco');
 assert.equal(sql.prepare('SELECT due_at FROM shared_push_batches').get()?.due_at,begin+SHARED_PUSH_MAX_MS);
 await call(viag.items+'/'+first.id,'PATCH',{name:'Pão integral',quantity:1,unit:'un'});
 await call(viag.items+'/'+third.id,'DELETE');
 assert.equal((await dispatch(begin+SHARED_PUSH_MAX_MS-1)).sent,0);
 assert.equal((await dispatch(begin+SHARED_PUSH_MAX_MS)).sent,1);
 assert.equal(messages[0]?.body,'Marcelo adicionou Pão integral, Café e Suco na lista Viagem.');
 messages.length=0;ms=begin+SHARED_PUSH_MAX_MS+1000;
 await add(viag.items,'Não deve sair');await call(viag.base+'/members','DELETE',{email:gabi.email});await call(viag.base+'/members','POST',{email:gabi.email});
 assert.equal((await dispatch(ms+SHARED_PUSH_QUIET_MS)).sent,0); // not resurrected on rejoin
 await add(viag.items,'Não deve sair 2');sql.prepare('DELETE FROM push_subscriptions WHERE endpoint=?').run(b);
 await subscribe(gabi.email,'gabi-new');assert.equal((await dispatch(ms+SHARED_PUSH_QUIET_MS)).sent,0);
 await add(viag.items,'Não deve sair 3');await call(viag.base+'/purchases/'+viag.purchase+'/finish','POST');
 assert.equal((await dispatch(ms+SHARED_PUSH_QUIET_MS)).sent,0);
 assert.equal(messages.length,0);
});

test('a claimed notification cannot be sent again on network failure or a concurrent tick',async t=>{
 const {subscribe,list,add,messages,dispatch}=fixture();const ms=Date.now();t.mock.method(Date,'now',()=>ms);
 await subscribe(gabi.email,'gabi');const viag=await list('Viagem');await add(viag.items,'Leite');
 let attempts=0;const transport:typeof fetch=async()=>{attempts++;assert.equal((await dispatch(ms+SHARED_PUSH_QUIET_MS)).sent,0);throw new TypeError('Simulated transport failure')};
 assert.equal((await dispatch(ms+SHARED_PUSH_QUIET_MS,transport)).failed,1);
 assert.equal((await dispatch(ms+SHARED_PUSH_QUIET_MS+60_000)).sent,0);
 assert.equal(attempts,1);assert.equal(messages.length,0);
});
