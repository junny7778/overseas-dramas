import {chromium,expect} from '@playwright/test';
import {writeFile,unlink} from 'node:fs/promises';
import {chromePath} from './runtime.mjs';
const fixture=new URL('../apps/admin-web/order-alignment-fixture.html',import.meta.url);let browser;
try{
await writeFile(fixture,`<html><meta charset="utf-8"><div id="app"></div><script type="module">import {createApp,h} from 'vue';import ElementPlus from 'element-plus';import 'element-plus/dist/index.css';import '/src/style.css';import OrderDetail from '/src/components/OrderDetail.vue';createApp({render:()=>h('div',{style:'margin:24px;padding:24px;background:white'},h(OrderDetail,{row:{order_no:'D179274652049537119233',amount_fen:6000,status:'CREDITED',person_name:'剧友',person_public_id:'996088404',product_snapshot:{title:'60元K币包',coinBase:600,coinBonus:60}}}))}).use(ElementPlus).mount('#app');</script></html>`);
browser=await chromium.launch({executablePath:chromePath(chromium),headless:true});const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.goto('http://127.0.0.1:5174/order-alignment-fixture.html');
for(const width of [1440,1100]){await page.setViewportSize({width,height:1000});await expect(page.locator('.order-amount strong')).toHaveText('¥60.00');const amount=await page.locator('.order-amount strong').boundingBox();const value=await page.locator('.order-grid').first().locator('dt').nth(1).boundingBox();expect(Math.abs(amount.x-value.x)).toBeLessThan(1);}
await page.setViewportSize({width:390,height:844});await expect(page.locator('.order-amount strong')).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(errors).toEqual([]);console.log('PASS: amount aligns with second-column labels at desktop widths; mobile remains visible without overflow');
}finally{await browser?.close();await unlink(fixture).catch(()=>{});}
