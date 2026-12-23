import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createECDH,randomBytes,createPublicKey,verify} from 'node:crypto';
import {createRequire} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {adapter} from './sqlite-adapter.ts';
import {handlePush,validEndpoint,vapidKeys,testMessage,sendPush,type Subscription} from '../worker/push.ts';
const ece=createRequire(import.meta.url)('http_ece');
const origin='https://groceries.marcelobiondo.com.br',options={title:'Groceries',origin};
function fixture(){
 const sql=new DatabaseSync(':memory:');
 sql.exec('PRAGMA foreign_keys=ON');
 sql.exec(readFileSync(new URL('../migrations/0004_web_push.sql',import.meta.url),'utf8'));
 const ecdh=createECDH('prime256v1');ecdh.generateKeys();
 const auth=randomBytes(16);
 const endpoint='https://fcm.googleapis.com/fcm/send/example-'+crypto.randomUUID();
 const subscription={endpoint,keys:{p256dh:ecdh.getPublicKey().toString('base64url'),auth:auth.toString('base64url')}};
 return {sql,db:adapter(sql),ecdh,auth,subscription};
}
test('Web Push is private to the current account/device and verifies origin and supported endpoints',async()=>{
 const {db,subscription,sql}=fixture();
 const call=async(path:string,data?:unknown,owner='owner',requestOrigin=origin,transport=async()=>new Response(null,{status:201}))=>{
  const req=new Request(origin+'/api/push/'+path,{method:data===undefined?'GET':'POST',headers:{origin:requestOrigin,'content-type':'application/json'},...(data===undefined?{}:{body:JSON.stringify(data)})});
  const r=await handlePush(req,db,owner,options,r=>r.json(),transport as typeof fetch);return {status:r.status,data:await r.json()};
 };
 const initial=(await call('config')).data;assert.equal(initial.publicKey.length,87);assert.equal('privateKey' in initial,false);
 assert.deepEqual((await call('config')).data,initial);
 assert.equal((await call('enable',subscription,'owner','https://evil.test')).status,403);
 assert.equal((await call('enable',{...subscription,endpoint:'https://evil.test/a'})).status,400);
 assert.equal(validEndpoint('https://fcm.googleapis.com.evil.test/a'),false);
 assert.equal(validEndpoint('https://fcm.googleapis.com:8443/a'),false);
 assert.equal((await call('enable',subscription)).data.enabled,true);
 assert.equal((await call('status',{endpoint:subscription.endpoint},'other')).data.enabled,false);
 assert.equal((await call('test',{endpoint:subscription.endpoint},'other')).status,409);
 assert.equal((await call('disable',{endpoint:subscription.endpoint},'other')).status,200);
 assert.equal((await call('status',{endpoint:subscription.endpoint})).data.enabled,true);
 assert.equal((await call('test',{endpoint:subscription.endpoint})).data.sent,true);
 assert.equal((await call('test',{endpoint:subscription.endpoint})).status,429);
 assert.equal((await call('enable',subscription,'other')).data.enabled,true);
 assert.equal((await call('status',{endpoint:subscription.endpoint})).data.enabled,false);
 assert.equal((await call('test',{endpoint:subscription.endpoint},'other',origin,async()=>new Response(null,{status:410}))).status,410);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM push_subscriptions').get()?.n,0);
});
test('encrypted payload can be decrypted by the subscribed browser and VAPID signature verifies',async()=>{
 const {db,subscription,ecdh,auth}=fixture(),keys=await vapidKeys(db);
 const sub:Subscription={endpoint:subscription.endpoint,owner:'owner',...subscription.keys};
 const message=testMessage(options);
 const transport=async(url:RequestInfo|URL,init?:RequestInit)=>{
  assert.equal(url,sub.endpoint);assert.equal(init?.redirect,'error');
  const headers=new Headers(init?.headers);
  assert.equal(headers.get('content-encoding'),'aes128gcm');
  const decoded=ece.decrypt(Buffer.from(init!.body as Uint8Array),{version:'aes128gcm',privateKey:ecdh,authSecret:auth});
  assert.deepEqual(JSON.parse(decoded.toString()),message);
  const authHeader=headers.get('authorization')!;
  const [token,publicKey]=authHeader.replace(/^vapid t=/i,'').split(', k=');
  assert.equal(publicKey,keys.publicKey);
  const [encodedHeader,encodedBody,sig]=token.split('.');
  const payload=JSON.parse(Buffer.from(encodedBody,'base64url').toString());
  assert.equal(payload.aud,'https://fcm.googleapis.com');
  assert.equal(payload.sub,origin);
  const key=Buffer.from(publicKey,'base64url');
  assert.ok(verify('sha256',Buffer.from(encodedHeader+'.'+encodedBody),{key:createPublicKey({key:{kty:'EC',crv:'P-256',x:key.subarray(1,33).toString('base64url'),y:key.subarray(33).toString('base64url')},format:'jwk'}),dsaEncoding:'ieee-p1363'},Buffer.from(sig,'base64url')));
  return new Response(null,{status:201});
 };
 assert.equal(await sendPush(sub,keys,message,options,transport as typeof fetch),201);
});
