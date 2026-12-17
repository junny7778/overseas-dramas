import {chromium,expect} from '@playwright/test';
import {permissionCatalog} from '../packages/contracts/dist/index.js';
import {chromePath,qaURL} from './runtime.mjs';
const browser=await chromium.launch({executablePath:chromePath(chromium),headless:true});
try{
 const page=await browser.newPage(),errors=[],requests=[];
 let permissions=permissionCatalog.map(p=>p.key);
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>sessionStorage.setItem('drama-admin-token','finance-removal-fixture'));
 await page.route('**/admin/v1/**',async route=>{
  const path=new URL(route.request().url()).pathname;requests.push(path);
  const actor={id:'1',username:'测试',role:'admin',siteIds:['1'],permissions,authVersion:1,mustChangePassword:false,grants:[{bindingId:'1',roleId:'1',roleName:'测试',scope:'sites',siteIds:['1'],permissions}]};
  await route.fulfill({json:path.endsWith('/me')?actor:{items:[],nextCursor:null}});
 });
 await page.goto(qaURL('http://127.0.0.1:5174/#/finance-workbench?tab=bills'));
 await expect(page.locator('.finance')).toBeVisible();
 await expect(page.locator('.finance [role="tab"]')).toHaveText(['用户行为分析','渠道质量与留存','剧目漏斗','转化回传','投放消耗']);
 await expect(page.getByRole('tab',{name:'渠道质量与留存',exact:true})).toHaveAttribute('aria-selected','true');
 await expect(page.getByRole('button',{name:'对账异常',exact:true})).toHaveCount(0);
 for(const name of ['剧目漏斗','转化回传','投放消耗','渠道质量与留存']){
  await page.getByRole('tab',{name,exact:true}).click();await expect(page.getByRole('tab',{name,exact:true})).toHaveAttribute('aria-selected','true');
  await expect(page.locator('.finance .pager')).toContainText('条记录');
 }
 expect(requests.some(path=>/bills|reconcile-diffs/.test(path))).toBe(false);
 await expect(page.locator('.finance .el-alert--error')).toHaveCount(0);
 permissions=['finance.read'];await page.goto(qaURL('http://127.0.0.1:5174/#/finance-workbench?tab=bills'));await page.reload();
 await expect(page.locator('.finance [role="tab"]')).toHaveText(['投放消耗']);
 await expect(page.getByRole('tab',{name:'投放消耗',exact:true})).toHaveAttribute('aria-selected','true');
 await page.goto(qaURL('http://127.0.0.1:5174/#/reconcile-diffs'));
 await expect(page.locator('.finance')).toHaveCount(0);
 expect(requests.some(path=>/bills|reconcile-diffs/.test(path))).toBe(false);expect(errors).toEqual([]);
 console.log('PASS: five tabs, retired tab fallback, finance-only access, navigation removal, no retired API requests, no JS errors');
}finally{await browser.close();}
