import {useEffect,useId,useRef,useState,type ReactNode,type PointerEvent as ReactPointerEvent,type KeyboardEvent as ReactKeyboardEvent} from 'react';
import {createPortal} from 'react-dom';
import {Draggable} from '@carbon/react/icons';
import {quantityLabel,type Item} from '../model';
import {moveAt} from '../ordering';

type SortSession={
 pointerId:number;id:string;order:string[];original:string[];y:number;offset:number;
 left:number;width:number;height:number;frame:number;
};
type Preview={id:string;order:string[];top:number;left:number;width:number;height:number};
type Props={
 items:Item[];active:boolean;disabled:boolean;
 onSorting:(active:boolean)=>void;onReorder:(ids:string[])=>void;
 renderContents:(item:Item)=>ReactNode;
};
const same=(a:readonly string[],b:readonly string[])=>a.length===b.length&&a.every((id,i)=>id===b[i]);

/** Only the grip captures touch input; tapping the checkbox or scrolling the list still works. */
export function SortableItems({items,active,disabled,onSorting,onReorder,renderContents}:Props){
 const root=useRef<HTMLDivElement>(null),rows=useRef(new Map<string,HTMLDivElement>());
 const session=useRef<SortSession|null>(null);
 const [preview,setPreview]=useState<Preview|null>(null),[announcement,setAnnouncement]=useState('');
 const instructionId=useId();
 const sortingEnabled=active&&items.length>1;
 const latest=useRef({onSorting,onReorder,items});
 latest.current={onSorting,onReorder,items};
 const byId=new Map(items.map(i=>[i.id,i]));
 const ordered=(preview?.order??items.map(i=>i.id)).map(id=>byId.get(id)).filter((i):i is Item=>!!i);
 const publish=(s:SortSession)=>{
  const top=s.y-s.offset;
  setPreview(prev=>prev&&prev.top===top&&same(prev.order,s.order)?prev:{id:s.id,order:[...s.order],top,left:s.left,width:s.width,height:s.height});
 };
 const recompute=(s:SortSession)=>{
  const center=s.y-s.offset+s.height/2;
  const current=s.order.indexOf(s.id);
  if(current<0)return;
  // React moves the placeholder between frames. Read rects only for the order currently painted.
  const rendered=Array.from(root.current?.children??[]).map(el=>(el as HTMLElement).dataset.sortId).filter(Boolean);
  if(!same(rendered as string[],s.order))return;
  let to=current;
  for(let i=current+1;i<s.order.length;i++){
   const rect=rows.current.get(s.order[i])?.getBoundingClientRect();
   if(!rect||center<rect.top+rect.height/2)break;
   to=i;
  }
  if(to===current)for(let i=current-1;i>=0;i--){
   const rect=rows.current.get(s.order[i])?.getBoundingClientRect();
   if(!rect||center>rect.top+rect.height/2)break;
   to=i;
  }
  if(to!==current)s.order=moveAt(s.order,current,to);
 };
 const animate=()=>{
  const s=session.current,list=root.current;if(!s||!list)return;
  const viewport=window.visualViewport;
  const top=Math.max(viewport?.offsetTop??0,document.querySelector('.topbar')?.getBoundingClientRect().bottom??0);
  const bottomBar=document.querySelector<HTMLElement>('.mobile-finish');
  const bottom=bottomBar?.getClientRects().length?bottomBar.getBoundingClientRect().top:(viewport?.offsetTop??0)+(viewport?.height??window.innerHeight);
  const bounds=list.getBoundingClientRect(),edge=64;
  // Continue scrolling while the finger is held close to an edge.
  let scroll=0;
  if(s.y<top+edge&&bounds.top<top)scroll=-Math.min(16,(top+edge-s.y)*.22);
  else if(s.y>bottom-edge&&bounds.bottom>bottom)scroll=Math.min(16,(s.y-bottom+edge)*.22);
  if(scroll)window.scrollBy(0,scroll);
  recompute(s);publish(s);
  s.frame=requestAnimationFrame(animate);
 };
 const stop=(commit:boolean)=>{
  const s=session.current;if(!s)return;
  session.current=null;cancelAnimationFrame(s.frame);
  if(root.current?.hasPointerCapture(s.pointerId))root.current.releasePointerCapture(s.pointerId);
  setPreview(null);latest.current.onSorting(false);
  if(commit&&!same(s.original,s.order)){
   latest.current.onReorder(s.order);
   const item=latest.current.items.find(i=>i.id===s.id);
   setAnnouncement((item?.name??'Item')+' movido para a posição '+(s.order.indexOf(s.id)+1)+' de '+s.order.length+'.');
  }
 };
 const stopRef=useRef(stop);stopRef.current=stop;
 useEffect(()=>{
  const cancel=()=>stopRef.current(false);
  const key=(event:KeyboardEvent)=>{if(event.key==='Escape'&&session.current){event.preventDefault();cancel()}};
  const visibility=()=>{if(document.visibilityState==='hidden')cancel()};
  window.addEventListener('blur',cancel);window.addEventListener('keydown',key);
  document.addEventListener('visibilitychange',visibility);
  return ()=>{
   window.removeEventListener('blur',cancel);window.removeEventListener('keydown',key);
   document.removeEventListener('visibilitychange',visibility);
   const s=session.current;if(s){session.current=null;cancelAnimationFrame(s.frame);latest.current.onSorting(false)}
  };
 },[]);
 const start=(event:ReactPointerEvent<HTMLButtonElement>,item:Item)=>{
  if(disabled||!sortingEnabled||session.current||!event.isPrimary||event.button!==0)return;
  const row=rows.current.get(item.id),list=root.current;if(!row||!list)return;
  event.preventDefault();
  const rect=row.getBoundingClientRect(),original=items.map(i=>i.id);
  try{list.setPointerCapture(event.pointerId)}catch{return}
  const s:SortSession={pointerId:event.pointerId,id:item.id,order:[...original],original,y:event.clientY,offset:event.clientY-rect.top,left:rect.left,width:rect.width,height:rect.height,frame:0};
  session.current=s;latest.current.onSorting(true);publish(s);s.frame=requestAnimationFrame(animate);
 };
 const keyboard=(event:ReactKeyboardEvent<HTMLButtonElement>,item:Item)=>{
  if(!sortingEnabled||disabled||session.current||!['ArrowUp','ArrowDown'].includes(event.key))return;
  event.preventDefault();
  const ids=items.map(i=>i.id),from=ids.indexOf(item.id),to=from+(event.key==='ArrowUp'?-1:1);
  if(to<0||to>=ids.length)return;
  latest.current.onReorder(moveAt(ids,from,to));
  setAnnouncement(item.name+' movido para a posição '+(to+1)+' de '+ids.length+'.');
 };
 const lifted=preview?byId.get(preview.id):null;
 return <>
  <span className="sr-only" id={instructionId}>Arraste para mudar a posição do item. Pelo teclado, use as setas para cima e para baixo.</span>
  <div ref={root} className={'sortable-items'+(preview?' is-sorting':'')}
   onPointerMove={event=>{const s=session.current;if(s?.pointerId===event.pointerId)s.y=event.clientY}}
   onPointerUp={event=>{const s=session.current;if(s?.pointerId===event.pointerId){s.y=event.clientY;recompute(s);stop(true)}}}
   onPointerCancel={event=>{if(session.current?.pointerId===event.pointerId)stop(false)}}
   onLostPointerCapture={event=>{if(event.target===event.currentTarget&&session.current?.pointerId===event.pointerId)stop(false)}}>
   {ordered.map(item=><div className={'item-row'+(preview?.id===item.id?' sort-placeholder':'')} data-sort-id={item.id} key={item.id}
    ref={el=>{if(el)rows.current.set(item.id,el);else rows.current.delete(item.id)}}>
    {sortingEnabled&&<button type="button" className="drag-handle" aria-label={'Reordenar '+item.name} aria-describedby={instructionId} aria-disabled={disabled} title="Arraste para reordenar" onPointerDown={event=>start(event,item)} onKeyDown={event=>keyboard(event,item)} onContextMenu={event=>event.preventDefault()}><Draggable size={24}/></button>}
    {renderContents(item)}
   </div>)}
  </div>
  <span className="sr-only" role="status" aria-live="polite">{announcement}</span>
  {preview&&lifted&&createPortal(<div aria-hidden="true" className="drag-preview" style={{top:preview.top,left:preview.left,width:preview.width,minHeight:preview.height}}>
   <span className="drag-handle"><Draggable size={24}/></span><span className="drag-preview-checkbox"/><span className="item-label"><strong>{lifted.name}</strong><small>{quantityLabel(lifted)}</small></span>
  </div>,document.body)}
 </>;
}
