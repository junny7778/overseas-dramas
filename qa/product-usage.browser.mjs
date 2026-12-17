import {chromium,expect} from '@playwright/test';
import {chromePath} from './runtime.mjs';
const browser=await chromium.launch({executablePath:chromePath(chromium),headless:true});const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];
page.on('pageerror',e=>errors.push(e.message));
try{
 const login=await page.request.post('http://127.0.0.1:3000/admin/v1/auth/login',{data:{username:'admin',password:process.env.QA_ADMIN_PASSWORD||'ChangeMe-local-only-2026'}});expect(login.ok()).toBe(true);const {token}=await login.json();
 const headers={authorization:'Bearer '+token};const list=await page.request.get('http://127.0.0.1:3000/admin/v1/resources/products',{headers});expect(list.ok()).toBe(true);const product=(await list.json()).items[0];expect(product).toBeTruthy();
 const usageResponse=await page.request.get(`http://127.0.0.1:3000/admin/v1/products/${product.id}/usage`,{headers});expect(usageResponse.ok()).toBe(true);const usage=await usageResponse.json();
 await page.addInitScript(t=>sessionStorage.setItem('drama-admin-token',t),token);await page.goto(`http://127.0.0.1:5174/#/products/${product.id}/detail`);
 const card=page.getByRole('region',{name:'关联站点与渠道'});await expect(card).toBeVisible();await expect(card).toContainText(`${usage.sites.length} 个站点`);expect(await card.evaluate(e=>e.parentElement.classList.contains('page-body'))).toBe(true);await expect(page.getByText('商品修改影响范围',{exact:true})).toHaveCount(0);
 if(usage.sites.length){for(const site of usage.sites){await expect(card).toContainText(site.name);for(const channel of site.channels)await expect(card).toContainText(channel.name);}}
 let fail=true;await page.route(`**/products/${product.id}/usage`,async route=>{if(fail){fail=false;await route.fulfill({status:503,json:{message:'测试加载失败'}});}else await route.fulfill({json:usage});});
 await page.reload();await expect(card.getByRole('button',{name:'重新加载'})).toBeVisible();await card.getByRole('button',{name:'重新加载'}).click();await expect(card).toContainText(`${usage.sites.length} 个站点`);await page.unroute(`**/products/${product.id}/usage`);
 await page.route(`**/products/${product.id}/usage`,route=>route.fulfill({json:{sites:[{id:'1',name:'关联展示测试站',channels:[{id:'11',name:'沿用渠道',configuration:'inherited'},{id:'12',name:'独立渠道',configuration:'custom'}]},{id:'2',name:'无渠道测试站',channels:[]}]}}));
 await page.reload();await expect(card).toContainText('2 个站点 · 2 个渠道');await expect(card).toContainText('沿用站点');await expect(card).toContainText('单独配置');await expect(card).toContainText('暂无已启用的关联渠道');
 await expect(card.getByRole('columnheader',{name:'站点',exact:true})).toBeVisible();const siteSearch=card.getByRole('textbox',{name:'搜索站点',exact:true}),channelSearch=card.getByRole('textbox',{name:'搜索渠道',exact:true});const associationRows=card.locator('.el-table__body tr');await expect(associationRows).toHaveCount(3);
 await expect(card).not.toContainText('仅展示已上架的关联站点及其已启用渠道。');const queryButton=card.getByRole('button',{name:'查询',exact:true});
 await siteSearch.fill('  展示  ');await expect(associationRows).toHaveCount(3);await queryButton.click();await expect(associationRows).toHaveCount(2);
 await channelSearch.fill('独立');await expect(associationRows).toHaveCount(2);await channelSearch.press('Enter');await expect(associationRows).toHaveCount(1);await expect(associationRows).toContainText('独立渠道');await expect(associationRows).toContainText('关联展示测试站');
 await siteSearch.fill('无渠道');await queryButton.click();await expect(card).toContainText('未找到匹配的站点或渠道');await card.getByRole('button',{name:'重置筛选',exact:true}).click();await expect(siteSearch).toHaveValue('');await expect(channelSearch).toHaveValue('');await expect(associationRows).toHaveCount(3);
 await channelSearch.fill('沿用');await queryButton.click();await expect(associationRows).toHaveCount(1);await expect(associationRows).toContainText('沿用渠道');await channelSearch.fill('');await siteSearch.fill('无渠道');await queryButton.click();await expect(associationRows).toHaveCount(1);await expect(associationRows).toContainText('暂无已启用的关联渠道');await card.getByRole('button',{name:'重置筛选',exact:true}).click();await expect(associationRows).toHaveCount(3);

 await page.unroute(`**/products/${product.id}/usage`);await page.route(`**/products/${product.id}/usage`,route=>route.fulfill({json:{sites:[]}}));await page.reload();await expect(card).toContainText('暂无已上架的关联站点');await page.unroute(`**/products/${product.id}/usage`);

 await page.goto(`http://127.0.0.1:5174/#/products/${product.id}/edit`);await expect(page.locator('.product-preview-hint')).toBeVisible();await expect(card).toHaveCount(0);await expect(page.locator('.product-edit-impact')).toBeVisible();const bar=page.locator('.admin-bottom-actions');await expect(bar.getByRole('button',{name:'保存',exact:true})).toBeVisible();
 const positions=await bar.evaluate(e=>{let hint=e.querySelector('.product-edit-impact').getBoundingClientRect(),footer=e.querySelector('footer').getBoundingClientRect();return {left:hint.x+hint.width<=footer.x,inline:hint.y<footer.y+footer.height&&footer.y<hint.y+hint.height}});expect(positions).toEqual({left:true,inline:true});
 await page.setViewportSize({width:390,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await expect(bar.getByRole('button',{name:'保存',exact:true})).toBeVisible();
 await page.goto('http://127.0.0.1:5174/#/products/new');await expect(page.locator('.product-preview-hint')).toBeVisible();await expect(page.locator('.product-edit-impact')).toHaveCount(0);await expect(card).toHaveCount(0);
 expect(errors).toEqual([]);console.log('通过：站点列、站点与渠道独立及组合搜索、空格处理、无结果与重置、无渠道站点保留、真实接口数据、失败重试、编辑页摘要与底栏并排提示、新增页无修改提示、窄屏无横向溢出。');
}finally{await browser.close();}
