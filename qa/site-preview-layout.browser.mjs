import {chromium,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {qaURL,chromePath} from './runtime.mjs';
const browser=await chromium.launch({executablePath:chromePath(chromium),headless:true});
const page=await browser.newPage({viewport:{width:1560,height:1100}}),checks=[],errors=[];
page.on('pageerror',error=>errors.push(error.message));
const out='qa/evidence/site-preview-layout';
try{
 const login=await page.request.post(qaURL('http://127.0.0.1:3000/admin/v1/auth/login'),{data:{username:'admin',password:process.env.QA_ADMIN_PASSWORD||'ChangeMe-local-only-2026'}});expect(login.ok()).toBe(true);const {token}=await login.json();
 const response=await page.request.get(qaURL('http://127.0.0.1:3000/admin/v1/resources/sites'),{headers:{Authorization:'Bearer '+token}});const sites=await response.json();const site=sites.items.find(row=>String(row.id)==='2')??sites.items.find(row=>Number(row.published_version)>0);expect(site).toBeTruthy();
 await page.addInitScript(token=>sessionStorage.setItem('drama-admin-token',token),token);
 await page.goto(qaURL(`http://127.0.0.1:5174/#/sites/${site.id}/detail`));
 const details=page.locator('.information-details'),preview=page.locator('.information-preview');await expect(details).toBeVisible();await expect(preview).toBeVisible();const left=await details.boundingBox(),right=await preview.boundingBox();expect(left.x+left.width).toBeLessThanOrEqual(right.x);checks.push('桌面：基本信息左侧，预览右侧');
 const frame=page.frameLocator('.information-preview iframe');await expect(frame.locator('.hero-title')).toHaveText('示例效果图',{timeout:20000});await expect(frame.getByText('草稿页面效果',{exact:true})).toHaveCount(0);checks.push('banner显示示例效果图，无旧文案');
 await expect.poll(()=>frame.locator('img').evaluateAll(images=>images.some(image=>image.src.includes('/static/photos/preview/hero.png')&&image.naturalWidth>0))).toBe(true);
 await expect.poll(()=>frame.locator('img').evaluateAll(images=>images.filter(image=>/\/static\/photos\/preview\/poster[12]\.png/.test(image.src)&&image.naturalWidth>0).length)).toBeGreaterThanOrEqual(2);
 await expect(frame.locator('img[src*="/static/photos/avatar.png"]')).toHaveCount(0);checks.push('banner和短剧封面均成功加载，未使用头像占位图');
 await mkdir(out,{recursive:true});await page.screenshot({path:out+'/desktop.png',fullPage:true,animations:'disabled'});
 await page.setViewportSize({width:800,height:1000});const top=await details.boundingBox(),bottom=await preview.boundingBox();expect(top.y+top.height).toBeLessThanOrEqual(bottom.y);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);checks.push('窄屏：基本信息在前，预览在后，无横向溢出');
 expect(errors).toEqual([]);await writeFile(out+'/results.json',JSON.stringify({siteId:site.id,checks,errors},null,2));console.log(JSON.stringify({checks,errors},null,2));
}catch(error){await mkdir(out,{recursive:true});await page.screenshot({path:out+'/failure.png',fullPage:true,animations:'disabled'});throw error;}finally{await browser.close();}
