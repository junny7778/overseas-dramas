import {chromium,expect} from '@playwright/test';
import {readFile,writeFile,unlink} from 'node:fs/promises';
import {chromePath} from './runtime.mjs';
const source=await readFile(new URL('../apps/admin-web/src/App.vue',import.meta.url),'utf8');
const definition=source.slice(source.indexOf('const navigationSections='),source.indexOf('const sections='));
const items=[...definition.matchAll(/\['([^']+)','([^']+)',(?:true|false)\]/g)].map(match=>[match[1],match[2]]);
const fixture=new URL('../apps/admin-web/navigation-icons-fixture.html',import.meta.url);let browser;
try{
await writeFile(fixture,`<html><meta charset="utf-8"><div id="app"></div><script type="module">import {createApp,h,reactive} from 'vue';import '/src/style.css';import AdminNavigation from '/src/components/AdminNavigation.vue';const state=reactive({sections:[{group:'功能图标',items:${JSON.stringify(items)}}],current:'ledger',siteContext:''});window.state=state;createApp({render:()=>h('aside',{class:'sidebar'},h(AdminNavigation,{...state,username:'图标验证',onNavigate:id=>state.current=id}))}).mount('#app');</script></html>`);
browser=await chromium.launch({executablePath:chromePath(chromium),headless:true});const page=await browser.newPage({viewport:{width:1440,height:1600}});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:5174/navigation-icons-fixture.html');const buttons=page.locator('nav button');await expect(buttons).toHaveCount(items.length);
const paths=await buttons.locator('svg path').evaluateAll(elements=>elements.map(el=>el.getAttribute('d')));expect(paths.every(Boolean)).toBe(true);expect(new Set(paths).size).toBe(items.length);for(const path of await buttons.locator('svg path').all())expect(await path.evaluate(el=>el.getTotalLength())).toBeGreaterThan(0);
await expect(page.getByRole('button',{name:'钱包流水',exact:true})).toHaveAttribute('aria-current','page');await page.getByRole('button',{name:'客服工单',exact:true}).click();await expect(page.getByRole('button',{name:'客服工单',exact:true})).toHaveAttribute('aria-current','page');
const original=await page.getByRole('button',{name:'客服工单',exact:true}).locator('path').getAttribute('d');await page.evaluate(()=>{window.state.sections=[{group:'筛选后的服务',items:[['tickets','客服工单'],['sites','站点管理']]}];window.state.siteContext='1';});await expect(buttons).toHaveCount(2);expect(await buttons.first().locator('path').getAttribute('d')).toBe(original);await expect(page.getByRole('button',{name:'站点管理',exact:true})).toHaveAttribute('aria-current','page');
await page.evaluate(items=>{window.state.sections=[{group:'功能图标',items}];window.state.siteContext='';},items);await page.screenshot({path:'/tmp/navigation-icons.png',fullPage:true});expect(errors).toEqual([]);console.log(`PASS: ${items.length} distinct rendered SVGs, navigation, selected state, site context and permission-filtered grouping`);
}finally{await browser?.close();await unlink(fixture).catch(()=>{});}
