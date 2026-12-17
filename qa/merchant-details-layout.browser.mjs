import {chromium,expect} from '@playwright/test';import {writeFile,unlink} from 'node:fs/promises';import {chromePath} from './runtime.mjs';
const fixture=new URL('../apps/admin-web/merchant-details-layout-fixture.html',import.meta.url);let browser;
try{
 await writeFile(fixture,`<html><meta charset="utf-8"><div class="main-panel"><div id="app" class="page-body"></div></div><script type="module">import {createApp} from 'vue';import ElementPlus from 'element-plus';import 'element-plus/dist/index.css';import '/src/style.css';import MerchantPanel from '/src/MerchantPanel.vue';import {identity} from '/src/services/authorization';identity.grants=[{permissions:['merchant.read','merchant.write'],scope:'platform',siteIds:[]}];createApp(MerchantPanel).use(ElementPlus).mount('#app');</script></html>`);
 browser=await chromium.launch({executablePath:chromePath(chromium),headless:true});const page=await browser.newPage({viewport:{width:1440,height:1000}});const errors=[];let writes=0;page.on('pageerror',e=>errors.push(e.message));
 const merchant={id:'101',name:'测试收款商户',provider:'development',status:'active',daily_limit_fen:100000,merchant_no:'M101',remark:'原备注',version:1};
 await page.route('**/admin/v1/**',async route=>{if(route.request().method()!=='GET')writes++;await route.fulfill({json:route.request().url().includes('/summary')?{paidFen:0,reservedFen:0,remainingFen:100000,refundedFen:0,issue:null}:{items:[merchant],nextCursor:null}});});
 await page.goto('http://127.0.0.1:5174/merchant-details-layout-fixture.html#/merchants?q=test');
 await page.getByRole('button',{name:'查看',exact:true}).click();await expect(page.locator('.merchant-info')).toBeVisible();
 const labels=await page.locator('.merchant-info .el-descriptions__label').evaluateAll(cells=>cells.map(cell=>({width:cell.getBoundingClientRect().width,overflow:cell.scrollWidth>cell.clientWidth,text:cell.textContent})));
 expect(labels).toHaveLength(6);for(const label of labels){expect(label.width).toBeGreaterThanOrEqual(139);expect(label.width).toBeLessThanOrEqual(141);expect(label.overflow).toBe(false);}
 const contentWidths=await page.locator('.merchant-info .el-descriptions__content').evaluateAll(cells=>cells.map(cell=>cell.getBoundingClientRect().width));expect(contentWidths.every(width=>width>200)).toBe(true);
 const typography=heading=>heading.evaluate(el=>{const style=getComputedStyle(el);return {fontSize:style.fontSize,fontWeight:style.fontWeight};});
 const activityTitle=page.getByRole('heading',{name:'操作记录',exact:true});expect(await typography(activityTitle)).toEqual(await typography(page.getByRole('heading',{name:'今日收款与额度',exact:true})));
 await expect(page.getByText('操作人',{exact:true})).toBeVisible();await expect(page.locator('.merchant-activity .el-collapse')).toHaveCount(0);
 expect(writes).toBe(0);expect(errors).toEqual([]);console.log('PASS: 商户资料六个字段名列固定140px、字段名完整显示、内容列获得剩余宽度；操作记录标题字号字重一致、记录直接展示');
}finally{await browser?.close();await unlink(fixture).catch(()=>{});}
