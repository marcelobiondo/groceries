export const MAX_TOTAL_CENTS=999999999;
export function validTotalCents(value:unknown):value is number{
 return typeof value==='number'&&Number.isSafeInteger(value)&&value>=0&&value<=MAX_TOTAL_CENTS;
}
export function moneyLabel(cents:number){
 return new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(cents/100);
}
/** Blank is optional; malformed amounts are rejected, never silently rounded. */
export function parseTotal(text:string):number|null|undefined{
 const value=text.trim().replace(/^R\$\s*/,'').replace(/\s/g,'');
 if(!value)return null;
 // Brazilian grouped amount or ungrouped decimal input (including keyboards using a dot).
 let normalized=value;
 if(value.includes(',')){
  if(!/^(?:\d+|\d{1,3}(?:\.\d{3})+),\d{1,2}$/.test(value))return undefined;
  normalized=value.replace(/\./g,'').replace(',','.');
 }else if(/^\d{1,3}(?:\.\d{3})+$/.test(value))normalized=value.replace(/\./g,'');
 if(!/^\d+(?:\.\d{1,2})?$/.test(normalized))return undefined;
 const [whole,fraction='']=normalized.split('.');
 const cents=Number(whole)*100+Number(fraction.padEnd(2,'0'));
 return validTotalCents(cents)?cents:undefined;
}
