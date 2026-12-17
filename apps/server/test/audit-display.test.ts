import test from 'node:test';
import assert from 'node:assert/strict';
import {auditSiteLabel,auditTargetLabel} from '../src/modules/admin/audit-display.js';
test('audit targets show type and readable identity without exposing raw internal IDs',()=>{
 assert.equal(auditTargetLabel({action:'admin.login',target_id:'5001'},'admin'),'后台账号 · admin');
 assert.equal(auditTargetLabel({action:'person.view360',target_id:'999'},'用户编号 123'),'用户 · 用户编号 123');
 assert.equal(auditTargetLabel({action:'rbac.role.update',details:{before:{name:'运营'}}}),'角色 · 运营');
 assert.equal(auditTargetLabel({action:'orders.check'},'D123'),'订单 · D123');
 assert.equal(auditTargetLabel({action:'unknown',target_id:'123'}),'操作对象 · 名称未记录（编号见详情）');
});
test('audit site classification never treats unknown history as platform-wide',()=>{
 assert.equal(auditSiteLabel({site_id:'1',action:'admin.login'},'测试站'),'测试站');
 assert.equal(auditSiteLabel({site_id:'1'}),'站点资料不可用');
 assert.equal(auditSiteLabel({action:'admin.login'}),'平台操作');
 assert.equal(auditSiteLabel({action:'rbac.role.update'}),'平台操作');
 assert.equal(auditSiteLabel({action:'person.view360'}),'跨站点');
 assert.equal(auditSiteLabel({action:'legacy.update'}),'未记录');
});
