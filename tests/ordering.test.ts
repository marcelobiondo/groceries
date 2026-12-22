import {test} from 'node:test';
import assert from 'node:assert/strict';
import {moveAt,mergePendingOrder} from '../src/ordering.ts';
import type {Item} from '../src/model.ts';

test('moving a row up or down preserves all items and checked slots',()=>{
 assert.deepEqual(moveAt(['a','b','c'],0,2),['b','c','a']);
 assert.deepEqual(moveAt(['a','b','c'],2,0),['c','a','b']);
 assert.deepEqual(moveAt(['a','b','c'],0,-1),['a','b','c']);
 const items=['a','b','c','d'].map((id,index):Item=>({id,name:id,quantity:1,unit:'un',checked:index===1?1:0,checked_by:null}));
 assert.deepEqual(mergePendingOrder(items,['d','a','c']).map(i=>i.id),['d','b','a','c']);
 assert.deepEqual(mergePendingOrder(items,['d','b','c']).map(i=>i.id),['a','b','c','d']);
 assert.deepEqual(mergePendingOrder(items,['d','d','c']).map(i=>i.id),['a','b','c','d']);
});
