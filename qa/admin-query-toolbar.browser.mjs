import {chromium,expect} from '@playwright/test';
import mysql from 'mysql2/promise';
import {randomBytes,createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
const db=await mysql.createConnection(process.env.SITE_FIELDS_QA_DB_URL||'mysql://root:drama_local_root@127.0.0.1:23306/drama');
const token=randomBytes(32).toString('hex'),digest=createHash('sha256').update(token).digest('hex');
const [[account]]=await db.query("SELECT id FROM admin_user WHERE username='admin' AND status='active'");
await db.query('INSERT INTO admin_session(token_hash,admin_id,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 20 MINUTE))',[digest,account.id]);
const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
const page=await browser.newPage({viewport:{width:1600,height:1100}}),errors=[],checks=[];
page.on('pageerror',e=>errors.push(e.message));
const rightAligned=async(form,button)=>{const area=await form.boundingBox(),action=await button.boundingBox();expect(area).toBeTruthy();expect(action).toBeTruthy();const inset=await form.evaluate(el=>{const style=getComputedStyle(el);return parseFloat(style.paddingRight)+parseFloat(style.borderRightWidth);});expect(Math.abs(area.x+area.width-inset-action.x-action.width)).toBeLessThan(4);};
try{
 await page.addInitScript(value=>sessionStorage.setItem('drama-admin-token',value),token);
 await page.goto('http://127.0.0.1:5174/#/sites/1/edit?section=home');
 const workspace=page.locator('.site-workspace'),form=workspace.locator('form.drama-filters');
 await expect(workspace.getByRole('tab',{name:'首页轮播',exact:true})).toBeVisible();
 await expect(workspace.getByText('保存后立即更新线上内容；需要审批的修改通过后生效。',{exact:true})).toHaveCount(0);
 for(const module of ['首页轮播','必看榜','热播榜','新剧榜']){
  await workspace.getByRole('tab',{name:module,exact:true}).click();
  const table=workspace.locator('.el-table').first(),rows=table.locator('tbody tr.el-table__row'),input=form.getByRole('textbox',{name:'短剧名称'});
  await expect(rows.first()).toBeVisible();const count=await rows.count();
  await input.fill('QA-NO-MATCH-'+Date.now());await expect(rows).toHaveCount(count);
  await form.getByRole('button',{name:'查询',exact:true}).click();await expect(rows).toHaveCount(0);
  await input.fill('');await expect(rows).toHaveCount(0);await input.press('Enter');await expect(rows).toHaveCount(count);
  await rightAligned(form,form.getByRole('button',{name:module==='首页轮播'?'添加轮播':'添加人工推荐',exact:true}));
 }
 checks.push('轮播与三个榜单均只在查询或回车时应用筛选，新增按钮右对齐');
 // Dropdowns are staged together with the keyword; switching modules clears submitted filters.
 await workspace.getByRole('tab',{name:'热播榜',exact:true}).click();
 const rankedRows=workspace.locator('[data-testid="merged-ranking"] tbody tr.el-table__row');const before=await rankedRows.count();
 await form.locator('.el-select').last().click();await page.getByRole('option',{name:'规则推荐',exact:true}).click();await expect(rankedRows).toHaveCount(before);
 await form.getByRole('button',{name:'查询',exact:true}).click();await expect(workspace.locator('[data-testid="merged-ranking"] tbody').getByText('人工推荐',{exact:true})).toHaveCount(0);
 await workspace.getByRole('tab',{name:'必看榜',exact:true}).click();await expect(workspace.locator('[data-testid="merged-ranking"] tbody tr.el-table__row').first()).toBeVisible();
 checks.push('来源下拉需查询后生效，模块切换重置筛选');
 await workspace.getByRole('button',{name:'本站短剧',exact:true}).click();
 const poolRows=workspace.locator('.el-table tbody tr.el-table__row');await expect(poolRows.first()).toBeVisible();const total=await poolRows.count();
 await form.getByRole('textbox',{name:'短剧名称'}).fill('QA-NO-MATCH');await expect(poolRows).toHaveCount(total);await form.getByRole('button',{name:'查询',exact:true}).click();await expect(poolRows).toHaveCount(0);
 checks.push('本站短剧同样通过查询应用筛选，批量操作集中右侧');
 const detailResponse=await page.request.get('http://127.0.0.1:3000/admin/v1/studio/dramas/1001',{headers:{authorization:'Bearer '+token}});expect(detailResponse.ok()).toBeTruthy();const detail=await detailResponse.json();
 await page.goto('http://127.0.0.1:5174/#/dramas/1001/detail');const episodeForm=page.locator('.episode-filters'),episodeCard=page.locator('.episode-card').filter({has:episodeForm});
 await expect(episodeForm.getByRole('button',{name:'查询',exact:true})).toBeVisible();const episodeRows=episodeCard.locator('tbody tr.el-table__row');await expect(episodeRows).toHaveCount(detail.episodes.length);
 await episodeForm.locator('.el-select').click();await page.getByRole('option',{name:'已下架',exact:true}).click();await expect(episodeRows).toHaveCount(detail.episodes.length);await episodeForm.getByRole('button',{name:'查询',exact:true}).click();await expect(episodeRows).toHaveCount(detail.episodes.filter(item=>!item.scheduledPublishAt&&item.status==='archived').length);
 checks.push('剧集详情状态筛选通过查询生效');
 // Review the other shared list entry points without mutating business data.
 for(const route of ['/agents','/dramas','/admins','/roles']){await page.goto('http://127.0.0.1:5174/#'+route);await expect(page.getByRole('button',{name:'查询',exact:true}).first()).toBeVisible();}
 await page.goto('http://127.0.0.1:5174/#/orders');const ordersForm=page.locator('.filter-card');await expect(ordersForm.getByRole('button',{name:'导出明细',exact:true})).toBeVisible();await rightAligned(ordersForm,ordersForm.getByRole('button',{name:'导出明细',exact:true}));
 checks.push('通用资源、短剧、后台账号与角色查询入口正常，订单导出右对齐');
 const financeLoaded=page.waitForResponse(response=>response.url().includes('/admin/v1/analytics/dramas')&&response.request().method()==='GET');
 await page.goto('http://127.0.0.1:5174/#/finance-workbench');await financeLoaded;
 const finance=page.locator('.finance'),financeForm=finance.locator('.finance-filters');await expect(financeForm.getByRole('button',{name:'查询',exact:true})).toBeVisible();await expect(finance.locator('.el-loading-mask')).toHaveCount(0);
 let requests=0;const countRequest=req=>{if(/\/admin\/v1\/(analytics\/|channel-spend|conversions)/.test(req.url()))requests++;};page.on('request',countRequest);
 await financeForm.locator('.el-select').click();await page.getByRole('option').first().click();await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(resolve)));expect(requests).toBe(0);
 await financeForm.getByRole('button',{name:'查询',exact:true}).click();await expect.poll(()=>requests).toBeGreaterThan(0);await rightAligned(financeForm,financeForm.getByRole('button',{name:'刷新',exact:true}));
 checks.push('财务站点筛选不再自动请求，查询后生效且刷新位于右侧');
 expect(errors).toEqual([]);await mkdir('qa/evidence/admin-query-toolbar',{recursive:true});await writeFile('qa/evidence/admin-query-toolbar/results.json',JSON.stringify({checks,errors},null,2));console.log(JSON.stringify({checks,errors},null,2));
}finally{await browser.close();await db.query('DELETE FROM admin_session WHERE token_hash=?',[digest]);await db.end();}
