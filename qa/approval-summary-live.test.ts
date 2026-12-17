import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {chromium,expect} from '@playwright/test';
import {chromePath} from './runtime.mjs';
import {createPool,exec,hash} from '../apps/server/src/core.js';
import {operationValue} from '../apps/admin-web/src/services/admin-operations.js';
const db=createPool('mysql://root:drama_local_root@127.0.0.1:23306/drama');const token=randomUUID();let browser;
try{
 assert.equal(operationValue({kind:'refund',amount_fen:990},'summary'),'整单退款 ¥9.90');
 assert.equal(operationValue({kind:'adjust',payload:{delta:-100}},'summary'),'扣减 100 K币');
 assert.equal(operationValue({kind:'coin_grant',payload:{amount:100}},'summary'),'补偿 100 K币');
 assert.equal(operationValue({kind:'member_grant',payload:{days:7}},'summary'),'补偿 7 天会员');
 assert.equal(operationValue({kind:'refund',target_id:'internal'},'related_object'),'订单信息不可用');
 assert.ok(!String(operationValue({kind:'coin_grant',target_id:'internal',payload:{}},'summary')).includes('internal'));
 await exec(db,'INSERT INTO admin_session(token_hash,admin_id,expires_at) VALUES(?,5001,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 5 MINUTE))',[hash(token)]);
 const response=await fetch('http://localhost:3000/admin/v1/approvals?q='+encodeURIComponent('审批验收1026'),{headers:{authorization:'Bearer '+token}});assert.equal(response.status,200);const body=await response.json() as any;assert.equal(body.items.length,4);
 for(const r of body.items){if(r.kind==='refund'){assert.equal(Number(r.amount_fen),990);assert.match(r.order_no,/^D/);}else{assert.match(r.person_name,/审批验收1026/);assert.ok(r.person_public_id);}}
 for(const item of body.items){const response=await fetch('http://localhost:3000/admin/v1/approvals/'+item.id,{headers:{authorization:'Bearer '+token}});assert.equal(response.status,200);const d=await response.json() as any;if(item.kind==='adjust')assert.equal(Number(d.currentBalance),1500);}
 browser=await chromium.launch({executablePath:chromePath(chromium),headless:true});const page=await browser.newPage({viewport:{width:1600,height:1100}});const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(t=>sessionStorage.setItem('drama-admin-token',t),token);
 await page.goto('http://localhost:5174/#/approvals?view=all');
 for(const r of body.items){const summary=String(operationValue(r,'summary'));await expect(page.locator('.el-table__body').getByText(summary,{exact:true}).first()).toBeVisible();const text=String(operationValue(r,'related_object'));if(r.kind!=='refund'){assert.equal(text,String(r.person_public_id));assert.ok(!text.includes(r.person_name));}const link=page.locator('.el-table__body').getByRole('button',{name:text,exact:true}).first();await expect(link).toBeVisible();}
 await page.screenshot({path:'/tmp/approval-list-layout.png',fullPage:true});
 const member=body.items.find((r:any)=>r.kind==='member_grant');await page.goto('http://localhost:5174/#/approvals/'+member.id+'/detail');await expect(page.locator('h1')).toContainText('补偿 7 天会员');await expect(page.locator('h1')).not.toContainText(member.id);await expect(page.locator('.approval-detail')).toBeVisible();await expect(page.locator('.approval-detail')).not.toContainText('requestSite');await expect(page.locator('h1 .el-tag')).toHaveText('待审批');await page.screenshot({path:'/tmp/approval-detail-live.png',fullPage:true,animations:'disabled'});await page.goto('http://localhost:5174/#/approvals?view=all');
 const refund=body.items.find((r:any)=>r.kind==='refund');await page.locator('.el-table__body').getByRole('button',{name:refund.order_no,exact:true}).click();await expect(page).toHaveURL(new RegExp('/orders/'+refund.target_id+'/detail'));await expect(page.getByText(refund.order_no,{exact:true}).first()).toBeVisible();
 await page.goto('http://localhost:5174/#/approvals?view=all');const person=body.items.find((r:any)=>r.kind==='coin_grant');await page.locator('.el-table__body').getByRole('button',{name:String(operationValue(person,'related_object')),exact:true}).click();await expect(page).toHaveURL(new RegExp('/people/'+person.target_id+'/detail'));assert.deepEqual(errors,[]);
 console.log('PASS four real approval summaries, API reference fields, order and user navigation, missing-data fallback; approvals untouched');
}finally{await browser?.close();await exec(db,'DELETE FROM admin_session WHERE token_hash=?',[hash(token)]);await db.end();}
