import {chromium,expect} from '@playwright/test';
import {writeFile,unlink} from 'node:fs/promises';
import {chromePath} from './runtime.mjs';
const fixture=new URL('../apps/admin-web/channel-inherited-fixture.html',import.meta.url);let browser;
try{
 await writeFile(fixture,`<html><meta charset="utf-8"><div id="app"></div><script type="module">
 import {createApp,h,reactive} from 'vue';import ElementPlus from 'element-plus';import 'element-plus/dist/index.css';import ChannelProducts from '/src/components/ChannelProducts.vue';
 const state=reactive({siteId:'1',ids:null,recommended:null,pages:null});window.channelState=state;
 createApp({render:()=>h(ChannelProducts,{...state,options:[{value:'1',label:'K币套餐',kind:'coin'},{value:'2',label:'会员套餐',kind:'member'}],onChange:value=>Object.assign(state,value)})}).use(ElementPlus).mount('#app');</script></html>`);
 browser=await chromium.launch({executablePath:chromePath(chromium),headless:true});const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 let empty=false,fail=false;
 await page.route('**/sales-options',route=>route.fulfill(fail?{status:500,json:{message:'failed'}}:{json:{productIds:empty?[]:['1','2'],recommendedProductId:null,productPages:empty?null:{all:{order:['2','1'],defaultProductId:'1'},member:{order:['2'],defaultProductId:'2'}}}}));
 await page.goto('http://127.0.0.1:5174/channel-inherited-fixture.html');
 const selection=page.locator('.product-selection'),inherited=page.locator('.inherited-products');
 const all=inherited.locator('.inherited-product-page').first();
 await expect(all.locator('.el-table__body tr')).toHaveText(['会员套餐—','K币套餐默认选中']);
 await expect(inherited.locator('input, .el-select, [draggable=true]')).toHaveCount(0);
 await expect(inherited.getByRole('tab')).toHaveCount(0);await expect(inherited.locator('.inherited-product-page').first()).toBeVisible();await expect(inherited.locator('.inherited-product-page').last()).toBeVisible();const firstBounds=await inherited.locator('.inherited-product-page').first().boundingBox(),lastBounds=await inherited.locator('.inherited-product-page').last().boundingBox();expect(lastBounds.y).toBeGreaterThanOrEqual(firstBounds.y+firstBounds.height);await expect(inherited.locator('.inherited-product-page').last().locator('.el-table__body tr')).toHaveText(['会员套餐默认选中']);
 expect(await page.evaluate(()=>window.channelState.ids)).toBeNull();
 await page.locator('.el-radio').filter({hasText:'自定义商品'}).click();await expect(selection.locator('.drag-handle').first()).toBeVisible();await expect(selection.locator('.el-select').first()).toBeVisible();
 await page.locator('.el-radio').filter({hasText:'沿用站点商品'}).click();await expect(selection).toHaveCount(0);await expect(inherited).toBeVisible();expect(await page.evaluate(()=>window.channelState.ids)).toBeNull();
 empty=true;await page.evaluate(()=>window.channelState.siteId='2');await expect(inherited.locator('.inherited-product-page').first()).toContainText('暂无可售商品');
 fail=true;await page.evaluate(()=>window.channelState.siteId='3');await expect(page.getByText('本站商品加载失败，请重新选择站点后重试')).toBeVisible();await expect(inherited).toHaveCount(0);
 await page.evaluate(()=>window.channelState.siteId='');await expect(inherited).toHaveCount(0);await expect(page.getByText('请先选择所属站点以查看商品。')).toHaveCount(0);await expect(page.getByText('商品及两个页面的排序、默认选中均沿用站点设置，随站点调整同步生效。')).toHaveCount(0);expect(errors).toEqual([]);
 console.log('PASS: inherited products/order/defaults visible and read-only; custom mode editable; inheritance unchanged; empty, error and no-site states');
}finally{await browser?.close();await unlink(fixture).catch(()=>{});}
