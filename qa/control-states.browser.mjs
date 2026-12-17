import {chromium,expect} from '@playwright/test';
import {chromePath} from './runtime.mjs';
const browser=await chromium.launch({executablePath:chromePath(chromium),headless:true});
const page=await browser.newPage({viewport:{width:1920,height:900}}),errors=[];
page.on('pageerror',e=>errors.push(e.message));
try{
 const response=await page.request.post('http://127.0.0.1:3000/admin/v1/auth/login',{data:{username:'admin',password:process.env.QA_ADMIN_PASSWORD||'ChangeMe-local-only-2026'}});
 expect(response.ok()).toBe(true);const {token}=await response.json();
 await page.addInitScript(value=>sessionStorage.setItem('drama-admin-token',value),token);
 await page.goto('http://127.0.0.1:5174/#/sites');
 const navigation=page.locator('.sidebar nav button').filter({hasText:'代理商'});
 await expect(navigation).toBeVisible();await navigation.hover();
 const hover=await navigation.evaluate(e=>getComputedStyle(e).backgroundColor);
 await page.waitForTimeout(250);expect(await navigation.evaluate(e=>getComputedStyle(e).backgroundColor)).toBe(hover);
 await navigation.click();await expect(page).toHaveURL(/#\/agents$/);await expect(navigation).toHaveClass('active');
 const selected=await navigation.evaluate(e=>getComputedStyle(e).backgroundColor);
 await page.waitForTimeout(250);expect(await navigation.evaluate(e=>getComputedStyle(e).backgroundColor)).toBe(selected);expect(selected).not.toBe(hover);
 await page.locator('.sidebar nav button').filter({hasText:'站点管理'}).click();await expect(page).toHaveURL(/#\/sites$/);
 const input=page.getByPlaceholder('站点名称、域名、AppID或编号');await input.click();
 const focused=await input.locator('..').evaluate(e=>getComputedStyle(e).boxShadow);
 await page.waitForTimeout(250);expect(await input.locator('..').evaluate(e=>getComputedStyle(e).boxShadow)).toBe(focused);expect(focused).not.toBe('none');
 await page.keyboard.press('Tab');
 const keyboardFocus=await page.evaluate(()=>({visible:document.activeElement.matches(':focus-visible'),outline:getComputedStyle(document.activeElement).outlineWidth}));
 expect(keyboardFocus.visible).toBe(true);expect(keyboardFocus.outline).not.toBe('0px');
 for(const name of ['支付商户','渠道管理','站点管理']){await page.locator('.sidebar nav button').filter({hasText:name}).click();await expect(page.locator('.sidebar nav button.active')).toHaveCount(1);}
 expect(errors).toEqual([]);console.log('通过：导航悬停与选中即时稳定、输入焦点即时稳定、键盘焦点可见、跨模块切换无脚本错误。');
}finally{await browser.close();}
