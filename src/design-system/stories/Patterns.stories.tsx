import type {Meta,StoryObj} from '@storybook/react-vite';
import {ListCard,Progress,EmptyLists,Brand} from '../patterns';
const meta={title:'Groceries/Patterns',component:ListCard} satisfies Meta<typeof ListCard>;
export default meta;
export const SharedList:StoryObj<typeof meta>={args:{list:{id:'demo',name:'Compras do mês',recurring:1,recurrence:'month',role:'owner',members:3,active_id:'1',last_id:null,last_finished_at:null,last_total_cents:null,last_total:0,last_checked:0,total:12,checked:5,created_at:'2026-12-22'},onOpen:()=>{}}};
export const BrandAndProgress={render:()=> <div style={{display:'grid',gap:24,maxWidth:360}}><Brand/><Progress checked={8} total={12}/></div>};
export const Empty={render:()=> <EmptyLists onNew={()=>{}}/>};
