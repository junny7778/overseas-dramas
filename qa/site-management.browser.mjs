import {chromium,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {qaURL,chromePath} from './runtime.mjs';

const browser=await chromium.launch({executablePath:chromePath(chromium),headless:true});
const page=await browser.newPage({viewport:{width:1440,height:1000}});
const out='qa/evidence/site-management';
try{
 const login=await page.request.post(qaURL('http://127.0.0.1:3000/admin/v1/auth/login'),{data:{username:'admin',password:process.env.QA_ADMIN_PASSWORD||'ChangeMe-local-only-2026'}});
 expect(login.ok()).toBe(true);
 const {token}=await login.json();
 const headers={Authorization:'Bearer '+token};
 const options=await (await page.request.get(qaURL('http://127.0.0.1:3000/admin/v1/studio/options'),{headers})).json();
 expect(options.sites.length).toBeGreaterThanOrEqual(2);
 const list=await (await page.request.get(qaURL('http://127.0.0.1:3000/admin/v1/studio/dramas?page=1&pageSize=100'),{headers})).json();
 const drama=list.items.find(item=>item.status==='published');
 expect(drama).toBeTruthy();
 const detail=await (await page.request.get(qaURL(`http://127.0.0.1:3000/admin/v1/studio/dramas/${drama.id}`),{headers})).json();
 const [published,available]=options.sites;
 // Read-only UI fixtures cover mixed, fully published, and never published states.
 // Submission requests are intercepted and aborted before reaching the server.
 let state='mixed';
 const submissions=[];
 await page.route(`**/admin/v1/studio/dramas/${drama.id}`,route=>{
  const sites=state==='all'?options.sites:state==='none'?[]:[published];
  return route.fulfill({json:{...detail,distributions:sites.map(site=>({siteId:site.id,name:site.name,status:'active',siteVersion:site.version,publishedVersion:site.publishedVersion}))}});
 });
 await page.route(`**/admin/v1/studio/dramas/${drama.id}/distributions`,async route=>{submissions.push(route.request().postDataJSON());await route.abort('failed');});
 await page.addInitScript(token=>sessionStorage.setItem('drama-admin-token',token),token);
 const checkboxes=page.locator('.site-checkboxes');
 const publishedBox=()=>checkboxes.getByRole('checkbox',{name:new RegExp(published.name)});
 const availableBox=()=>checkboxes.getByRole('checkbox',{name:new RegExp(available.name)});
 const publishMode=()=>page.getByRole('radio',{name:'发布到站点',exact:true});
 const stopMode=()=>page.getByRole('radio',{name:'从站点停用',exact:true});
 const open=async()=>{await page.goto(qaURL(`http://127.0.0.1:5174/#/dramas/${drama.id}/distribute`));await expect(page.getByRole('heading',{name:'站点管理',exact:true})).toBeVisible();await expect(page.locator('.site-checkboxes .el-checkbox')).toHaveCount(options.sites.length);};
 await open();
 await expect(page.locator('.studio-heading-actions').getByRole('button',{name:'发布到站点',exact:true})).toHaveCount(0);
 await expect(page.locator('.studio-heading-actions').getByRole('button',{name:'站点分发',exact:true})).toBeVisible();
 await expect(publishedBox()).toBeChecked();await expect(publishedBox()).toBeDisabled();
 await expect(availableBox()).not.toBeChecked();await expect(availableBox()).toBeEnabled();
 await expect(page.getByRole('button',{name:'确认发布到所选站点'})).toBeDisabled();
 await availableBox().locator('xpath=ancestor::label[1]').click();
 await stopMode().locator('xpath=ancestor::label[1]').click();
 await expect(checkboxes.getByRole('checkbox')).toHaveCount(1);
 await expect(publishedBox()).toBeEnabled();await expect(publishedBox()).not.toBeChecked();
 await publishedBox().locator('xpath=ancestor::label[1]').click();
 await publishMode().locator('xpath=ancestor::label[1]').click();await expect(availableBox()).toBeChecked();await expect(publishedBox()).toBeDisabled();
 await stopMode().locator('xpath=ancestor::label[1]').click();await expect(publishedBox()).toBeChecked();
 await publishMode().locator('xpath=ancestor::label[1]').click();
 await mkdir(out,{recursive:true});await page.screenshot({path:out+'/mixed.png',fullPage:true});
 await page.getByRole('button',{name:'确认发布到所选站点'}).click();
 await expect.poll(()=>submissions.length).toBe(1);
 expect(submissions[0].targets.map(target=>({siteId:target.siteId,status:target.status}))).toEqual([{siteId:available.id,status:'active'}]);
 await expect(page.getByRole('button',{name:'确认发布到所选站点'})).toBeEnabled();
 await stopMode().locator('xpath=ancestor::label[1]').click();await page.getByRole('button',{name:'确认仅停用所选站点'}).click();
 await expect.poll(()=>submissions.length).toBe(2);
 expect(submissions[1].targets.map(target=>({siteId:target.siteId,status:target.status}))).toEqual([{siteId:published.id,status:'inactive'}]);
 await expect(page.getByRole('button',{name:'确认仅停用所选站点'})).toBeEnabled();
 state='all';await page.reload();await expect(publishedBox()).toBeDisabled();await expect(availableBox()).toBeDisabled();await expect(availableBox()).toBeChecked();await expect(page.getByRole('button',{name:'确认发布到所选站点'})).toBeDisabled();
 state='none';await page.reload();await expect(publishedBox()).toBeEnabled();await expect(publishedBox()).not.toBeChecked();await stopMode().locator('xpath=ancestor::label[1]').click();await expect(checkboxes.getByRole('checkbox')).toHaveCount(0);await expect(page.getByText('暂无已发布的站点',{exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'确认仅停用所选站点'})).toBeDisabled();
 await page.locator('.studio-heading-actions').getByRole('button',{name:'站点分发',exact:true}).click();await page.getByRole('button',{name:'站点管理',exact:true}).click();await expect(page.getByRole('heading',{name:'站点管理',exact:true})).toBeVisible();
 const report={result:'PASS',checks:['entry labels and removed duplicate button','published sites checked and disabled','publish selections exclude published sites','stop list contains only published sites','independent selections preserved across mode switches','correct publish and stop payloads','all-published submit disabled','no-published empty state','site management entry navigation'],scope:'Read-only UI fixtures based on actual local API responses. Both submissions intercepted and aborted; no distribution data changed.'};
 await writeFile(out+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}finally{await browser.close();}
