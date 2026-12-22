import type {Item} from './model';
export function moveAt<T>(items:readonly T[],from:number,to:number):T[]{
 const result=[...items];
 if(from<0||to<0||from>=result.length||to>=result.length||from===to)return result;
 const [item]=result.splice(from,1);result.splice(to,0,item);return result;
}
// Reorder the pending slots, keeping bought items in their original positions.
export function mergePendingOrder(items:readonly Item[],ids:readonly string[]):Item[]{
 const pending=items.filter(i=>!i.checked),byId=new Map(pending.map(i=>[i.id,i]));
 if(ids.length!==pending.length||new Set(ids).size!==ids.length||ids.some(id=>!byId.has(id)))return [...items];
 let index=0;return items.map(i=>i.checked?i:byId.get(ids[index++])!);
}
