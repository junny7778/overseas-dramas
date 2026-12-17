import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveCheckinRewards,CheckinRewardsSchema,activeSiteConfig} from '@drama/contracts';

test('missing site rewards use the existing payout defaults without modifying config',()=>{
 const config={};
 assert.deepEqual(resolveCheckinRewards(config),[5,8,10,12,15,18,25]);
 assert.deepEqual(resolveCheckinRewards({checkinRewards:null}),[5,8,10,12,15,18,25]);
 assert.deepEqual(config,{});
 const rewards=resolveCheckinRewards(config);rewards[0]=999;
 assert.equal(resolveCheckinRewards({})[0],5);
});
test('custom rewards survive published config normalization, including zero and the maximum',()=>{
 const values=[0,10,20,30,40,50,100000];
 const config={checkinRewards:values};
 assert.deepEqual(resolveCheckinRewards(activeSiteConfig(config)),values);
 assert.deepEqual(resolveCheckinRewards(config),values);
 assert.notEqual(resolveCheckinRewards(config),values);
});
test('invalid rewards are rejected instead of silently displaying a different payout',()=>{
 for(const value of [[],[1,2,3,4,5,6],[1,2,3,4,5,6,7,8],[-1,2,3,4,5,6,7],[1.5,2,3,4,5,6,7],[100001,2,3,4,5,6,7],['5',2,3,4,5,6,7]]){
  assert.equal(CheckinRewardsSchema.safeParse(value).success,false);
  assert.throws(()=>resolveCheckinRewards({checkinRewards:value}));
 }
});
