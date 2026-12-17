import {chromium,expect} from '@playwright/test';
import {mkdir} from 'node:fs/promises';
import {permissionCatalog} from '../packages/contracts/dist/index.js';
import {chromePath} from './runtime.mjs';
const permissions=permissionCatalog.map(p=>p.key),browser=await chromium.launch({headless:true,executablePath:chromePath(chromium)});
try{
const p=await browser.newPage({viewport:{width:1440,height:1100}}),errors=[];p.on('pageerror',e=>errors.push(e.stack||e.message));
const face={title:'页面 A',backgroundType:'image',backgroundUrl:'https://example.com/image.png',posterUrl:'',buttonText:'继续观看',targetType:'miniapp',targetUrl:null,dramaId:null};
const promotions=[{id:'101',name:'直达投放',site_id:'1',channel_id:'2',type:'miniapp',status:'active',expires_at:null,drama_id:'3',version:1},{id:'102',name:'落地页投放',site_id:'1',channel_id:'2',type:'h5',status:'active',expires_at:null,current_face:'B',h5_config:{A:face,B:{...face,title:'页面 B',dramaId:'3'}},version:1}];
await p.addInitScript(()=>{if(window===window.top)sessionStorage.setItem('drama-admin-token','fixture');});
await p.route('**/admin/v1/**',async route=>{const path=new URL(route.request().url()).pathname;if(path.includes('/studio/')){await route.fulfill({status:403,json:{code:'FORBIDDEN',message:'无权访问短剧'}});return;}let value={items:[],nextCursor:null};
if(path.endsWith('/me'))value={id:'1',username:'验收',role:'admin',permissions,siteIds:['1'],grants:[{bindingId:'1',roleId:'1',roleName:'admin',scope:'platform',siteIds:[],permissions},{bindingId:'2',roleId:'1',roleName:'admin',scope:'sites',siteIds:['1'],permissions}],authVersion:1,mustChangePassword:false};
else if(path.endsWith('/schema'))value={fields:[],permissions:{create:true,update:true,delete:true}};
else if(path.endsWith('/resources/sites'))value={items:[{id:'1',brand_name:'墨柒短剧',appid:'wx-test'}]};
else if(path.endsWith('/resources/channels'))value={items:[{id:'2',site_id:'1',name:'测试渠道'}]};
else if(path.endsWith('/resources/dramas'))value={items:[{id:'3',title:'引朱砂'}]};
else if(path.endsWith('/resources/promo-links'))value={items:promotions};
else if(path.endsWith('/material')){const h5=path.includes('/102/');value={path:'pages/index/index?promoLinkId=101',appId:'wx-test',ready:true,issues:[],type:h5?'h5':'miniapp',landingUrl:h5?'https://example.com/landing':null,urlLink:null,urlLinkExpiresAt:null,materialStatus:'missing',currentFace:'B',targetSummary:'引朱砂 · 第一集',opensMiniapp:true,error:null};}
await route.fulfill({json:value});});
await p.route('https://example.com/image.png',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="100" height="150"><rect width="100" height="150" fill="#ffe2d8"/></svg>'}));
const base=process.env.ADMIN_URL||'http://127.0.0.1:5174';await mkdir('/tmp/drama-promotion-detail',{recursive:true});
await p.goto(base+'/#/promo-links/101/detail');
await expect(p.getByRole('heading',{name:'基础信息',exact:true})).toBeVisible().catch(async e=>{console.log(await p.locator('body').innerText());console.log(errors);throw e});await expect(p.getByText('长期有效',{exact:true})).toBeVisible();await expect(p.getByText('引朱砂',{exact:true})).toHaveCount(1);
await expect(p.getByText('完整配置信息',{exact:true})).toHaveCount(0);await expect(p.getByRole('button',{name:'重新检查',exact:true})).toHaveCount(0);
expect(await p.locator('.secondary-page h2,.secondary-page h3').allTextContents()).toEqual(['基础信息','投放材料','推广效果']);
await p.screenshot({path:'/tmp/drama-promotion-detail/miniapp.png',fullPage:true,animations:'disabled'});
await p.goto(base+'/#/promo-links/102/detail');await expect(p.getByRole('tab',{name:'A 面配置',exact:true})).toBeVisible();
expect(await p.locator('.secondary-page h2,.secondary-page h3').allTextContents()).toEqual(['基础信息','投放材料','页面控制','A 面预览','推广效果']);
await p.getByRole('tab',{name:'B 面配置',exact:true}).click();await expect(p.getByText('引朱砂 · 第一集',{exact:true})).toBeVisible();await expect(p.getByRole('button',{name:'复制落地页链接',exact:true})).toBeVisible();
await p.screenshot({path:'/tmp/drama-promotion-detail/h5.png',fullPage:true,animations:'disabled'});
await p.setViewportSize({width:390,height:844});expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(errors).toEqual([]);
console.log('PASS complete App promotion detail: both types, consistent section order, names/defaults, no duplicate target/config, H5 tabs and narrow layout');
}finally{await browser.close()}
