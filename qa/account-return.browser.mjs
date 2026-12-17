import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
 const page=await browser.newPage();
 const titles=[];
 await page.exposeFunction('recordAccountTitle',title=>titles.push(title));
 await page.addInitScript(()=>{
  let previous='';
  new MutationObserver(()=>{const title=document.querySelector('.nav .title')?.textContent;if(title&&title!==previous){previous=title;void window.recordAccountTitle(title);}}).observe(document,{subtree:true,childList:true,characterData:true});
 });
 const base='http://127.0.0.1:5175/?promoLinkId=4001&devSite=localhost&devAppId=wx-development-site-a';
 await page.goto(`${base}#/pkg-account/recharge/index`);
 await page.locator('.nav .title').filter({hasText:'K币充值'}).waitFor();
 await page.getByText('选择充值金额',{exact:true}).waitFor();
 await page.locator('.nav .back').click();
 await page.waitForFunction(()=>!location.hash.includes('/pkg-account/recharge/index'));
 await page.locator('.nav .title').filter({hasText:'我的'}).waitFor();
 assert(!titles.some(t=>t.includes('实用工具箱')),'Account navigation flashed toolbox');
 console.log('PASS direct recharge returns to My without toolbox');
 await page.getByText('充值',{exact:true}).click();
 await page.getByText('选择充值金额',{exact:true}).waitFor();
 await page.reload();
 await page.getByText('选择充值金额',{exact:true}).waitFor();
 await page.locator('.nav .back').click();
 await page.locator('.nav .title').filter({hasText:'我的'}).waitFor();
 console.log('PASS refreshed recharge returns to My');
 await page.getByText('充值',{exact:true}).click();
 await page.getByText('选择充值金额',{exact:true}).waitFor();
 await page.locator('.nav .back').click();
 await page.locator('.nav .title').filter({hasText:'我的'}).waitFor();
 assert(!titles.some(t=>t.includes('实用工具箱')),'Account navigation flashed toolbox');
 console.log('PASS stacked recharge returns to My without toolbox');
}finally{await browser.close();}
