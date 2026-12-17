import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';
import {renderPromotionPage,renderPromotionUnavailable,type PromotionPageInput} from '../apps/server/src/modules/identity/promotion-page.js';
import {chromePath} from './runtime.mjs';

const fixture:PromotionPageInput={title:'测试短剧',backgroundType:'image',backgroundUrl:'https://assets.invalid/missing.jpg',posterUrl:'',buttonText:'打开小程序继续观看',code:'test-link',revision:2,face:'B',visitId:'visit',nonce:'testnonce'};
test('H5 rendering escapes configured text and unavailable content',()=>{
 const html=renderPromotionPage({...fixture,title:'</title><script>alert(1)</script>',buttonText:'<img onerror=alert(1)>'});
 assert.ok(html.includes('&lt;script&gt;'));assert.ok(!html.includes('<img onerror='));assert.ok(renderPromotionUnavailable('<iframe>',fixture.nonce).includes('&lt;iframe&gt;'));
});
test('mobile H5 handles failed media, actionable network failure and changed configuration',async()=>{
 const browser=await chromium.launch({executablePath:chromePath(chromium),headless:true});
 try{
 const context=await browser.newContext({viewport:{width:375,height:812}});const page=await context.newPage();let mode:'failure'|'changed'|'success'='failure';let submitted:unknown;
 await page.route('https://assets.invalid/**',route=>route.abort());
 await page.route('https://promotion.test/**',async route=>{
  if(route.request().method()==='POST'){submitted=route.request().postDataJSON();await route.fulfill({status:mode==='changed'?409:mode==='failure'?503:200,contentType:'application/json',body:JSON.stringify(mode==='success'?{url:'https://promotion.test/destination'}:{message:'暂时无法打开，请重试'})});}
  else if(route.request().url().endsWith('/destination'))await route.fulfill({body:'destination'});
  else await route.fulfill({contentType:'text/html',headers:{'Content-Security-Policy':"default-src 'none'; img-src https:; script-src 'nonce-testnonce'; style-src 'nonce-testnonce'; connect-src 'self'; base-uri 'none'"},body:renderPromotionPage(fixture)});
 });
 await page.goto('https://promotion.test/p/test-link');await page.getByRole('button',{name:'打开小程序继续观看'}).click();
 await page.getByRole('status').filter({hasText:'暂时无法打开，请重试'}).waitFor();
 assert.deepEqual(submitted,{revision:2,face:'B',visitId:'visit'});assert.equal(await page.getByRole('button',{name:'打开小程序继续观看'}).isEnabled(),true);
 mode='changed';await page.getByRole('button',{name:'打开小程序继续观看'}).click();await page.getByRole('status').filter({hasText:'页面内容已更新'}).waitFor();
 mode='success';await page.locator('#retry').click();await page.getByRole('button',{name:'打开小程序继续观看'}).click();await page.waitForURL('https://promotion.test/destination');
 await context.close();
 }finally{await browser.close();}
});
