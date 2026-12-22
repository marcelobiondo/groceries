/** Presentation only: the authenticated email remains the identity and authorization key. */
export function displayNameFor(email:string,profileNames?:string):string {
 const normalized=email.trim().toLowerCase();
 if(profileNames){
  try{
   const names:unknown=JSON.parse(profileNames);
   if(names&&typeof names==='object'&&!Array.isArray(names)){
    const name=Object.entries(names).find(([address])=>address.trim().toLowerCase()===normalized)?.[1];
    if(typeof name==='string'&&name.trim())return name.trim().slice(0,80);
   }
  }catch{/* Optional profile names must never interrupt authentication. */}
 }
 const first=normalized.split('@')[0].split(/[._+-]/)[0];
 return first.charAt(0).toUpperCase()+first.slice(1);
}
