import {chromium,expect} from '@playwright/test';
import {mkdir} from 'node:fs/promises';
import {permissionCatalog} from '../packages/contracts/dist/index.js';
import {chromePath} from './runtime.mjs';
const permissions=permissionCatalog.map(p=>p.key),browser=await chromium.launch({headless:true,executablePath:chromePath(chromium)});
try{
const p=await browser.newPage({viewport:{width:1440,height:1100}}),errors=[];p.on('pageerror',e=>errors.push(e.stack||e.message));
const face={title:'页面 A',backgroundType:'image',backgroundUrl:'https://example.com/image.png',posterUrl:'',buttonText:'继续观看',targetType:'miniapp',targetUrl:null,dramaId:null};
let attempts=[];const promotions=[{id:'101',name:'直达投放',site_id:'1',channel_id:'2',type:'miniapp',status:'active',expires_at:null,drama_id:'3',version:1},{id:'102',name:'落地页投放',site_id:'1',channel_id:'2',type:'h5',status:'active',expires_at:null,current_face:'B',h5_config:{A:face,B:{...face,title:'页面 B',dramaId:'3'}},version:1}];
await p.addInitScript(()=>{if(window===window.top)sessionStorage.setItem('drama-admin-token','fixture');});
await p.route('**/admin/v1/**',async route=>{const path=new URL(route.request().url()).pathname;if(path.includes('/studio/')){await route.fulfill({status:403,json:{code:'FORBIDDEN',message:'无权访问短剧'}});return;}let value={items:[],nextCursor:null};
if(path.endsWith('/resources/promo-links')&&route.request().method()==='POST'){attempts.push(route.request().postDataJSON());if(attempts.length===1){await route.fulfill({status:503,json:{code:'WECHAT_NOT_CONFIGURED',message:'本站微信服务未配置'}});return;}promotions[0]={...attempts.at(-1),id:'101',version:1};await route.fulfill({json:promotions[0]});return;}
if(path.endsWith('/me'))value={id:'1',username:'验收',role:'admin',permissions,siteIds:['1'],grants:[{bindingId:'1',roleId:'1',roleName:'admin',scope:'platform',siteIds:[],permissions},{bindingId:'2',roleId:'1',roleName:'admin',scope:'sites',siteIds:['1'],permissions}],authVersion:1,mustChangePassword:false};
else if(path.endsWith('/schema'))value={fields:[...['name','site_id','channel_id','type','status','current_face'].map(key=>({key,label:key,type:'string',defaultValue:key==='current_face'?'A':undefined})),...['expires_at','drama_id','episode_id','h5_config'].map(key=>({key,label:key,type:key==='h5_config'?'object':'string',nullable:true}))],permissions:{create:true,update:true,delete:true}};
else if(path.endsWith('/resources/sites'))value={items:[{id:'1',brand_name:'墨柒短剧',appid:'wx-test'}]};
else if(path.endsWith('/resources/channels'))value={items:[{id:'2',site_id:'1',name:'测试渠道'}]};
else if(path.endsWith('/resources/dramas'))value={items:[{id:'3',title:'引朱砂'}]};
else if(path.endsWith('/resources/promo-links'))value={items:promotions};
else if(path.endsWith('/material')){const h5=path.includes('/102/');value={path:'pages/index/index?promoLinkId=101',appId:'wx-test',ready:true,issues:[],type:h5?'h5':'miniapp',landingUrl:h5?'https://example.com/landing':null,urlLink:null,urlLinkExpiresAt:null,materialStatus:'missing',currentFace:'B',targetSummary:'引朱砂 · 第一集',opensMiniapp:true,error:null};}
await route.fulfill({json:value});});
await p.route('https://example.com/image.png',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="100" height="150"><rect width="100" height="150" fill="#ffe2d8"/></svg>'}));
const base=process.env.ADMIN_URL||'http://127.0.0.1:5174';
await p.goto(base+'/#/promo-links/new?siteId=1&channelId=2');
const name=p.getByPlaceholder('例如：红果－短剧A－素材01');await expect(p.getByRole('button',{name:'创建推广链接',exact:true})).toBeDisabled();await name.fill('   ');await expect(p.getByRole('button',{name:'创建推广链接',exact:true})).toBeDisabled();await name.fill('保留创建配置');await expect(p.getByRole('button',{name:'创建推广链接',exact:true})).toBeEnabled();await p.locator('label.el-radio').filter({hasText:'H5 落地页'}).click();await expect(p.getByRole('button',{name:'创建推广链接',exact:true})).toBeDisabled();await p.locator('label.el-radio').filter({hasText:'小程序直达'}).click();await expect(p.getByRole('button',{name:'创建推广链接',exact:true})).toBeEnabled();
await p.getByRole('button',{name:'创建推广链接',exact:true}).click();
await expect(p.getByRole('button',{name:'重试创建',exact:true})).toBeVisible();await expect(name).toHaveValue('保留创建配置');expect(p.url()).toContain('/new');await expect(p.locator('.el-alert')).toContainText('本站微信服务未配置');
await p.getByRole('button',{name:'重试创建',exact:true}).click();await expect(p.getByRole('heading',{name:'投放材料',exact:true})).toBeVisible();expect(attempts.length).toBe(2);expect(attempts[0].idempotencyKey).toBe(attempts[1].idempotencyKey);expect(attempts[1].name).toBe('保留创建配置');expect(errors).toEqual([]);
console.log('PASS create form: failed generation stays on form, preserves values, displays retry, reuses request key, success opens details');
}finally{await browser.close()}
