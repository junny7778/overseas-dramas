import {chromium,expect} from '@playwright/test';
import {execFileSync} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {qaURL,chromePath} from './runtime.mjs';
const browser=await chromium.launch({executablePath:chromePath(chromium),headless:true});
const page=await browser.newPage({viewport:{width:1440,height:1080}}),errors=[],checks=[];page.on('pageerror',e=>errors.push(e.message));
const out='qa/evidence/site-logo',run='logo-ui-'+Date.now();let token='',site;
async function api(path,body){const response=await page.request.fetch(qaURL('http://127.0.0.1:3000/admin/v1'+path),{method:body===undefined?'GET':'POST',headers:token?{Authorization:'Bearer '+token}:{},...(body===undefined?{}:{data:body})});if(!response.ok())throw Error(path+' '+response.status()+' '+await response.text());return response.json()}
const workspace=()=>page.locator('.site-workspace');
const detailLogo=()=>workspace().locator('.el-descriptions__cell').filter({has:page.locator('.business-logo')});
const latest=()=>api(`/sites/${site.id}/workspace`);
async function edit(){await workspace().getByRole('button',{name:'编辑站点',exact:true}).click();await expect(page.locator('.site-logo-upload')).toBeVisible()}
const source=(size='1024x768')=>({name:'logo.png',mimeType:'image/png',buffer:execFileSync('ffmpeg',['-v','error','-f','lavfi','-i',`color=c=red@0.5:s=${size},format=rgba`,'-frames:v','1','-f','image2pipe','-vcodec','png','pipe:1'])});
async function select(file=source()){await page.locator('.site-logo-upload input[type=file]').setInputFiles(file)}
async function cropAndUpload(){const dialog=page.getByRole('dialog',{name:'裁剪站点标志'});await expect(dialog).toBeVisible();const response=page.waitForResponse(r=>r.url().includes('/admin/v1/site-logos')&&r.request().method()==='POST');await dialog.getByRole('button',{name:'确认并上传'}).click();const result=await response;if(!result.ok())throw Error('Logo upload '+result.status()+' '+await result.text());await expect(dialog).toBeHidden();await expect(page.getByRole('button',{name:'删除站点标志'})).toBeVisible();return (await result.json()).fileUrl}
try{
 ({token}=await api('/auth/login',{username:'admin',password:process.env.QA_ADMIN_PASSWORD||'ChangeMe-local-only-2026'}));
 const agent=(await api('/resources/agents')).items.find(x=>x.status==='active');
 site=await api('/resources/sites',{agent_id:String(agent.id),domain:run+'.localhost',appid:'wx-'+run,brand_name:run,logo_url:'',status:'active',config:{requirePhone:false}});
 const role=await api('/rbac/roles',{name:run,permissions:['site.read','site.update','site.config.read','site.config.publish']});
 const initialPassword='Logo-initial-'+Date.now(),password='Logo-changed-'+Date.now();
 await api('/rbac/accounts',{username:run,password:initialPassword,bindings:[{roleId:role.id,scope:'sites',siteIds:[site.id]}]});
 ({token}=await api('/auth/login',{username:run,password:initialPassword}));await api('/auth/change-password',{currentPassword:initialPassword,newPassword:password});({token}=await api('/auth/login',{username:run,password}));
 if(site.status!=='active')await api(`/sites/${site.id}/publish`,{version:site.version});
 checks.push('scoped site editor without media permissions');
 await page.addInitScript(value=>sessionStorage.setItem('drama-admin-token',value),token);
 await page.goto(qaURL(`http://127.0.0.1:5174/#/sites/${site.id}/detail`));await expect(workspace().getByRole('heading',{name:'基本信息',exact:true})).toBeVisible();
 const logoRow=workspace().locator('tr').filter({hasText:'站点标志'});await expect(logoRow).toContainText('未设置');checks.push('empty logo is 未设置');
 await edit();await select(source('256x256'));await expect(page.getByText('图片宽、高均需至少512像素，请更换更清晰的图片')).toBeVisible();checks.push('small source rejected');
 await select({name:'bad.txt',mimeType:'text/plain',buffer:Buffer.from('bad')});await expect(page.getByText('仅支持PNG、JPEG或WebP图片')).toBeVisible();
 await select({name:'large.png',mimeType:'image/png',buffer:Buffer.alloc(2*1024*1024+1)});await expect(page.getByText('本地图片不能超过2MB')).toBeVisible();checks.push('type and source size enforced');
 await select();const dialog=page.getByRole('dialog',{name:'裁剪站点标志'});await expect(dialog).toBeVisible();await dialog.getByRole('button',{name:'取消',exact:true}).click();await expect(dialog).toBeHidden();await expect(page.getByRole('button',{name:'上传图片',exact:true})).toBeVisible();
 await select();const firstURL=await cropAndUpload();expect((await latest()).site.logo_url).toBe('');checks.push('upload stays in edit draft');
 const img=await page.request.get(firstURL);expect(img.ok()).toBeTruthy();expect((await img.body()).length).toBeLessThanOrEqual(300*1024);
 const dimensions=await page.locator('.logo-tile img').evaluate(img=>({width:img.naturalWidth,height:img.naturalHeight}));expect(dimensions).toEqual({width:512,height:512});
 const alpha=await page.evaluate(async url=>{const img=new Image();img.crossOrigin='anonymous';img.src=url;await img.decode();const c=document.createElement('canvas');c.width=c.height=1;c.getContext('2d').drawImage(img,0,0,1,1);return c.getContext('2d').getImageData(0,0,1,1).data[3]},firstURL);expect(alpha).toBeLessThan(255);checks.push('512 square, <=300KB, transparency retained');
 await workspace().getByRole('button',{name:'取消编辑'}).click();await page.getByRole('button',{name:'放弃修改',exact:true}).click();await expect(logoRow).toContainText('未设置');expect((await latest()).site.logo_url).toBe('');checks.push('cancel keeps original site');
 await edit();await select();const savedURL=await cropAndUpload();await workspace().getByRole('button',{name:'保存并更新线上'}).click();await expect(workspace().getByRole('button',{name:'编辑站点',exact:true})).toBeVisible();await expect(workspace().locator('.business-logo img')).toBeVisible();expect((await latest()).site.logo_url).toBe(savedURL);expect((await latest()).current.config.brand.logoUrl).toBe(savedURL);checks.push('save updates site config and read view image');
 await mkdir(out,{recursive:true});await page.screenshot({path:out+'/view-logo.png',fullPage:true});
 await workspace().locator('.business-logo img').click();await expect(page.locator('.el-image-viewer__wrapper')).toBeVisible();await page.keyboard.press('Escape');checks.push('read view supports image enlargement');
 await edit();await page.getByRole('button',{name:'删除站点标志'}).click();await expect(page.getByRole('button',{name:'上传图片',exact:true})).toBeVisible();expect((await latest()).site.logo_url).toBe(savedURL);
 await workspace().getByRole('button',{name:'取消编辑'}).click();await page.getByRole('button',{name:'放弃修改',exact:true}).click();await expect(workspace().locator('.business-logo img')).toBeVisible();checks.push('cancel deletion restores previous logo');
 await edit();await page.getByRole('button',{name:'删除站点标志'}).click();await select();const replacement=await cropAndUpload();expect(replacement).not.toBe(savedURL);await workspace().getByRole('button',{name:'保存并更新线上'}).click();await expect(workspace().getByRole('button',{name:'编辑站点',exact:true})).toBeVisible();expect((await latest()).site.logo_url).toBe(replacement);checks.push('delete then reupload and save');
 await edit();await page.getByRole('button',{name:'删除站点标志'}).click();await workspace().getByRole('button',{name:'保存并更新线上'}).click();await expect(workspace().getByRole('button',{name:'编辑站点',exact:true})).toBeVisible();await expect(logoRow).toContainText('未设置');expect((await latest()).current.config.brand.logoUrl).toBe('');checks.push('saved deletion uses default brand icon');
 expect(errors).toEqual([]);console.log(JSON.stringify({checks,siteId:site.id,errors},null,2));
}finally{await mkdir(out,{recursive:true});await writeFile(out+'/result.json',JSON.stringify({checks,siteId:site?.id,errors},null,2));await page.screenshot({path:out+'/final.png',fullPage:true}).catch(()=>undefined);await browser.close()}
