import {chromium,expect} from '@playwright/test';
import {writeFile,unlink} from 'node:fs/promises';
import {chromePath} from './runtime.mjs';
const file=new URL('../apps/admin-web/detail-separators-fixture.html',import.meta.url);let browser;
try{
await writeFile(file,`<html><div id="app" class="page-body"></div><script type="module">import{createApp,h}from'vue';import EP from'element-plus';import'element-plus/dist/index.css';import'/src/style.css';import P from'/src/components/PersonDetail.vue';import O from'/src/components/OrderDetail.vue';import L from'/src/components/LedgerDetail.vue';import S from'/src/components/SiteConfigSummary.vue';const row={id:'1',status:'CREDITED',details:{},product_snapshot:{},history:[],delta:10,balance_after:20};createApp({render:()=>h('div',{class:'data-card'},[h(P,{row,sites:[],agents:[]}),h(O,{row}),h(L,{row}),h(S,{config:{},products:[]}),h('section',{class:'promotion-detail-section'},'推广模块')])}).use(EP).mount('#app');</script></html>`);
browser=await chromium.launch({headless:true,executablePath:chromePath(chromium)});const p=await browser.newPage({viewport:{width:1440,height:1000}});const errors=[];p.on('pageerror',e=>errors.push(e.message));await p.route('**/admin/v1/**',r=>r.fulfill({json:{items:[]}}));await p.goto('http://127.0.0.1:5174/detail-separators-fixture.html');await expect(p.locator('.person-detail')).toBeVisible();
for(const width of [1440,390]){
 await p.setViewportSize({width,height:1000});
 const grids=await p.locator('.overview,.person-grid,.order-grid,.ledger-grid').evaluateAll(grids=>grids.map(grid=>[...grid.children].map(el=>({bottom:getComputedStyle(el).borderBottomWidth,top:getComputedStyle(el).borderTopWidth,y:el.getBoundingClientRect().top}))));
 for(const rows of grids){expect(rows.every(r=>r.bottom==='0px')).toBe(true);if(rows.length){const firstY=rows[0].y;for(const r of rows)expect(r.top).toBe(r.y===firstY?'0px':'1px');}}
 const borders=await p.locator('.person-detail>section+section,.config-summary>section+section,.promotion-detail-section').evaluateAll(nodes=>nodes.map(n=>getComputedStyle(n).borderTopWidth));expect(borders.every(x=>x==='0px')).toBe(true);
}
expect(errors).toEqual([]);console.log('PASS detail separators: actual detail components, desktop/mobile, full-width fields, module whitespace and preserved table lines');
}finally{await browser?.close();await unlink(file).catch(()=>{});}
