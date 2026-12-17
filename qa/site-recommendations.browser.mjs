import {chromium,expect} from '@playwright/test';
import mysql from 'mysql2/promise';
import {randomBytes,createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
const db=await mysql.createConnection(process.env.SITE_FIELDS_QA_DB_URL||'mysql://root:drama_local_root@127.0.0.1:23306/drama');
const token=randomBytes(32).toString('hex'),digest=createHash('sha256').update(token).digest('hex');
const [[account]]=await db.query("SELECT id FROM admin_user WHERE username='admin' AND status='active'");
await db.query('INSERT INTO admin_session(token_hash,admin_id,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 20 MINUTE))',[digest,account.id]);
const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[],checks=[];
page.on('pageerror',e=>errors.push(e.message));
try{
 await page.addInitScript(value=>sessionStorage.setItem('drama-admin-token',value),token);
 await page.goto('http://127.0.0.1:5174/#/sites/1/home');
 const workspace=page.locator('.site-workspace');await expect(workspace.getByRole('heading',{name:'首页与榜单',exact:true})).toBeVisible();
 for(const name of ['首页轮播','必看榜','热播榜','新剧榜'])await expect(workspace.getByRole('button',{name,exact:true})).toBeVisible();
 await expect(workspace.getByRole('button',{name:'推荐流',exact:true})).toHaveCount(0);await expect(workspace.getByText('热门搜索词',{exact:true})).toHaveCount(0);
 await expect(workspace.locator('th').filter({hasText:'标题'})).toHaveCount(0);await expect(workspace.getByText('榜单展示方式',{exact:true})).toHaveCount(0);checks.push('四模块独立展示，退休字段与模块已移除');
 for(const name of ['必看榜','热播榜','新剧榜']){
  await workspace.getByRole('button',{name,exact:true}).click();await expect(workspace.locator('.recommendation-rule')).toBeVisible();
  await workspace.getByText('当前榜单',{exact:true}).click();await expect(workspace.locator('th').filter({hasText:'入榜来源'})).toBeVisible();await expect(workspace.locator('.el-alert')).toHaveCount(0);await workspace.getByText('人工推荐',{exact:true}).first().click();
 }
 checks.push('榜单包含规则说明、人工推荐与只读当前榜单，结果接口正常');
 await workspace.getByRole('button',{name:'首页轮播',exact:true}).click();await workspace.getByRole('button',{name:'编辑站点',exact:true}).click();
 await workspace.getByRole('button',{name:'添加轮播',exact:true}).click();
 const form=workspace.locator('.site-fields');await expect(form.locator('.el-form-item').filter({hasText:'标题'})).toHaveCount(0);await expect(form.locator('.el-form-item').filter({hasText:'榜单展示方式'})).toHaveCount(0);await expect(form.locator('.el-form-item').filter({hasText:'类型'})).toHaveCount(0);
 await workspace.getByRole('button',{name:'取消记录修改',exact:true}).click();await page.getByRole('button',{name:'放弃',exact:true}).click();
 await workspace.getByRole('button',{name:'本站短剧',exact:true}).click();await expect(workspace.locator('th').filter({hasText:'参与推荐'})).toBeVisible();await expect(workspace.getByRole('button',{name:'不参与推荐',exact:true})).toBeVisible();checks.push('轮播编辑仅保留关联、图片、排序和状态；本站短剧支持推荐开关与批量设置');
 await expect(workspace.locator('td .el-switch').first()).toBeVisible();
 expect(errors).toEqual([]);await mkdir('qa/evidence/site-recommendations',{recursive:true});await page.screenshot({path:'qa/evidence/site-recommendations/admin.png',fullPage:true});await writeFile('qa/evidence/site-recommendations/browser.json',JSON.stringify({checks,errors},null,2));console.log(JSON.stringify({checks,errors}));
}finally{await browser.close();await db.query('DELETE FROM admin_session WHERE token_hash=?',[digest]);await db.end();}
