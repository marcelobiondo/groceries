import {test} from 'node:test';
import assert from 'node:assert/strict';
import {displayNameFor} from '../worker/profile.ts';

test('profile names match the verified email and leave other accounts unchanged',()=>{
 const profiles=JSON.stringify({'owner123@example.test':'Marcelo'});
 assert.equal(displayNameFor('OWNER123@example.test',profiles),'Marcelo');
 assert.equal(displayNameFor('owner123@other.test',profiles),'Owner123');
 assert.equal(displayNameFor('gabriele.silva@example.test',profiles),'Gabriele');
 assert.equal(displayNameFor('owner123@example.test','invalid json'),'Owner123');
 assert.equal(displayNameFor('owner123@example.test','{"owner123@example.test":42}'),'Owner123');
 assert.equal(displayNameFor('owner123@example.test'),'Owner123');
});
