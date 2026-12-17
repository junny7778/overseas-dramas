import {chromium,expect} from '@playwright/test';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {qaURL,chromePath} from './runtime.mjs';
const browser=await chromium.launch({executablePath:chromePath(chromium),headless:true});
const page=await browser.newPage({viewport:{width:1440,height:1100}});
const run='qa-edit-session-'+Date.now(),out='qa/evidence/edit-session',checks=[];
let token='',id;
async function api(path,body,method=body===undefined?'GET':'POST'){
 const response=await page.request.fetch(qaURL('http://127.0.0.1:3000/admin/v1'+path),{method,headers:token?{Authorization:'Bearer '+token}:{},...(body===undefined?{}:{data:body})});
 if(!response.ok())throw Error(path+' '+response.status()+' '+await response.text());
 return response.json();
}
const latest=()=>api('/studio/dramas/'+id);
const patch=async title=>{await page.getByPlaceholder('填写短剧名称').fill(title);await page.getByRole('button',{name:'保存短剧信息',exact:true}).click();await expect.poll(async()=>(await latest()).draft?.drama.title).toBe(title);await expect(page.getByRole('button',{name:'发布更新',exact:true})).toBeEnabled();};
const edit=async()=>{await page.getByRole('button',{name:'编辑',exact:true}).click();await expect(page.getByPlaceholder('填写短剧名称')).toBeVisible();await expect.poll(async()=>Boolean((await latest()).draft)).toBe(true);await expect(page.locator('.studio-heading-actions button')).toHaveCount(2);};
try{
 ({token}=await api('/auth/login',{username:'admin',password:process.env.QA_ADMIN_PASSWORD||'ChangeMe-local-only-2026'}));
 const list=await api('/studio/dramas?page=1&pageSize=100');
 const seed=await api('/studio/dramas/'+list.items.find(item=>item.status==='published').id);
 const source=seed.drama;
 const create=await api('/studio/dramas',{idempotencyKey:randomUUID(),title:run,intro:'Owned edit-session QA fixture',coverUrl:source.coverUrl,tags:[],actors:[],totalEpisodes:1,freeEpisodes:1,freeEpisodeNumbers:[1],unitPriceCoin:10,memberAllowed:true,completed:true,licenseUntil:'2030-12-31T00:00:00.000Z',filingNo:run});id=create.drama.id;
 const upload=await api('/media/uploads',{filename:'EP01-edit-session.mp4',dramaId:id,episodeNo:1,clientKey:randomUUID()});
 const put=await page.request.put(upload.uploadUrl,{headers:{'Content-Type':'video/mp4'},data:await readFile('qa/fixtures/workbench/EP01-red.mp4')});expect(put.ok()).toBe(true);
 await page.addInitScript(token=>sessionStorage.setItem('drama-admin-token',token),token);
 await page.goto(qaURL(`http://127.0.0.1:5174/#/dramas/${id}/detail`));
 // Never published dramas also save to temporary drafts and discard on exit.
 await edit();await patch(run+'-unpublished');await page.getByRole('button',{name:'退出编辑',exact:true}).click();await expect(page).toHaveURL(/\/detail$/);expect((await latest()).drama.title).toBe(run);expect((await latest()).draft).toBe(null);checks.push('unpublished edit saves isolated and discarded');
 const initial=await latest();expect(initial.issues).toEqual([]);await api(`/studio/dramas/${id}/publish`,{expectedDramaVersion:initial.drama.version,expectedContentVersion:initial.contentVersion,idempotencyKey:randomUUID()});await page.reload();
 await edit();await expect(page.getByRole('button',{name:'发布更新',exact:true})).toBeDisabled();await expect(page.getByRole('button',{name:'站点分发',exact:true})).toHaveCount(0);await expect(page.getByRole('button',{name:'视频预热',exact:true})).toHaveCount(0);await expect(page.getByRole('button',{name:'确认更新生效',exact:true})).toHaveCount(0);checks.push('edit header only two buttons; empty draft publish disabled');
 await patch(run+'-saved-exit');expect((await latest()).drama.title).toBe(run);
 const saved=await latest();
 const lateUpload=await api('/media/uploads',{filename:'EP01-abandoned.mp4',dramaId:id,episodeNo:1,expectedEpisodeVersion:saved.episodes[0].version,clientKey:randomUUID()});
 await page.getByRole('button',{name:'退出编辑',exact:true}).click();await expect(page).toHaveURL(/\/detail$/);expect((await latest()).draft).toBe(null);expect((await latest()).drama.title).toBe(run);await expect(page.getByRole('button',{name:'放弃修改',exact:true})).toHaveCount(0);checks.push('saved exit preserves live and removes draft');
 const latePut=await page.request.put(lateUpload.uploadUrl,{headers:{'Content-Type':'video/mp4'},data:await readFile('qa/fixtures/workbench/EP01-red.mp4')});expect(latePut.status()).toBe(200);checks.push('exiting metadata edit preserves independently uploaded video');
 await edit();await page.getByPlaceholder('填写短剧名称').fill(run+'-unsaved');await expect(page.getByRole('button',{name:'发布更新',exact:true})).toBeDisabled();await page.getByRole('button',{name:'退出编辑',exact:true}).click();await expect(page).toHaveURL(/\/detail$/);await edit();await expect(page.getByPlaceholder('填写短剧名称')).toHaveValue(run);checks.push('unsaved edits discarded');
 const failPattern=`**/admin/v1/studio/dramas/${id}/draft/discard`;
 await page.route(failPattern,route=>route.abort('failed'));
 await page.getByRole('button',{name:'退出编辑',exact:true}).click();await expect(page.getByText(/退出编辑失败/)).toBeVisible();await expect(page).toHaveURL(/\/edit$/);expect((await latest()).draft).toBeTruthy();await page.unroute(failPattern);checks.push('cleanup failure keeps edit mode and draft for retry');
 await patch(run+'-sidebar');await page.locator('.sidebar').getByText('站点管理',{exact:true}).click();await expect.poll(async()=>(await latest()).draft).toBe(null);expect((await latest()).drama.title).toBe(run);checks.push('sidebar navigation awaits cleanup');
 await page.evaluate(id=>window.location.hash=`/dramas/${id}/detail`,id);await edit();await patch(run+'-back');await page.goBack();await expect.poll(async()=>(await latest()).draft).toBe(null);checks.push('browser back discards draft');
 await page.evaluate(id=>window.location.hash=`/dramas/${id}/detail`,id);await expect(page.getByRole('button',{name:'编辑',exact:true})).toBeVisible();await edit();
 // Delay a real PATCH response: route cleanup must wait and discard its saved draft.
 let release,received=false;const gate=new Promise(resolve=>release=resolve);
 const pattern=`**/admin/v1/studio/dramas/${id}`;
 const delay=async route=>{if(route.request().method()!=='PATCH')return route.continue();const response=await route.fetch();received=true;await gate;await route.fulfill({response});};
 await page.route(pattern,delay);await page.getByPlaceholder('填写短剧名称').fill(run+'-late-save');await page.getByRole('button',{name:'保存短剧信息',exact:true}).click();await expect.poll(()=>received).toBe(true);await page.evaluate(id=>window.location.hash=`/dramas/${id}/detail`,id);release();await expect.poll(async()=>(await latest()).draft).toBe(null);await page.unroute(pattern,delay);expect((await latest()).drama.title).toBe(run);checks.push('pending save cannot survive edit exit');
 await expect(page.getByRole('button',{name:'编辑',exact:true})).toBeVisible();await edit();await patch(run+'-publish');await page.getByRole('button',{name:'发布更新',exact:true}).click();await expect(page.getByRole('dialog',{name:'确认发布更新'})).toBeVisible();await page.getByRole('dialog').getByRole('button',{name:'继续检查',exact:true}).click();expect((await latest()).drama.title).toBe(run);checks.push('cancel publish leaves live untouched');
 await page.getByRole('button',{name:'发布更新',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'确认发布',exact:true}).click();await expect(page).toHaveURL(/\/detail$/);expect((await latest()).drama.title).toBe(run+'-publish');expect((await latest()).draft).toBe(null);checks.push('confirmed publish applies content and consumes draft');
 await mkdir(out,{recursive:true});await page.screenshot({path:out+'/detail.png',fullPage:true});await writeFile(out+'/report.json',JSON.stringify({result:'PASS',id,checks,scope:'Actual local API and UI with own drama and video. No successful response mocks; delayed PATCH uses real server response.'},null,2));console.log(JSON.stringify({result:'PASS',id,checks}));
}finally{
 if(id&&token){const current=await latest().catch(()=>null);if(current?.draft)await api(`/studio/dramas/${id}/draft/discard`,{draftId:current.draft.id,expectedDraftVersion:current.draft.version}).catch(()=>{});const live=await latest().catch(()=>null);if(live?.drama.status==='published')await api(`/studio/dramas/${id}/archive`,{expectedDramaVersion:live.drama.version,idempotencyKey:randomUUID()}).catch(()=>{});}
 await browser.close();
}
