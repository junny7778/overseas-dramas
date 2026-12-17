import {chromium,expect} from '@playwright/test';
import {chromePath} from './runtime.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {isolatedRbacDatabase,seedRbacAccount} from './rbac-harness.js';
import {Fault,exec,hash,rows} from '../apps/server/src/core.js';
import {bindPublicServices} from '../apps/server/src/app.js';
import {registerAdmin} from '../apps/server/src/modules/admin/index.js';
import {registerSupport} from '../apps/server/src/modules/support/index.js';
import {permissionCatalog} from '../packages/contracts/src/rbac.js';
const Fastify=createRequire(new URL('../apps/server/package.json',import.meta.url))('fastify');
test('data services whitespace UI regression against isolated API',async t=>{
 const {ctx,db,cleanup}=await isolatedRbacDatabase();bindPublicServices(ctx);const app=Fastify();
 app.setErrorHandler((e:any,_r:any,reply:any)=>reply.code(e instanceof Fault?e.status:e.name==='ZodError'?400:500).send({message:e.message,code:e.code}));
 app.addHook('onRequest',async(req:any)=>{req.site={id:String(req.headers['x-qa-site']??'1')};});
 const call=(path:string,method='GET',payload?:unknown,token='root',site='1')=>app.inject({url:path,method,payload,headers:{authorization:`Bearer ${token}`,'x-qa-site':site}});
 const ok=async(path:string,method='GET',payload?:unknown,token='root',site='1')=>{const r=await call(path,method,payload,token,site);assert.equal(r.statusCode,200,r.body);return r.json();};
 let fid='',global='',aid='';
 try{
 await exec(db,"INSERT INTO agent(id,name) VALUES(1,'Data QA')");
 for(const id of [1,2])await exec(db,"INSERT INTO site(id,agent_id,domain,appid,brand_name,logo_url,config,published_config,status) VALUES(?,1,?,?,?,'','{}','{}','active')",[id,`data-${id}.test`,`data-${id}`,`Data ${id}`]);
 for(const [id,token,permissions,siteIds]of [[100,'root',permissionCatalog.map(p=>p.key),undefined],[101,'scoped',['faq.read','faq.write','agreement.read','agreement.write'],['1']],[102,'reader',['faq.read','agreement.read'],['1']]] as const){await seedRbacAccount(db,{id:String(id),username:token,permissions:[...permissions],...(siteIds?{siteIds:[...siteIds]}:{allSites:true,protected:true})});if(siteIds)await exec(db,"DELETE FROM admin_role_binding WHERE admin_id=? AND scope='platform'",[id]);await exec(db,'INSERT INTO admin_session(token_hash,admin_id,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR))',[hash(token),id]);}
 await registerAdmin(app,ctx);await registerSupport(app,ctx);await app.ready();
 let browser;
 try{browser=await chromium.launch({headless:true,executablePath:chromePath(chromium)});const page=await browser.newPage();page.setDefaultTimeout(10000);await page.addInitScript(()=>sessionStorage.setItem('drama-admin-token','root'));await page.route('**/admin/v1/**',async route=>{const r=route.request(),u=new URL(r.url());const response=await app.inject({method:r.method(),url:u.pathname+u.search,headers:{authorization:'Bearer root','content-type':'application/json'},...(r.postData()?{payload:r.postData()}: {})});await route.fulfill({status:response.statusCode,contentType:'application/json',body:response.body});});
 for(const resource of ['faqs','agreements']){
 await page.goto('http://127.0.0.1:5174/#/'+resource+'/new');await page.reload({waitUntil:'networkidle'});const form=page.locator('.secondary-page .el-form');await expect(form).toBeVisible();console.log('FORM',resource,await form.innerText());
 const inputs=form.locator('input:not([readonly]),textarea');for(let i=0;i<await inputs.count();i++)await inputs.nth(i).fill('   ');
 for(const label of ['状态','协议类型']){const field=form.locator('.el-form-item').filter({has:page.locator('.el-form-item__label',{hasText:label})});if(await field.count()){await field.locator('.el-select').click();await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');await page.keyboard.press('Escape');}}
 let writes=0;const observe=(r:any)=>{if(r.url().includes('/admin/v1/resources/'+resource)&&['POST','PATCH'].includes(r.method()))writes++;};page.on('request',observe);
 await page.getByRole('button',{name:'保存',exact:true}).click();await expect(page.locator('.el-message--error').last()).toContainText('请填写');assert.equal(writes,0);
 for(let i=0;i<await inputs.count();i++)await inputs.nth(i).fill('有效内容');
 const formatted='　　第一段\n\n第二段\t正文\n';await form.locator('textarea').fill(formatted);
 const responsePromise=page.waitForResponse(r=>r.url().endsWith('/admin/v1/resources/'+resource)&&r.request().method()==='POST');await page.getByRole('button',{name:'保存',exact:true}).click();const response=await responsePromise;assert.equal(response.status(),200);const saved=await response.json();assert.equal(saved[resource==='faqs'?'answer':'content'],formatted);
 await page.goto('http://127.0.0.1:5174/#/'+resource+'/'+saved.id+'/edit');await page.reload({waitUntil:'networkidle'});await expect(form).toBeVisible();await form.locator('textarea').fill('　　\n\t');const before=writes;await page.getByRole('button',{name:'保存',exact:true}).click();await expect(page.locator('.el-message--error').last()).toContainText('请填写');assert.equal(writes,before);
 await page.screenshot({path:'qa/evidence/data-services-fixes-2026-10-27/'+resource+'-blocked.png',fullPage:true});page.off('request',observe);console.log('PASS',resource,'blank create/edit blocked; valid formatted content saved unchanged');

 }
 }finally{await browser?.close();}
 }finally{await app.close();await cleanup();}
});
