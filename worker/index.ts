import {publishSharedInbox,publishReviewInbox} from './notifications.ts';
import {sendSharedItemNotifications} from './push-shared-items.ts';
import {sendShoppingReminders} from './push-reminders.ts';
import {createRemoteJWKSet,jwtVerify} from 'jose';
import {handleApi,reject,type Env} from './api.ts';
import {displayNameFor} from './profile.ts';
const jwks=new Map<string,ReturnType<typeof createRemoteJWKSet>>();
export default {async fetch(req:Request,env:Env):Promise<Response>{
 const url=new URL(req.url);
 if(!url.pathname.startsWith('/api/'))return env.ASSETS?.fetch(req)??new Response('Not found',{status:404});
 const team=env.ACCESS_TEAM_DOMAIN?.trim().replace(/\/$/,'');const aud=env.ACCESS_AUD?.trim();
 if(!team||!aud||!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(team))return reject(503,'A autenticação do Groceries ainda precisa ser configurada.');
 const token=req.headers.get('Cf-Access-Jwt-Assertion');if(!token)return reject(401,'Entre novamente pelo endereço protegido.');
 try{
  let keys=jwks.get(team);if(!keys){keys=createRemoteJWKSet(new URL(team+'/cdn-cgi/access/certs'));jwks.set(team,keys)}
  const {payload}=await jwtVerify(token,keys,{issuer:team,audience:aud,algorithms:['RS256'],requiredClaims:['exp','iat','sub','email']});
  const email=typeof payload.email==='string'?payload.email.toLowerCase().trim():'';if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return reject(403,'Conta inválida.');
  return handleApi(req,env,{email,displayName:displayNameFor(email,env.PROFILE_NAMES)});
 }catch{return reject(401,'Sessão inválida ou expirada. Entre novamente.')}
},async scheduled(controller:{scheduledTime:number;cron:string},env:Env){
 const options={title:'Groceries',origin:'https://groceries.marcelobiondo.com.br'},now=new Date(controller.scheduledTime);
 if(controller.cron==='0 12 * * *'){
  try{const recorded=await publishReviewInbox(env.DB,now);if(recorded)console.log('Review inbox entries',recorded)}catch{console.error('Review inbox publication failed')}
  const result=await sendShoppingReminders(env.DB,options,now);
  console.log('Shopping reminder dispatch',result);
 }else if(controller.cron==='* * * * *'){
  try{const recorded=await publishSharedInbox(env.DB,now);if(recorded)console.log('Shared inbox entries',recorded)}catch{console.error('Shared inbox publication failed')}
  const result=await sendSharedItemNotifications(env.DB,options,env.PROFILE_NAMES,now);
  if(result.sent||result.failed||result.skipped)console.log('Shared item push dispatch',result);
 }
}};
