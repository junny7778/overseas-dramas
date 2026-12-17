import {chromium,expect} from '@playwright/test';
import {writeFile,unlink} from 'node:fs/promises';
import {chromePath} from './runtime.mjs';
const fixture=new URL('../apps/admin-web/channel-sales-fixture.html',import.meta.url);let browser;
try{
await writeFile(fixture,`<html><meta charset="utf-8"><div id="app" class="page-body"></div><script type="module">import {createApp,h,reactive} from 'vue';import ElementPlus from 'element-plus';import 'element-plus/dist/index.css';import '/src/style.css';import ChannelSalesSummary from '/src/components/ChannelSalesSummary.vue';const channel=reactive({id:'11',site_id:'1',product_ids:null,product_pages:null,recommended_product_id:'2',paywall_title:'旧标题'});window.channel=channel;const products=[{id:'1',title:'金币包',kind:'coin',status:'active',price_fen:100},{id:'2',title:'月卡',kind:'member',status:'active',price_fen:200}];createApp({render:()=>h(ChannelSalesSummary,{channel,products})}).use(ElementPlus).mount('#app');</script></html>`);
browser=await chromium.launch({executablePath:chromePath(chromium),headless:true});const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route('**/admin/v1/sites/1/sales-options',route=>route.fulfill({json:{productIds:['1','2'],productPages:{all:{order:['1','2'],defaultProductId:'2'},member:{order:['2'],defaultProductId:'2'}},recommendedProductId:null}}));await page.goto((process.env.ADMIN_URL||'http://127.0.0.1:5174')+'/channel-sales-fixture.html');await expect(page.getByRole('tab',{name:'K币与会员 / 播放器弹窗（2）'})).toBeVisible();
await expect(page.locator('.el-tab-pane:visible .el-table__body tr').filter({hasText:'月卡'})).toContainText('默认选中');
await expect(page.locator('.channel-defaults')).toHaveCount(0);await expect(page.getByText(/沿用站点商品：|自定义商品：/)).toHaveCount(0);
await page.evaluate(()=>{window.channel.product_ids=['1','2'];window.channel.product_pages=null;});
await expect(page.locator('.el-tab-pane:visible .el-table__body tr').filter({hasText:'金币包'})).toContainText('默认选中');
await page.getByRole('tab',{name:'会员页面（1）'}).click();await expect(page.locator('.el-tab-pane:visible .el-table__body tr').filter({hasText:'月卡'})).toContainText('默认选中');
await expect(page.getByText('旧标题')).toHaveCount(0);expect(errors).toEqual([]);console.log('PASS channel product tabs and default selection retained; redundant summary removed');
}finally{await browser?.close();await unlink(fixture).catch(()=>{});}
