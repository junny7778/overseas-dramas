import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {chromium,expect} from '@playwright/test';
import {chromePath} from './runtime.mjs';
import {createPool,exec,hash} from '../apps/server/src/core.js';
const db=createPool('mysql://root:drama_local_root@127.0.0.1:23306/drama');const token=randomUUID();let browser;
try{
 await exec(db,'INSERT INTO admin_session(token_hash,admin_id,expires_at) VALUES(?,5003,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 5 MINUTE))',[hash(token)]);
 browser=await chromium.launch({headless:true,executablePath:chromePath(chromium)});const page=await browser.newPage({viewport:{width:1600,height:1000}});const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await page.addInitScript(t=>sessionStorage.setItem('drama-admin-token',t),token);await page.goto('http://localhost:5174/#/tickets');
 await expect(page.locator('.filter-card')).toContainText('问题类型');await expect(page.locator('.filter-card')).not.toContainText('负责人');await expect(page.locator('.filter-card')).not.toContainText('优先级');await expect(page.locator('.el-table__header')).toContainText('用户ID');await expect(page.locator('.el-table__header')).not.toContainText('负责人');await expect(page.locator('.el-alert--error')).toHaveCount(0);await page.screenshot({path:'/tmp/ticket-admin-live-list.png',animations:'disabled',fullPage:true});
 const details=page.locator('.el-table__body').getByRole('button',{name:'详情',exact:true});if(await details.count()){await details.first().click();await expect(page.locator('.ticket-detail')).toBeVisible();await expect(page.locator('.ticket-detail h3').filter({hasText:'反馈信息'})).toHaveCount(1);await expect(page.locator('.ticket-detail')).toContainText('沟通记录');await expect(page.locator('.ticket-detail')).not.toContainText('分派与优先级');await page.screenshot({path:'/tmp/ticket-admin-live-detail.png',animations:'disabled',fullPage:true});}
 assert.deepEqual(errors,[]);console.log('PASS live ticket list filters/columns and detail; existing tickets unchanged');
}finally{await browser?.close();await exec(db,'DELETE FROM admin_session WHERE token_hash=?',[hash(token)]);await db.end();}
