import {useLayoutEffect,useRef,useState} from 'react';
import {Button} from '@carbon/react';
import {Checkmark,Renew,ArrowRight} from '@carbon/react/icons';
import {Progress} from './patterns';
import {moneyLabel} from '../money';
import {calendarDateLabel,reviewMessage} from '../recurrence';

type Props={
 active:boolean;checked:number;total:number;totalCents:number|null;disabled:boolean;
 review:{day:string;days:number}|null;onFinish:()=>void;onRepeat?:()=>void;onCurrent?:()=>void;
};
/** The same action moves from its reserved slot to the bottom when scrolled past. */
export function PurchaseSummary({active,checked,total,totalCents,disabled,review,onFinish,onRepeat,onCurrent}:Props){
 const slot=useRef<HTMLDivElement>(null);
 const [floating,setFloating]=useState(false);
 useLayoutEffect(()=>{
  if(!active){setFloating(false);return}
  let frame=0;
  const update=()=>{
   const anchor=slot.current;if(!anchor)return;
   const header=document.querySelector('.topbar');
   const threshold=Math.max(0,header?.getBoundingClientRect().bottom??0)+4;
   setFloating(anchor.getBoundingClientRect().top<threshold);
  };
  const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(update)};
  window.addEventListener('scroll',schedule,{passive:true});
  window.addEventListener('resize',schedule);
  const observer=typeof ResizeObserver!=='undefined'?new ResizeObserver(schedule):null;
  if(slot.current)observer?.observe(slot.current);
  const main=document.querySelector('.main');if(main)observer?.observe(main);
  update();
  return()=>{cancelAnimationFrame(frame);observer?.disconnect();window.removeEventListener('scroll',schedule);window.removeEventListener('resize',schedule)};
 },[active]);
 const hasAction=active||!!onRepeat||!!onCurrent;
 return <section className={'summary-panel'+(hasAction?' has-summary-action':'')} aria-label={active?'Progresso da compra':'Resumo da compra'}>
  <div className="summary-content">
   <h2>{active?'Progresso da compra':'Resumo da compra'}</h2>
   <div className="summary-numbers">
    <div className="big-progress">{checked}<span> / {total}</span></div>
    {!active&&<div className="summary-total"><span>Valor total</span><strong>{typeof totalCents==='number'?moneyLabel(totalCents):'Não informado'}</strong></div>}
   </div>
   <Progress checked={checked} total={total}/>
   {review&&<p className="review-date">Próxima revisão: {calendarDateLabel(review.day)} · {reviewMessage(review.days)}</p>}
  </div>
  {active?<div className="finish-slot" ref={slot}><div className={floating?'finish-action mobile-finish':'finish-action'}><Button renderIcon={Checkmark} disabled={disabled||!total} onClick={onFinish}>{floating?'Finalizar compra · '+checked+'/'+total:'Finalizar compra'}</Button></div></div>:onRepeat?<Button renderIcon={Renew} disabled={disabled} onClick={onRepeat}>Nova compra</Button>:onCurrent?<Button renderIcon={ArrowRight} onClick={onCurrent}>Compra atual</Button>:null}
 </section>
}
