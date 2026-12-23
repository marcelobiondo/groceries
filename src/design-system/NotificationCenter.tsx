import {Button,InlineLoading,InlineNotification} from '@carbon/react';
import {ArrowLeft,ArrowRight,Calendar,Group,Notification} from '@carbon/react/icons';
import type {NotificationEntry} from '../model';

const titles={shared_items:'Lista compartilhada',review:'Lembrete de compra',test:'Notificação de teste'};
const icons={shared_items:Group,review:Calendar,test:Notification};
const timeZone='America/Sao_Paulo';
const dateFormat=new Intl.DateTimeFormat('pt-BR',{day:'numeric',month:'short',year:'numeric',timeZone});
const timeFormat=new Intl.DateTimeFormat('pt-BR',{hour:'2-digit',minute:'2-digit',timeZone});
function when(value:string){const date=new Date(value);return (dateFormat.format(date)===dateFormat.format(new Date())?'Hoje':dateFormat.format(date))+' · '+timeFormat.format(date)}
export function NotificationBell({unread,active,onOpen}:{unread:number;active:boolean;onOpen:()=>void}){
 return <button className={'icon-action notification-bell'+(active?' nav-active':'')} aria-label={unread?`Notificações, ${unread} ${unread===1?'não lida':'não lidas'}`:'Notificações'} aria-current={active?'page':undefined} onClick={onOpen}><Notification size={22}/>{unread>0&&<span className="notification-badge" aria-hidden="true">{unread>99?'99+':unread}</span>}</button>;
}
export function NotificationCenter({entries,loading,loadingMore,hasMore,error,onBack,onOpen,onRetry,onMore}:{entries:NotificationEntry[];loading:boolean;loadingMore:boolean;hasMore:boolean;error:string;onBack:()=>void;onOpen:(entry:NotificationEntry)=>void;onRetry:()=>void;onMore:()=>void}){
 return <section className="notification-center" aria-labelledby="notification-heading">
  <button className="back" onClick={onBack}><ArrowLeft size={20}/> Minhas listas</button>
  <div className="notification-heading"><h1 id="notification-heading">Notificações</h1></div>
  {error&&<div className="notification-error"><InlineNotification kind="error" title="Não foi possível carregar" subtitle={error} hideCloseButton/><Button kind="tertiary" size="sm" onClick={onRetry}>Tentar novamente</Button></div>}
  {loading?<div className="loading"><InlineLoading description="Carregando notificações..."/></div>:entries.length===0&&!error?<div className="empty"><span className="empty-icon"><Notification size={30}/></span><h2>Nenhuma notificação por enquanto</h2><p>Os avisos das suas listas vão aparecer aqui.</p></div>:entries.length>0&&<div className="notification-list" aria-label="Histórico de notificações">
   {entries.map(entry=>{const Icon=icons[entry.kind];return <button className="notification-row" key={entry.id} onClick={()=>onOpen(entry)}><span className="notification-type-icon" aria-hidden="true"><Icon size={22}/></span><span className="notification-copy"><strong>{titles[entry.kind]}</strong><span className="notification-body">{entry.body}</span><time dateTime={entry.created_at}>{when(entry.created_at)}</time></span><ArrowRight size={20} aria-hidden="true"/></button>})}
  </div>}
  {hasMore&&<div className="notification-more"><Button kind="tertiary" size="md" disabled={loadingMore} onClick={onMore}>{loadingMore?'Carregando…':'Ver notificações anteriores'}</Button></div>}
 </section>;
}
