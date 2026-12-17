import test from 'node:test';
import assert from 'node:assert/strict';
import {activeSiteConfig} from '@drama/contracts';
import {bootstrapForSite} from '../src/modules/identity/index.js';
import {definitions} from '../src/platform/resource-contract.js';

test('retired purchase controls cannot return through configuration and bootstrap',()=>{
 const old={requirePaymentConfirmation:true,requireGuardianConfirmation:true,dailySpendLimitFen:1,monthlySpendLimitFen:1,requirePhone:true,copy:{paymentNotice:'普通购买说明'},productIds:['1']};
 const original=structuredClone(old),clean=activeSiteConfig(old);
 for(const key of ['requirePaymentConfirmation','requireGuardianConfirmation','dailySpendLimitFen','monthlySpendLimitFen'])assert.ok(!(key in clean));
 assert.deepEqual(old,original);assert.deepEqual(clean.copy,{balanceTitle:"K币余额",welfareTitle:"每日签到 领免费K币",welfareFloat:"",welfareRules:"",...old.copy});assert.deepEqual(clean.productIds,['1']);assert.equal(clean.requirePhone,true);
 const result=bootstrapForSite({id:'1',agentId:'1',domain:'localhost',appId:'wx-test',config:old,brandName:'Test',logoUrl:'',version:1});
 assert.deepEqual(result.compliance,{requirePaymentConfirmation:false,requireGuardianConfirmation:false,dailySpendLimitFen:null,monthlySpendLimitFen:null,notice:'普通购买说明'});
});
test('agreement administration edits current content without version or minor fields',()=>{
 const row={site_id:null,title:'付费协议',kind:'payment',content:'当前正文',operator:'运营主体',status:'active'};
 assert.equal(definitions.agreements.schema.safeParse(row).success,true);
 for(const extra of [{kind:'minor'},{version_name:'v2'},{is_major:true}])assert.equal(definitions.agreements.schema.safeParse({...row,...extra}).success,false);
});
