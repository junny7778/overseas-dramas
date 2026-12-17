import {test} from 'node:test';
import assert from 'node:assert/strict';
import {refundableMemberMillis} from '../src/modules/assets/refunds.js';
test('refund removes purchased days even after partial use, capped at remaining membership',()=>{
 const now=100000,day=86400000;
 assert.equal(refundableMemberMillis(now+50*day,now,30),30*day);
 assert.equal(refundableMemberMillis(now+10*day,now,30),10*day);
 assert.equal(refundableMemberMillis(now-day,now,30),0);
 assert.equal(refundableMemberMillis(now+50*day,now,0),0);
});
