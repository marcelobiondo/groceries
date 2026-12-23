import type {Recurrence} from './recurrence';
export type Identity={email:string;displayName:string};
export type ListSummary={id:string;name:string;recurring:number;recurrence:Recurrence|null;role:'owner'|'member';members:number;active_id:string|null;last_id:string|null;last_finished_at:string|null;last_total_cents:number|null;last_total:number;last_checked:number;total:number;checked:number;created_at:string};
export type Purchase={id:string;started_at:string;finished_at:string|null;total_cents:number|null;total:number;checked:number};
export type Item={id:string;name:string;quantity:number;unit:string;checked:number;checked_by:string|null};
export type Member={email:string;role:'owner'|'member'};
export type Detail={list:ListSummary;members:Member[];purchases:Purchase[];purchase:Purchase|null;items:Item[]};
export const UNITS=['un','kg','g','L','ml','pct','cx','dz'] as const;
export const unitLabels:Record<string,string>={un:'un.',kg:'kg',g:'g',L:'L',ml:'ml',pct:'pacote(s)',cx:'caixa(s)',dz:'dúzia(s)'};
export function progress(checked:number,total:number){return total?Math.round(100*checked/total):0}
export function quantityLabel(i:Pick<Item,'quantity'|'unit'>){return i.quantity.toLocaleString('pt-BR')+' '+(unitLabels[i.unit]||i.unit)}
export function dateLabel(d:string){return new Intl.DateTimeFormat('pt-BR',{day:'numeric',month:'short',year:'numeric',timeZone:'America/Sao_Paulo'}).format(new Date(d))}

export type NotificationEntry={id:number;kind:'shared_items'|'review'|'test';list_id:string|null;body:string;created_at:string;read_at:string|null};
export type NotificationPage={entries:NotificationEntry[];unread:number;nextBefore:number|null};
