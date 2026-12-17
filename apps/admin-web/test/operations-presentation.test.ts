import test from 'node:test';
import assert from 'node:assert/strict';
import {displayValue,emptyValue,fieldLabel,statusLabel} from '../src/services/presentation';

test('the same stored enum communicates the correct business task in each context',()=>{
 assert.equal(displayValue('member','kind','products'),'会员套餐');
 assert.equal(displayValue('coin','kind','products'),'K币套餐');
 assert.equal(displayValue('coin','type','products'),'K币套餐');
 assert.equal(displayValue('order_credited','name','reports'),'商品权益到账');
 assert.equal(fieldLabel('is_first_charge'),'首次购买K币专享');
 assert.equal(displayValue('member','kind','agreements'),'会员服务协议');
 assert.equal(displayValue('member','kind','dramas'),'会员可看');
 assert.equal(displayValue('payment','type','conversions'),'支付成功');
 assert.equal(displayValue('payment','kind','agreements'),'付费协议');
 assert.equal(displayValue('payment','type','tickets'),'付费问题');
 assert.equal(fieldLabel('actor_name'),'操作人');
});
test('operators can distinguish no action required, failed execution, and unknown states',()=>{
 assert.equal(statusLabel('not_required','status','conversions'),'无需回传');
 assert.equal(statusLabel('delivered','status','conversions'),'回传成功');
 assert.equal(statusLabel('blocked','executionStatus','approvals'),'执行受阻');
 assert.equal(statusLabel('deleted','status','people'),'已注销');
 assert.match(statusLabel('future_state','status','orders'),/future_state/);
 assert.notEqual(statusLabel('future_state','status','orders'),'待确认');
});
test('business-day values never appear as machine timestamps and monetary units stay exact',()=>{
 assert.equal(displayValue('2026-10-20T00:00:00.000Z','day'),'2026-10-20');
 assert.equal(displayValue('2026-10-20T16:00:00.000Z','created_at'),'2026/10/21 00:00:00');
 assert.equal(displayValue(6001,'amount_fen'),'¥60.01');
 assert.equal(displayValue(-10,'delta'),'-10');
});
test('absence, inherited settings and global scope do not masquerade as incomplete configuration',()=>{
 assert.equal(displayValue(null,'site_id','agreements'),'全部站点通用');
 assert.equal(displayValue(null,'product_ids','channels'),'沿用站点商品');
 assert.equal(displayValue([],'orders','people'),'暂无订单');
 assert.equal(emptyValue('execution_error','approvals'),'无异常');
 assert.equal(fieldLabel('config',undefined,'merchants'),'收款配置');
});
test('business presentation retains diagnostic unknowns without exposing configured secrets',()=>{
 assert.equal(displayValue('EXISTING_QUALIFICATION','reason','entry-logs'),'已有观看资格');
 assert.match(displayValue('new_domain.new_action','action','audit-logs'),/new_domain.new_action/);
 assert.equal(displayValue('do-not-display','api_v3_key','merchants'),'已配置（隐藏内容）');
 assert.equal(displayValue('identity_resolve','name','reports'),'用户身份识别');
});

test('first-purchase exclusivity displays its switch state instead of storage values',()=>{
 for(const value of [0,false,'0'])assert.equal(displayValue(value,'is_first_charge','products'),'未开启');
 for(const value of [1,true,'1'])assert.equal(displayValue(value,'is_first_charge','products'),'已开启');
 assert.equal(displayValue(null,'is_first_charge','products'),'未设置');
 assert.equal(displayValue(0,'coin_bonus','products'),'0');
 assert.equal(displayValue(false,'require_phone','sites'),'否');
});

test('promotion material states use Chinese business labels',()=>{
 for(const [state,label]of Object.entries({missing:'未生成',ready:'可用',expired:'已过期',failed:'生成失败'}))assert.equal(displayValue(state,'material_status','promo-links'),label);
});

test('feedback types and lifecycle use consistent operator language',()=>{
 for(const [key,label] of Object.entries({content:'内容问题',payment:'付费问题',playback:'播放问题',infringement:'侵权投诉',other:'其他'}))assert.equal(statusLabel(key,'type','tickets'),label);
 assert.equal(statusLabel('waiting','status','tickets'),'待补充');
 assert.equal(statusLabel('closed','status','tickets'),'已解决');
});
