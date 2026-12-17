import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium,expect} from '@playwright/test';
import {chromePath} from './runtime.mjs';
import {createPool,exec,hash} from '../apps/server/src/core.js';
import {readFileSync} from 'node:fs';
const url=new URL(readFileSync('qa/rbac-harness.ts','utf8').match(/mysql:\/\/[^']+\/mysql/)![0]);url.port='23306';url.pathname='/drama';const db=createPool(url.toString());
const token=randomUUID(),out='qa/evidence/data-services-2026-10-27';let browser;const results:any[]=[];
try{
 await mkdir(out,{recursive:true});await exec(db,'INSERT INTO admin_session(token_hash,admin_id,expires_at) VALUES(?,5001,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 10 MINUTE))',[hash(token)]);
 browser=await chromium.launch({headless:true,executablePath:chromePath(chromium)});const page=await browser.newPage({viewport:{width:1600,height:1000}});page.setDefaultTimeout(12000);await page.addInitScript(t=>sessionStorage.setItem('drama-admin-token',t),token);
 let errors:string[]=[],httpErrors:any[]=[];page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.url().includes('/admin/v1/')&&r.status()>=400)httpErrors.push({path:new URL(r.url()).pathname,status:r.status()});});
 for(const [route,name] of [['reports','运营报表'],['finance-workbench','财务与渠道分析'],['tickets','客服工单'],['faqs','常见问题'],['agreements','协议版本'],['entry-logs','用户访问入口']]){
 errors=[];httpErrors=[];const checks:any[]=[];
 try{await page.goto('http://127.0.0.1:5174/#/'+route,{waitUntil:'networkidle'});await page.reload({waitUntil:'networkidle'});await expect(page.locator('.workspace')).toBeVisible();await expect(page.locator('.el-alert--error')).toHaveCount(0);
 const tabs=await page.getByRole('tab').allTextContents();for(const tab of tabs){await page.getByRole('tab',{name:tab,exact:true}).click();await page.waitForLoadState('networkidle');await expect(page.locator('.el-alert--error:visible')).toHaveCount(0);checks.push({tab,loaded:true});}
 if(route==='reports'){await page.getByRole('button',{name:'今日',exact:true}).click();await page.waitForLoadState('networkidle');await page.getByRole('button',{name:'近7天',exact:true}).click();await page.waitForLoadState('networkidle');const buttons=await page.getByRole('button').allTextContents();checks.push({buttons});const exportBtn=page.getByRole('button',{name:/导出/});if(await exportBtn.count()){const download=page.waitForEvent('download');await exportBtn.first().click();const d=await download;await d.saveAs(out+'/operations-export.csv');checks.push({export:d.suggestedFilename(),error:await d.failure()});}}
 await page.screenshot({path:out+'/'+route+'.png',fullPage:true});checks.push({rows:await page.locator('.el-table__body:visible tr').count()});assert.deepEqual(errors,[]);assert.deepEqual(httpErrors,[]);results.push({route,name,result:'PASS',checks});
 }catch(e){results.push({route,name,result:'FAIL',error:String(e),errors,httpErrors,checks});await page.screenshot({path:out+'/'+route+'-failure.png',fullPage:true});}
 }
 console.log(JSON.stringify(results,null,2));await writeFile(out+'/pages.json',JSON.stringify({at:new Date().toISOString(),results},null,2));if(results.some(r=>r.result==='FAIL'))process.exitCode=1;
}finally{await browser?.close();await exec(db,'DELETE FROM admin_session WHERE token_hash=?',[hash(token)]);await db.end();}
