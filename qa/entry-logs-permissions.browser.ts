import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {chromium,expect} from '@playwright/test';
import {chromePath} from './runtime.mjs';
import {createPool,exec,hash} from '../apps/server/src/core.js';
const db=createPool('mysql://root:drama_local_root@127.0.0.1:23306/drama');const token=randomUUID();let browser;
try{
 await exec(db,'INSERT INTO admin_session(token_hash,admin_id,expires_at) VALUES(?,5001,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 5 MINUTE))',[hash(token)]);
 browser=await chromium.launch({headless:true,executablePath:chromePath(chromium)});const page=await browser.newPage({viewport:{width:1600,height:1000}});const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));await page.addInitScript(t=>sessionStorage.setItem('drama-admin-token',t),token);await page.goto('http://localhost:5174/#/entry-logs');
 await page.route('**/admin/v1/me',async route=>{const response=await route.fetch();const body=await response.json();body.permissions=['report.read'];body.grants=body.grants.map((g:any)=>({...g,permissions:g.permissions.includes('report.read')?['report.read']:[]}));await route.fulfill({response,json:body});});
 await page.route('**/admin/v1/resources/**',route=>route.fulfill({status:403,contentType:'application/json',body:JSON.stringify({message:'无权访问',code:'FORBIDDEN'})}));
 await page.reload();await expect(page.locator('.el-table__body').getByRole('button',{name:'详情',exact:true}).first()).toBeVisible();await expect(page.locator('.el-table__body').getByRole('button',{name:/^\d+$/})).toHaveCount(0);await page.locator('.filter-card .el-form-item').filter({has:page.locator('.el-form-item__label',{hasText:/^站点$/})}).locator('.el-select').click();await expect(page.locator('.el-select-dropdown:visible .el-select-dropdown__item').first()).toBeVisible();console.log('PASS report-only UI: authorized site options available without site.read');await page.keyboard.press('Escape');await page.locator('.el-table__body').getByRole('button',{name:'详情',exact:true}).first().click();await expect(page.locator('.entry-info')).toBeVisible();await expect(page.locator('.entry-user-link')).toHaveCount(0);await page.setViewportSize({width:600,height:900});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);console.log('PASS report-only detail, no unauthorized user link, narrow layout');
}finally{await browser?.close();await exec(db,'DELETE FROM admin_session WHERE token_hash=?',[hash(token)]);await db.end();}
