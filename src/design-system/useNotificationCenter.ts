import {useEffect,useRef,useState} from 'react';
import {api} from '../client';
import type {NotificationEntry,NotificationPage} from '../model';
const empty:NotificationPage={entries:[],unread:0,nextBefore:null};
function merge(entries:NotificationEntry[],more:NotificationEntry[]){const map=new Map(entries.map(n=>[n.id,n]));for(const n of more)if(!map.has(n.id))map.set(n.id,n);return [...map.values()].sort((a,b)=>b.id-a.id)}
export function useNotificationCenter(open:boolean){
 const [page,setPage]=useState<NotificationPage>(empty),[unread,setUnread]=useState(0),[loading,setLoading]=useState(open),[loadingMore,setLoadingMore]=useState(false),[error,setError]=useState('');
 const generation=useRef(0),refreshRef=useRef<()=>void>(()=>{}),paging=useRef(false);
 useEffect(()=>{
  const thisGen=++generation.current;let pending=false;
  const current=()=>generation.current===thisGen;
  setLoadingMore(false);if(open){setPage(empty);setLoading(true);setError('')}else{setLoading(false);setError('')}
  const refresh=async()=>{
   if(pending)return;pending=true;
   try{
    if(open){
     const latest=await api<NotificationPage>('notifications/open','POST',{});
     if(!current())return;
     setPage(old=>{
      // Keep older pages if the refreshed first page overlaps; otherwise reset
      // pagination to avoid skipping a large burst of newly arrived events.
      if(!old.entries.length||!latest.entries.some(n=>old.entries.some(o=>o.id===n.id)))return latest;
      return {...latest,entries:merge(latest.entries,old.entries),nextBefore:old.nextBefore};
     });setUnread(latest.unread);setError('');
    }else{const count=await api<{unread:number}>('notifications/count');if(current())setUnread(count.unread)}
   }catch(e){if(current()&&open)setError((e as Error).message)}finally{pending=false;if(current())setLoading(false)}
  };
  refreshRef.current=()=>void refresh();void refresh();
  const onVisible=()=>{if(document.visibilityState==='visible')void refresh()};
  const timer=window.setInterval(onVisible,10000);document.addEventListener('visibilitychange',onVisible);
  return()=>{generation.current++;paging.current=false;clearInterval(timer);document.removeEventListener('visibilitychange',onVisible)};
 },[open]);
 async function loadMore(){
  if(!open||page.nextBefore===null||paging.current)return;
  const thisGen=generation.current,cursor=page.nextBefore;paging.current=true;setLoadingMore(true);
  try{const older=await api<NotificationPage>('notifications?before='+cursor);if(generation.current!==thisGen)return;setPage(old=>old.nextBefore===cursor?{...old,entries:merge(old.entries,older.entries),nextBefore:older.nextBefore}:old);setError('')}
  catch(e){if(generation.current===thisGen)setError((e as Error).message)}finally{if(generation.current===thisGen){paging.current=false;setLoadingMore(false)}}
 }
 return {entries:page.entries,unread,loading,loadingMore,hasMore:page.nextBefore!==null,error,retry:()=>refreshRef.current(),loadMore};
}
