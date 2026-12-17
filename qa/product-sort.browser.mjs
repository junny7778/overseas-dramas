import {chromium,expect} from '@playwright/test';
import {writeFile,unlink} from 'node:fs/promises';
import {chromePath} from './runtime.mjs';
const fixture=new URL('../apps/admin-web/product-sort-fixture.html',import.meta.url);
const html=`<html><head><meta charset="utf-8"></head><body style="padding:32px;max-width:1000px;margin:auto"><div id="app"></div><script type="module">
import {createApp,h,reactive} from 'vue';import ElementPlus from 'element-plus';import 'element-plus/dist/index.css';import ProductSelection from '/src/components/ProductSelection.vue';
const state=reactive({ids:['1','2','3'],recommended:null,pages:{all:{order:['1','2','3'],defaultProductId:'1'},member:{order:['2','3'],defaultProductId:'3'}}});window.sortState=state;
const options=[{value:'1',label:'K币套餐 · ¥9.90',kind:'coin'},{value:'2',label:'周卡会员 · ¥19.90',kind:'member'},{value:'3',label:'月卡会员 · ¥39.90',kind:'member'}];
createApp({render:()=>h(ProductSelection,{...state,options,onChange:value=>Object.assign(state,value)})}).use(ElementPlus).mount('#app');
</script></body></html>`;
let browser;const errors=[];
try{
 await writeFile(fixture,html);browser=await chromium.launch({executablePath:chromePath(chromium),headless:true});const page=await browser.newPage({viewport:{width:1280,height:1000}});page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:5174/product-sort-fixture.html');
 const all=page.getByLabel('K币与会员商品排序',{exact:true}),member=page.getByLabel('会员页面商品排序',{exact:true});
 const ids=group=>group.locator('[data-product-id]').evaluateAll(rows=>rows.map(row=>row.dataset.productId));
 await expect(all.locator('.drag-handle')).toHaveCount(3);
 await all.locator('[data-product-id="1"] .drag-handle').dragTo(all.locator('[data-product-id="3"]'),{targetPosition:{x:100,y:50}});
 expect(await ids(all)).toEqual(['2','3','1']);expect(await ids(member)).toEqual(['2','3']);
 let state=await page.evaluate(()=>JSON.parse(JSON.stringify(window.sortState)));expect(state.pages.all.defaultProductId).toBe('1');expect(state.pages.member.defaultProductId).toBe('3');expect(state.ids).toEqual(['1','2','3']);
 await member.locator('[data-product-id="3"] .drag-handle').dragTo(member.locator('[data-product-id="2"]'),{targetPosition:{x:100,y:5}});
 expect(await ids(member)).toEqual(['3','2']);expect(await ids(all)).toEqual(['2','3','1']);
 await all.locator('[data-product-id="1"] .drag-handle').dragTo(member.locator('[data-product-id="3"]'),{targetPosition:{x:100,y:5}});
 expect(await ids(all)).toEqual(['2','3','1']);expect(await ids(member)).toEqual(['3','2']);
 await all.locator('[data-product-id="1"] .drag-handle').focus();await page.keyboard.press('ArrowUp');expect(await ids(all)).toEqual(['2','1','3']);
 await page.evaluate(()=>window.sortState.ids=['1']);await expect(member).toHaveCount(0);await expect(all.locator('.drag-handle')).toBeDisabled();
 await page.evaluate(()=>window.sortState.ids=[]);await expect(all).toHaveCount(0);await expect(page.getByText('尚未选择销售商品',{exact:true})).toBeVisible();
 expect(errors).toEqual([]);console.log('PASS: 双向拖拽、两页排序独立、跨组拖拽阻止、默认商品及销售范围保留、键盘排序、单商品与空列表边界');
}finally{await browser?.close();await unlink(fixture).catch(()=>{});}
