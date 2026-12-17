import test from 'node:test';
import assert from 'node:assert/strict';
import {activeSiteConfig,miniappOperations,resolveAppearance,instance} from '@drama/contracts';
import {bootstrapForSite} from '../src/modules/identity/index.js';
test('old configuration is sanitized without changing check-in rewards or source data',()=>{
 const appearance=resolveAppearance({});appearance.layouts.my.push(instance('subscribe'));
 const old={subscriptionTemplates:['old'],notificationTemplates:{},subscriptionReward:56,collectReward:20,checkinRewards:[5,8,10,12,15,18,25],myEntries:['collect','subscribe','welfare'],appearance,templateConfigurations:{classic:appearance},copy:{welfareRules:'订阅奖励每个用户仅可领取一次。',welfareTitle:'每天签到'},unrelated:{keep:true}};
 const original=structuredClone(old),clean=activeSiteConfig(old);
 assert.deepEqual(old,original);assert.equal(clean.subscriptionTemplates,undefined);assert.equal(clean.notificationTemplates,undefined);assert.equal(clean.subscriptionReward,undefined);assert.equal(clean.collectReward,undefined);assert.deepEqual(clean.checkinRewards,old.checkinRewards);assert.deepEqual(clean.myEntries,['collect','welfare']);assert.deepEqual(clean.unrelated,{keep:true});assert.deepEqual(clean.copy,{balanceTitle:'K币余额',paymentNotice:'',welfareFloat:'',welfareRules:'',welfareTitle:'每天签到'});
 const bootstrap=bootstrapForSite({id:'1',agentId:'1',domain:'test.local',appId:'wx-test',config:old,brandName:'Test',logoUrl:'',version:1});
 assert.ok(!('subscriptionTemplates'in bootstrap));assert.equal(bootstrap.copy?.welfareRules,'');assert.ok(!bootstrap.myEntries.includes('subscribe'));assert.ok(!bootstrap.appearance?.layouts.my.some(item=>item.type==='subscribe'));assert.ok(!('subscribe'in miniappOperations));
});

test('retiring subscription settings preserves saved templates that are not installed',()=>{
 const saved={...resolveAppearance({}),templateId:'future-template'};saved.layouts.my.push(instance('subscribe'));
 const clean=activeSiteConfig({templateConfigurations:{future:saved}});
 assert.deepEqual(clean.templateConfigurations,{future:{...saved,layouts:{...saved.layouts,my:saved.layouts.my.filter(item=>item.type!=='subscribe')}}});
});
