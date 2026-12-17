import {chromium,expect} from '@playwright/test';import {permissionCatalog} from '../packages/contracts/dist/index.js';import {chromePath} from './runtime.mjs';
const browser=await chromium.launch({executablePath:chromePath(chromium),headless:true});
try{
 const page=await browser.newPage({viewport:{width:1440,height:1100}}),errors=[],writes=[];page.on('pageerror',e=>errors.push(e.message));await page.addInitScript(()=>sessionStorage.setItem('drama-admin-token','actions-fixture'));
 const permissions=permissionCatalog.map(p=>p.key);let readOnly=false;
 const actor=()=>({id:'1',username:'测试运营',role:'admin',permissions:readOnly?permissions.filter(p=>p.endsWith('.read')):permissions,siteIds:['1'],authVersion:1,mustChangePassword:false,grants:['platform','sites'].map((scope,i)=>({bindingId:String(i+1),roleId:'1',roleName:'Test',scope,siteIds:scope==='sites'?['1']:[],permissions:readOnly?permissions.filter(p=>p.endsWith('.read')):permissions}))});
 const common={id:'101',site_id:'1',version:7,status:'active',created_at:'2026-10-24T00:00:00.000Z'};
 const records={'promo-links':{...common,type:'miniapp',name:'测试推广',channel_id:'101',drama_id:null,current_face:'A'}};
 await page.route('**/admin/v1/**',async route=>{const request=route.request(),url=new URL(request.url()),path=url.pathname.replace('/admin/v1','');let result={items:[],nextCursor:null};
  if(path.includes('/studio/')){await route.fulfill({status:403,json:{code:'FORBIDDEN',message:'无权限'}});return;}
  if(path==='/me')result=actor();
  else if(path.endsWith('/schema'))result={fields:[{key:'title',label:'名称',type:'string'}],permissions:{create:!readOnly,update:!readOnly,delete:!readOnly}};
  else if(path.endsWith('/assignees'))result={items:[{id:'1',name:'测试运营'}]};
  else if(path.endsWith('/sales-options'))result={productIds:[],channels:[]};
  else if(path.endsWith('/usage'))result={sites:[]};
  else if(path.includes('/material'))result={siteId:'1',siteName:'站点',appId:'wx-test',pagePath:'pages/index/index',query:'',publicCode:'x',materialStatus:'missing',urlLink:null,urlLinkExpiresAt:null,error:null,type:'miniapp'};
  else if(path.startsWith('/resources/')){const resource=path.split('/')[2];result={items:records[resource]?[records[resource]]:[],nextCursor:null};}
  else {const resource=path.split('/')[1];if(path.split('/').length===3&&records[resource])result=records[resource];else if(records[resource])result={items:[records[resource]],nextCursor:null};}
  if(request.method()!=='GET'){writes.push({path,body:request.postDataJSON()});result=path.endsWith('/check')?records.orders:{ok:true,status:'pending'};}
  await route.fulfill({json:result});
 });
 const header=page.locator('#detail-page-actions');
 const listUrl='http://127.0.0.1:5174/#/promo-links?status=active';
 await page.goto(listUrl);
 await page.getByRole('button',{name:'详情',exact:true}).click();
 await header.getByRole('button',{name:'编辑推广',exact:true}).click();
 await expect(page.getByRole('button',{name:'取消',exact:true})).toBeVisible();
 await page.reload();
 await page.getByRole('button',{name:'取消',exact:true}).click();
 await expect(page.getByRole('button',{name:'放弃修改并离开',exact:true})).toHaveCount(0);
 await expect(page).toHaveURL('http://127.0.0.1:5174/#/promo-links/101/detail?status=active');
 await expect(header.getByRole('button',{name:'编辑推广',exact:true})).toBeVisible();
 await header.getByRole('button',{name:'编辑推广',exact:true}).click();
 await page.getByRole('button',{name:'取消',exact:true}).waitFor();
 await page.getByRole('button',{name:'返回',exact:true}).click();
 await expect(page.getByRole('button',{name:'放弃修改并离开',exact:true})).toHaveCount(0);
 await expect(page).toHaveURL('http://127.0.0.1:5174/#/promo-links/101/detail?status=active');
 await page.getByRole('button',{name:'返回',exact:true}).click();
 await expect(page).toHaveURL(listUrl);
 await expect(page.getByRole('button',{name:'编辑',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'编辑',exact:true}).click();
 await page.getByRole('button',{name:'取消',exact:true}).click();
 await expect(page.getByRole('button',{name:'放弃修改并离开',exact:true})).toHaveCount(0);
 await expect(page).toHaveURL(listUrl);
 await expect(page.getByRole('button',{name:'编辑',exact:true})).toBeVisible();
 await page.goto('http://127.0.0.1:5174/#/promo-links/101/edit?status=active');
 await page.getByRole('button',{name:'取消',exact:true}).click();
 await expect(page.getByRole('button',{name:'放弃修改并离开',exact:true})).toHaveCount(0);
 await expect(page).toHaveURL(listUrl);
 await expect(page.getByRole('button',{name:'编辑',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'编辑',exact:true}).click();await page.getByPlaceholder('例如：红果－短剧A－素材01').fill('真实修改');await page.getByRole('button',{name:'取消',exact:true}).click();await expect(page.getByRole('button',{name:'放弃修改并离开',exact:true})).toBeVisible();await page.getByRole('button',{name:'继续编辑',exact:true}).click();await expect(page.getByPlaceholder('例如：红果－短剧A－素材01')).toHaveValue('真实修改');await page.getByRole('button',{name:'取消',exact:true}).click();await page.getByRole('button',{name:'放弃修改并离开',exact:true}).click();await expect(page).toHaveURL(listUrl);
 expect(writes).toEqual([]);expect(errors).toEqual([]);
 console.log('PASS: detail → edit → cancel (including reload), top back, list → edit → cancel, direct edit fallback, filters preserved, no writes');
}finally{await browser.close();}
