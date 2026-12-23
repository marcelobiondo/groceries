import {test} from 'node:test';
import assert from 'node:assert/strict';
import {nextReviewDay,reviewFor,daysUntil,REMINDER_DAYS,shoppingDay} from '../src/recurrence.ts';
import {parseTotal,validTotalCents,moneyLabel} from '../src/money.ts';

test('recurrence uses Brazilian calendar days, with monthly end-of-month clamping',()=>{
 const anchor='2026-12-22T05:00:00Z';
 assert.equal(nextReviewDay(anchor,'week'),'2026-12-29');
 assert.equal(nextReviewDay(anchor,'two_weeks'),'2027-01-05');
 assert.equal(nextReviewDay(anchor,'three_weeks'),'2027-01-12');
 assert.equal(nextReviewDay(anchor,'month'),'2027-01-22');
 assert.equal(nextReviewDay('2027-01-31T20:00:00Z','month'),'2027-02-28');
 assert.equal(nextReviewDay('2028-01-31T20:00:00Z','month'),'2028-02-29');
 assert.equal(shoppingDay(new Date('2026-12-23T01:00:00Z')),'2026-12-22');
 const list={recurrence:'week' as const,last_finished_at:anchor,active_id:null};
 assert.equal(reviewFor(list,new Date('2026-12-26T14:00:00Z'))?.days,REMINDER_DAYS);
 assert.equal(reviewFor(list,new Date('2026-12-30T14:00:00Z'))?.days,-1);
 assert.equal(reviewFor({...list,active_id:'in-progress'}),null);
 assert.equal(reviewFor({...list,last_finished_at:null}),null);
 assert.equal(reviewFor({...list,recurrence:null}),null);
 assert.equal(daysUntil('2026-12-23',new Date('2026-12-23T01:00:00Z')),1);
});

test('BRL input uses exact cents and distinguishes omitted, zero and invalid totals',()=>{
 for(const [input,expected] of [['',null],['0',0],['250,90',25090],['250.90',25090],['R$ 1.234,56',123456],['12,3',1230],['12',1200],['1.234',123400],['-1',undefined],['abc',undefined],['12,345',undefined],['123456789',undefined]] as const)assert.equal(parseTotal(input),expected,input);
 assert.equal(validTotalCents(1.5),false);
 assert.equal(validTotalCents('100'),false);
 assert.match(moneyLabel(24590),/245,90/);
});
