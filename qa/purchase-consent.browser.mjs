import http from 'node:http';
import {mkdir,writeFile} from 'node:fs/promises';
const results=[];
import {chromium,expect} from '@playwright/test';
import {chromePath} from './runtime.mjs';
const base=process.env.CONSENT_H5_URL||'http://127.0.0.1:5275/?promoLinkId=4001';
const browser=await chromium.launch({executablePath:chromePath(chromium),headless:true});
try{
 for(const [name,path] of [['recharge','/pkg-account/recharge/index'],['vip','/pkg-account/vip/index'],['player','/pkg-player/player/index?dramaId=1001&episodeId=1102']]){
 const page=await browser.newPage({viewport:{width:390,height:844}});let orders=0,failAgreements=false;
 await page.route('**/api/v1/bootstrap',async route=>{const response=await route.fetch();const body=await response.json();await route.fulfill({response,json:{...body,flags:{...body.flags,requirePhone:false}}})});
 await page.route('**/api/v1/me',async route=>{const response=await route.fetch();const body=await response.json();await route.fulfill({response,json:{...body,phoneMasked:'138****0000'}})});
 await page.route('**/api/v1/agreements',async route=>{if(failAgreements)await route.fulfill({status:503,json:{code:'UNAVAILABLE',message:'协议加载失败'}});else await route.continue()});
 await page.route('**/api/v1/orders',async route=>{if(route.request().method()!=='POST')return route.continue();orders++;await new Promise(r=>setTimeout(r,300));await route.fulfill({status:503,json:{code:'UNAVAILABLE',message:'专项测试停止支付'}})});
 const session=await new Promise((resolve,reject)=>{const req=http.request((process.env.QA_BASE_URL||'http://127.0.0.1:3300')+'/api/v1/auth/login',{method:'POST',headers:{Host:'localhost',Referer:'https://servicewechat.com/wx-development-site-a/1/page-frame.html','Content-Type':'application/json'}},res=>{let raw='';res.on('data',c=>raw+=c);res.on('end',()=>resolve(JSON.parse(raw)))});req.on('error',reject);req.end(JSON.stringify({code:'dev:consent-browser-'+Date.now()}))});if(!session.token)throw new Error(JSON.stringify(session));await page.goto(base,{waitUntil:'networkidle'});await page.evaluate(token=>uni.setStorageSync('session-token',token),session.token);await page.goto(`${base}#${path}`,{waitUntil:'networkidle'});await page.reload({waitUntil:'networkidle'});
 if(name==='player'){await page.locator('.mask uni-input input').fill('137'+String(Date.now()).slice(-8));await page.locator('.mask uni-checkbox').nth(0).click();await page.locator('.mask uni-checkbox').nth(1).click();await page.locator('uni-button').filter({hasText:/^开发适配器绑定$/}).click();}
 const region=name==='player'?page.locator('.sheet'):page.locator('.purchase-footer');
 const checked=region.locator('.uni-checkbox-input svg');await expect(checked).toHaveCount(1,{timeout:20000});
 const checkbox=region.locator('uni-checkbox');await checkbox.click();await expect(checked).toHaveCount(0);
 const choices=page.locator('.product-card,.plan');expect(await choices.count()).toBeGreaterThan(1);const selectedBefore=await page.locator('.product-card.selected,.plan.selected').innerText();const alternative=page.locator('.product-card:not(.selected),.plan:not(.selected)').first();await alternative.click();await expect(page.locator('.product-card.selected,.plan.selected')).not.toHaveText(selectedBefore);await expect(checked).toHaveCount(0);
 const pay=region.locator('uni-button').filter({hasText:/立即充值|立即开通|立即支付/});await pay.click();await expect(page.getByText(/请.*同意.*协议/).first()).toBeVisible();expect(orders).toBe(0);
 await checkbox.click();failAgreements=true;await pay.click();await expect(page.getByText('协议加载失败',{exact:true}).first()).toBeVisible();expect(orders).toBe(0);
 failAgreements=false;await pay.evaluate(el=>{el.click();el.click()});await expect.poll(()=>orders).toBe(1);await expect(page.getByText('专项测试停止支付',{exact:true}).first()).toBeVisible();expect(orders).toBe(1);
 results.push(`PASS ${name}: default, cancel, actual product change, unavailable agreement, double submit`);console.log(results.at(-1));await page.close();
 }
}finally{await mkdir('qa/evidence/purchase-consent',{recursive:true});await writeFile('qa/evidence/purchase-consent/report.txt',results.join('\n')+'\n');await browser.close()}
