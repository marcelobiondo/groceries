export const RECURRENCES=['week','two_weeks','three_weeks','month'] as const;
export type Recurrence=typeof RECURRENCES[number];
export const DEFAULT_RECURRENCE:Recurrence='month';
export const recurrenceLabels:Record<Recurrence,string>={
 week:'Toda semana',two_weeks:'A cada 2 semanas',three_weeks:'A cada 3 semanas',month:'Todo mês'
};
export const recurrenceOptions:Record<Recurrence,string>={
 week:'1 semana',two_weeks:'2 semanas',three_weeks:'3 semanas',month:'1 mês'
};
export const REMINDER_DAYS=3;
const SHOPPING_TIME_ZONE='America/Sao_Paulo';
const dateParts=new Intl.DateTimeFormat('en-CA',{timeZone:SHOPPING_TIME_ZONE,year:'numeric',month:'2-digit',day:'2-digit'});
export function shoppingDay(date:Date){
 const parts=dateParts.formatToParts(date);
 const get=(type:string)=>parts.find(p=>p.type===type)?.value??'';
 return get('year')+'-'+get('month')+'-'+get('day');
}
function fromDay(day:string){return new Date(day+'T00:00:00Z')}
const toDay=(d:Date)=>d.toISOString().slice(0,10);
export function nextReviewDay(finishedAt:string,recurrence:Recurrence):string{
 const date=fromDay(shoppingDay(new Date(finishedAt)));
 if(recurrence==='month'){
  const day=date.getUTCDate();
  date.setUTCDate(1);date.setUTCMonth(date.getUTCMonth()+1);
  const lastDay=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate();
  date.setUTCDate(Math.min(day,lastDay));
 }else date.setUTCDate(date.getUTCDate()+({week:7,two_weeks:14,three_weeks:21}[recurrence]));
 return toDay(date);
}
export function daysUntil(day:string,now=new Date()){
 return Math.round((+fromDay(day)-+fromDay(shoppingDay(now)))/86400000);
}
export function reviewFor(list:{recurrence:Recurrence|null;last_finished_at:string|null;active_id:string|null},now=new Date()){
 if(!list.recurrence||!list.last_finished_at||list.active_id)return null;
 const day=nextReviewDay(list.last_finished_at,list.recurrence);
 return {day,days:daysUntil(day,now)};
}
export function reviewMessage(days:number){
 return days<0?(days===-1?'Atrasada há 1 dia':'Atrasada há '+(-days)+' dias'):days===0?'Prevista para hoje':days===1?'Prevista para amanhã':'Daqui a '+days+' dias';
}
export function calendarDateLabel(day:string){
 return new Intl.DateTimeFormat('pt-BR',{day:'numeric',month:'short',timeZone:'UTC'}).format(fromDay(day));
}
