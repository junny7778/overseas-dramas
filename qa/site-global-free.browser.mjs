import {chromium,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {qaURL,chromePath} from './runtime.mjs';
const browser=await chromium.launch({executablePath:chromePath(chromium),headless:true}),page=await browser.newPage({viewport:{width:1440,height:1050}}),checks=[],errors=[];
page.on('pageerror',error=>errors.push(error.message));
try{
 const response=await page.request.post(qaURL('http://127.0.0.1:3000/admin/v1/auth/login'),{data:{username:'admin',password:process.env.QA_ADMIN_PASSWORD||'ChangeMe-local-only-2026'}});expect(response.ok()).toBe(true);const {token}=await response.json();
 const schemaResponse=await page.request.get(qaURL('http://127.0.0.1:3000/admin/v1/resources/site-dramas/schema'),{headers:{Authorization:'Bearer '+token}});const schema=await schemaResponse.json();expect(schema.fields.map(field=>field.key)).not.toContain('free_override');expect(schema.fields.map(field=>field.key)).toContain('price_override');checks.push('接口字段已移除本站免费集数，保留本站价格');
 await page.addInitScript(token=>sessionStorage.setItem('drama-admin-token',token),token);await page.goto(qaURL('http://127.0.0.1:5174/#/sites/1/dramas'));
 const workspace=page.locator('.site-workspace');await expect(workspace.getByRole('button',{name:'编辑站点',exact:true})).toBeVisible();await expect(workspace.getByRole('columnheader',{name:'本站单集价格',exact:true})).toBeVisible();await expect(workspace.getByRole('columnheader',{name:'本站免费集数',exact:true})).toHaveCount(0);await expect(workspace.getByText('免费剧集统一沿用短剧全局设置。',{exact:true})).toBeVisible();checks.push('本站短剧列表无免费覆盖列，并提示沿用全局');
 await workspace.getByRole('button',{name:'编辑站点',exact:true}).click();await expect(workspace.getByRole('button',{name:'修改',exact:true}).first()).toBeVisible();await workspace.getByRole('button',{name:'修改',exact:true}).first().click();await expect(workspace.locator('.site-fields').getByText('本站单集价格',{exact:true})).toBeVisible();await expect(workspace.locator('.site-fields').getByText('本站免费集数',{exact:true})).toHaveCount(0);checks.push('编辑表单无免费覆盖项，价格仍可编辑');
 await mkdir('qa/evidence/site-global-free',{recursive:true});await page.screenshot({path:'qa/evidence/site-global-free/editor.png',fullPage:true,animations:'disabled'});expect(errors).toEqual([]);await writeFile('qa/evidence/site-global-free/results.json',JSON.stringify({checks,errors},null,2));console.log(JSON.stringify({checks,errors},null,2));
}finally{await browser.close();}
