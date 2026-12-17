import test from 'node:test';
import assert from 'node:assert/strict';
import {groupGrants,matchesGrant,type RoleBinding} from '../src/services/role-grants.js';
const bindings:RoleBinding[]=[
 {roleId:'operator',roleName:'运营',scope:'sites',siteIds:['1','2']},
 {roleId:'editor',roleName:'编辑',scope:'platform',siteIds:[]},
 {roleId:'operator',roleName:'运营',scope:'platform',siteIds:[]}
];
test('role grouping retains each independent scope without changing authorization',()=>{
 const original=structuredClone(bindings);
 const groups=groupGrants(bindings);
 assert.equal(groups.length,2);
 assert.deepEqual(groups[0]?.bindings,[bindings[0],bindings[2]]);
 assert.deepEqual(bindings,original);
 assert.equal(groups[0]?.bindings[0]?.scope,'sites');
 assert.deepEqual(groupGrants([]),[]);
});
test('role and scope filters must match one binding',()=>{
 assert.equal(matchesGrant(bindings,'editor','sites'),false);
 assert.equal(matchesGrant(bindings,'editor','platform'),true);
 assert.equal(matchesGrant(bindings,'operator','sites'),true);
 assert.equal(matchesGrant(bindings,'','platform'),true);
 assert.equal(matchesGrant(bindings,'editor',''),true);
 assert.equal(matchesGrant(bindings,'','all_sites'),false);
 assert.equal(matchesGrant([],'',''),true);
 assert.equal(matchesGrant([],'operator',''),false);
});
test('identical display names remain separate roles',()=>{
 assert.equal(groupGrants([{...bindings[0]!,roleName:'管理员'},{...bindings[1]!,roleName:'管理员'}]).length,2);
});
