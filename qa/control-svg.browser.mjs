import {chromium,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromePath} from './runtime.mjs';
const browser=await chromium.launch({executablePath:chromePath(chromium),headless:true}),page=await browser.newPage({viewport:{width:1852,height:1600}}),checks=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
try{
 const login=await page.request.post('http://127.0.0.1:3000/admin/v1/auth/login',{data:{username:'admin',password:process.env.QA_ADMIN_PASSWORD||'ChangeMe-local-only-2026'}});expect(login.ok()).toBe(true);const {token}=await login.json();await page.addInitScript(t=>{if(location.origin==='http://127.0.0.1:5174')sessionStorage.setItem('drama-admin-token',t)},token);
 await page.addInitScript(()=>window.addEventListener('message',event=>{if(event.data?.type==='site-preview-config')window.__previewConfig=event.data.config;}));
 await page.goto('http://127.0.0.1:5174/#/sites/2/edit?section=config');const frame=page.frameLocator('.appearance-preview iframe');await expect(frame.locator('.hero-title')).toBeVisible({timeout:20000});await page.getByRole('tab',{name:'主题颜色',exact:true}).click();
 async function color(label,value){await page.locator('.theme-grid .el-form-item').filter({has:page.getByText(label,{exact:true})}).locator('.el-color-picker__trigger').click();const panel=page.locator('.el-color-picker__panel:visible');await panel.locator('input').fill(value);await panel.getByRole('button',{name:/确定|OK/}).click();await expect(page.locator('.site-live-preview')).toHaveAttribute('aria-busy','false');}
 await color('品牌主色','#12ab34');
 for(const selector of ['.home-search .vector-search','.rank-tabs .vector-crown','[data-section="all"] .vector-flame','.tabs .tab-active']){await expect(frame.locator(selector).first()).toHaveCSS('background-color','rgb(18, 171, 52)');}
 checks.push('搜索、皇冠、火焰、选中导航实时跟随品牌主色');
 await color('未选中导航','#abcdef');await expect(frame.locator('.tabs .tab-icon:not(.tab-active)').first()).toHaveCSS('background-color','rgb(171, 205, 239)');checks.push('未选中导航独立换色');
 const icons=frame.locator('.vector-icon');await expect.poll(()=>icons.count()).toBeGreaterThan(5);
 for(const icon of await icons.all()){expect(await icon.evaluate(e=>getComputedStyle(e).maskImage)).toContain('data:image/svg+xml');}
 checks.push('当前页面所有控件使用真实 SVG 遮罩');
 await frame.getByText('完整榜单 ›',{exact:true}).first().click();await expect(frame.locator('.vector-back')).toBeVisible();await frame.locator('.back').click();
 await frame.locator('.tabs uni-button').filter({hasText:'我的'}).click();await expect(frame.locator('.vector-tab-my-active')).toBeVisible();await expect(frame.locator('.vector-tab-home-inactive')).toBeVisible();checks.push('返回按钮及导航选中轮廓切换正常');
 const current=await frame.locator('.app').first().evaluate(el=>el.ownerDocument.defaultView.__previewConfig);
 async function preview(config){await page.locator('.appearance-preview iframe').evaluate((el,config)=>el.contentWindow.postMessage({type:'site-preview-config',config,page:'home',revision:9001},'*'),config);}
 await preview({...current,tabIcons:{home:{active:'/static/photos/preview/hero.png',inactive:''}}});
 await expect(frame.locator('.tabs image,.tabs uni-image')).toHaveCount(1);
 await expect.poll(()=>frame.locator('.tabs img').evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true);checks.push('自定义导航图片保持显示');
 await page.route('**/missing-control-test.png',route=>route.fulfill({status:404,body:''}));
 await preview({...current,tabIcons:{home:{active:'/static/missing-control-test.png',inactive:''}}});
 await expect(frame.locator('.vector-tab-home-active')).toBeVisible();await expect(frame.locator('.vector-tab-home-active')).toHaveCSS('background-color','rgb(18, 171, 52)');checks.push('自定义图标加载失败回退到主题化 SVG');
 await preview(current);
 expect(errors).toEqual([]);await mkdir('qa/evidence/control-svg',{recursive:true});await page.screenshot({path:'qa/evidence/control-svg/preview.png',fullPage:true});await writeFile('qa/evidence/control-svg/browser.json',JSON.stringify({checks,errors},null,2));console.log(JSON.stringify({checks,errors},null,2));
}catch(e){await page.screenshot({path:'/tmp/control-svg-failure.png',fullPage:true});throw e;}finally{await browser.close()}
