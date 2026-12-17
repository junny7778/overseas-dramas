import {chromium,expect} from '@playwright/test';
import {writeFile,unlink,mkdir} from 'node:fs/promises';
import {chromePath} from './runtime.mjs';
const fixture=new URL('../apps/admin-web/promotion-stats-fixture.html',import.meta.url);let browser;
try{
await writeFile(fixture,`<html><meta charset="utf-8"><div id="app" class="page-body"></div><script type="module">import {createApp,h,ref} from 'vue';import ElementPlus from 'element-plus';import 'element-plus/dist/index.css';import '/src/style.css';import Stats from '/src/components/PromotionStats.vue';const id=ref('1');window.switchStats=value=>id.value=value;createApp({render:()=>h(Stats,{id:id.value,type:id.value==='1'?'miniapp':'h5',currentFace:'B'})}).use(ElementPlus).mount('#app');</script></html>`);
browser=await chromium.launch({headless:true,executablePath:chromePath(chromium)});const p=await browser.newPage({viewport:{width:1280,height:800}});let fail=false,trackingSince='2026-10-24T00:00:00Z';const requests=[];
await p.route('**/admin/v1/promo-links/*/stats*',async r=>{const url=new URL(r.request().url());requests.push(url);if(fail){await r.fulfill({status:503,json:{code:'UNAVAILABLE',message:'服务暂不可用'}});return;}const id=url.pathname.split('/').at(-2);await r.fulfill({json:{items:id==='1'?[{face:'B',views:0,clicks:0,arrivals:17}]:[{face:'A',views:0,clicks:0,arrivals:0},{face:'B',views:12,clicks:3,arrivals:2}],showArrivals:id!=='3',trackingSince}});});
await p.goto((process.env.ADMIN_URL||'http://127.0.0.1:5174')+'/promotion-stats-fixture.html');await expect(p.locator('.arrival-card strong')).toHaveText('17');await expect(p.locator('.el-table')).toHaveCount(0);await expect(p.getByText('不适用',{exact:true})).toHaveCount(0);await expect(p.getByPlaceholder('开始时间')).toHaveValue('');await expect(p.locator('.el-radio-group')).toHaveCount(0);expect(requests[0].searchParams.has('from')).toBe(false);expect(requests[0].searchParams.has('to')).toBe(false);
await expect(p.getByText('统计说明',{exact:true})).toHaveCount(0);await expect(p.locator('.history-notice')).toBeVisible();
for(const days of [7,30]){await p.getByPlaceholder('开始时间').click();await p.getByRole('button',{name:'最近'+days+'天',exact:true}).click();await p.getByRole('button',{name:'查询',exact:true}).click();await expect.poll(()=>requests.at(-1).searchParams.get('from')).toBe(new Date(Date.now()-(days-1)*86400000+8*3600000).toISOString().slice(0,10));expect(requests.at(-1).searchParams.get('to')).toBe(new Date(Date.now()+8*3600000).toISOString().slice(0,10));}
trackingSince='2000-01-01T00:00:00Z';await p.getByRole('button',{name:'查询',exact:true}).click();await expect(p.locator('.history-notice')).toHaveCount(0);
await p.getByPlaceholder('开始时间').click();await p.getByRole('button',{name:'清空',exact:true}).click();await expect(p.getByPlaceholder('开始时间')).toHaveValue('');await p.getByRole('button',{name:'查询',exact:true}).click();await expect.poll(()=>requests.at(-1).searchParams.has('from')).toBe(false);

await p.evaluate(()=>window.switchStats('2'));await expect(p.locator('.el-table__body tbody tr')).toHaveCount(2);await expect(p.getByText('当前投放',{exact:true})).toBeVisible();await expect(p.locator('.el-table__header')).toContainText('到达小程序人数');
await mkdir('/tmp/drama-promotion-stats',{recursive:true});await p.screenshot({path:'/tmp/drama-promotion-stats/h5.png'});
await p.evaluate(()=>window.switchStats('3'));await expect(p.locator('.el-table__header')).not.toContainText('到达小程序人数');
fail=true;await p.getByRole('button',{name:'查询',exact:true}).click();await expect(p.getByText('数据加载失败',{exact:true})).toBeVisible();await expect(p.locator('.el-table')).toHaveCount(0);fail=false;await p.getByRole('button',{name:'重试',exact:true}).click();await expect(p.locator('.el-table')).toBeVisible();
await p.setViewportSize({width:390,height:844});expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
console.log('PASS stats UI: direct metric, dated range, A/B rows, live face, conditional arrivals, failure clears stale values, retry and narrow viewport');
}finally{await browser?.close();await unlink(fixture).catch(()=>{});}
