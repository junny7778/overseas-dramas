import {chromium,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromePath} from './runtime.mjs';
const browser=await chromium.launch({executablePath:chromePath(chromium),headless:true});const context=await browser.newContext({viewport:{width:1560,height:1050}}),page=await context.newPage(),checks=[],errors=[];page.on('pageerror',e=>errors.push(e.message));const out='qa/evidence/site-live-preview';
try{
 const login=await page.request.post('http://127.0.0.1:3000/admin/v1/auth/login',{data:{username:'admin',password:process.env.QA_ADMIN_PASSWORD||'ChangeMe-local-only-2026'}});expect(login.ok()).toBe(true);const {token}=await login.json();await page.addInitScript(t=>{if(location.origin==='http://127.0.0.1:5174')sessionStorage.setItem('drama-admin-token',t)},token);
 const sites=await (await page.request.get('http://127.0.0.1:3000/admin/v1/resources/sites',{headers:{Authorization:'Bearer '+token}})).json();const site=sites.items.find(s=>String(s.id)==='2')??sites.items[0];const url=`http://127.0.0.1:5174/#/sites/${site.id}/edit?section=config`;
 const block=route=>route.abort();await page.route('http://127.0.0.1:5175/**',block);await page.goto(url);await expect(page.getByText('预览服务未连接，请检查预览服务后重新连接。',{exact:true})).toBeVisible({timeout:18000});await expect(page.getByRole('button',{name:'取消编辑',exact:true})).toBeEnabled();
 await page.unroute('http://127.0.0.1:5175/**',block);await page.getByRole('button',{name:'重新连接预览',exact:true}).click();const frame=page.frameLocator('.appearance-preview iframe');await expect(frame.locator('.hero-title')).toHaveText('示例效果图',{timeout:20000});checks.push('服务中断明确提示，编辑仍可操作，重连恢复');
 const primary=await frame.locator('.app').first().evaluate(el=>getComputedStyle(el).getPropertyValue('--primary').trim());
 await frame.locator('body').evaluate(()=>window.dispatchEvent(new MessageEvent('message',{source:window.parent,origin:'https://untrusted.invalid',data:{type:'site-preview-config',config:{theme:{primary:'#123456'}}}})));
 await frame.locator('body').evaluate(()=>window.dispatchEvent(new MessageEvent('message',{source:window,origin:'http://127.0.0.1:5174',data:{type:'site-preview-config',config:{theme:{primary:'#123456'}}}})));
 expect(await frame.locator('.app').first().evaluate(el=>getComputedStyle(el).getPropertyValue('--primary').trim())).toBe(primary);checks.push('错误来源或错误窗口的配置消息被忽略');
 await page.evaluate(()=>{window.__previewErrors=[];window.addEventListener('message',e=>{if(e.data?.type==='site-preview-error')window.__previewErrors.push(e.data);});document.querySelector('.appearance-preview iframe').contentWindow.postMessage({type:'site-preview-config',revision:999,config:{appearance:{templateId:'invalid'}}},'http://127.0.0.1:5175');});
 await expect.poll(()=>page.evaluate(()=>window.__previewErrors.length)).toBe(1);await expect(frame.locator('.hero-title')).toHaveText('示例效果图');checks.push('无效配置被拒绝且保留上次有效画面');
 // Stub only the identity response to exercise UI permission gating; do not alter roles.
 await page.route('**/admin/v1/me',async route=>{const response=await route.fetch(),body=await response.json();body.grants=body.grants.map(g=>({...g,permissions:g.permissions.filter(p=>p!=='site.config.preview')}));body.permissions=body.permissions.filter(p=>p!=='site.config.preview');await route.fulfill({response,json:body});});
 await page.reload();await expect(page.locator('.appearance-editor')).toBeVisible();await expect(page.locator('.appearance-preview')).toHaveCount(0);await expect(page.locator('iframe')).toHaveCount(0);checks.push('无预览权限仍可编辑配置且不加载预览');
 expect(errors).toEqual([]);await mkdir(out,{recursive:true});await writeFile(out+'/boundary-results.json',JSON.stringify({checks,errors},null,2));console.log(JSON.stringify({checks,errors},null,2));
}catch(e){await page.screenshot({path:out+'/boundary-failure.png',fullPage:true});throw e;}finally{await browser.close();}
