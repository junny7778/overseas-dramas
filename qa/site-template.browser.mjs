import {chromium,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromePath} from './runtime.mjs';
import {resolveAppearance,instance} from '../packages/contracts/dist/index.js';
const browser=await chromium.launch({executablePath:chromePath(chromium),headless:true});
const page=await browser.newPage({viewport:{width:1440,height:1050}});
const errors=[],businessRequests=[];page.on('console',message=>{if(message.type()==='error')console.log('CONSOLE',message.text())});page.on('pageerror',error=>errors.push(error.message));
page.on('request',request=>{if(request.url().includes(':5175/api/'))businessRequests.push(request.url());});
try{
 const login=await page.request.post('http://127.0.0.1:3000/admin/v1/auth/login',{data:{username:'admin',password:process.env.QA_ADMIN_PASSWORD||'ChangeMe-local-only-2026'}});expect(login.ok()).toBe(true);const {token}=await login.json();
 await page.goto('http://127.0.0.1:5174');await page.evaluate(token=>sessionStorage.setItem('drama-admin-token',token),token);
 // Discover app token storage without mutating a site.
 await page.getByPlaceholder('账号').count();
 const appearance=resolveAppearance({});appearance.layouts.home=[instance('new'),instance('banner'),instance('must'),instance('welfare',0,'content')];appearance.layouts.my=[instance('support'),instance('recharge'),instance('member')];
 await page.route('**/admin/v1/sites/1/preview',route=>route.fulfill({json:{siteId:'1',version:12,publishedVersion:11,published:{},draft:{config:{appearance,brand:{name:'样式预览测试',logoUrl:''},theme:{primary:'#246bce',secondary:'#e7f0fc'},copy:{welfareFloat:'测试福利文案'}},home_config:[],channel:[],promo_link:[],site_drama:[]}}}));
 await page.goto('http://127.0.0.1:5174/#/sites/1/preview');await page.reload();
 await page.waitForTimeout(1500);await page.screenshot({path:'/tmp/site-template-debug.png',fullPage:true});
 const frame=page.frameLocator('iframe[title="站点草稿实际页面预览"]');
 await expect(frame.getByText('样式预览测试',{exact:true})).toBeVisible({timeout:20000});
 await expect(frame.getByText('新剧榜',{exact:true})).toBeVisible();await expect(frame.getByText('必看榜',{exact:true})).toBeVisible();
 await expect(frame.getByText('测试福利文案',{exact:true})).toBeVisible();
 await page.locator('iframe').scrollIntoViewIfNeeded();await frame.locator('.tabs uni-button').filter({hasText:'我的'}).click();await expect(frame.getByText('联系客服',{exact:true})).toBeVisible();
 await mkdir('qa/evidence/site-templates',{recursive:true});await page.screenshot({path:'qa/evidence/site-templates/preview-my.png',fullPage:true});
 await frame.locator('.balance-actions uni-button').filter({hasText:'充值'}).click();await expect(frame.getByText('示例币包',{exact:true})).toBeVisible({timeout:10000});
 await page.goto('http://127.0.0.1:5174/#/sites/1/edit');
 await expect(page.locator('.template-sketch')).toBeVisible();
 await page.locator('.add-module .el-select').click();await page.getByRole('option',{name:'新剧榜',exact:true}).click();await page.getByRole('button',{name:'添加模块',exact:true}).click();
 const added=page.locator('.module-row[data-module="new"]');await expect(added).toBeVisible();
 await added.getByPlaceholder('标题（留空使用默认）').fill('运营配置的榜单');await added.getByRole('button',{name:'上移',exact:true}).click();
 const order=await page.locator('.module-row').evaluateAll(items=>items.map(item=>item.getAttribute('data-module')));expect(order.at(-2)).toBe('new');
 await added.getByRole('button',{name:'移除',exact:true}).click();await expect(added).toHaveCount(0);
 await page.getByRole('tab',{name:'主题颜色',exact:true}).click();await expect(page.getByText('播放器背景',{exact:true})).toBeVisible();
 await page.screenshot({path:'qa/evidence/site-templates/editor-theme.png',fullPage:true});
 expect(businessRequests).toEqual([]);expect(errors).toEqual([]);await writeFile('qa/evidence/site-templates/browser.json',JSON.stringify({status:'PASS',businessRequests,errors},null,2));
 console.log('PASS: real H5 draft layout, copy, theme, account order and no business API requests');
}catch(error){console.log('ERRORS',errors);for(const frame of page.frames())console.log('FRAME',frame.url(),(await frame.locator('body').innerText()).slice(0,2500));throw error;}finally{await browser.close();}
