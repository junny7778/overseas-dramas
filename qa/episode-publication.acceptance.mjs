import {chromium,expect} from '@playwright/test';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {randomUUID,createHash} from 'node:crypto';
import {chromePath} from './runtime.mjs';
import {configuration,resources,closeResources} from '../apps/server/src/core.ts';
import {publishDueEpisodes} from '../apps/server/src/modules/catalog/episode-publication.ts';
const run='qa-episodes-'+Date.now(),checks=[],out='qa/evidence/episode-publication';
const browser=await chromium.launch({executablePath:chromePath(chromium),headless:true});const page=await browser.newPage({viewport:{width:1600,height:1100}});
let rootToken='',token='',dramaId='',site,ctx;
const headers=()=>({Authorization:'Bearer '+token});
async function request(path,body,method=body===undefined?'GET':'POST',extra={}){const r=await page.request.fetch('http://127.0.0.1:3000'+path,{method,headers:{...headers(),...extra},...(body===undefined?{}:{data:body})});return r;}
async function api(path,body,method,extra){const r=await request(path,body,method,extra);if(!r.ok())throw Error(path+' '+r.status()+' '+await r.text());return r.json();}
const latest=()=>api('/admin/v1/studio/dramas/'+dramaId);
async function publishDrama(){const d=await latest();await api(`/admin/v1/studio/dramas/${dramaId}/publish`,{expectedDramaVersion:d.drama.version,expectedContentVersion:d.draft?.contentVersion||d.contentVersion,...(d.draft?{draftId:d.draft.id,expectedDraftVersion:d.draft.version}:{}),idempotencyKey:randomUUID()});}
async function command(no,action,extra={}){const d=await latest(),e=d.episodes.find(e=>e.episodeNo===no);return api(`/admin/v1/studio/dramas/${dramaId}/episodes/${e.id}/publication`,{action,expectedVersion:e.version,...extra});}
async function upload(no,file='EP01-red.mp4'){const d=await latest(),e=d.episodes.find(e=>e.episodeNo===no);const prepared=await api('/admin/v1/media/uploads',{filename:`EP${String(no).padStart(2,'0')}-qa.mp4`,dramaId,episodeNo:no,clientKey:randomUUID(),...(e?{expectedEpisodeVersion:e.version}:{})});const r=await page.request.put(prepared.uploadUrl,{headers:{'Content-Type':'video/mp4'},data:await readFile('qa/fixtures/workbench/'+file)});expect(r.ok(),await r.text()).toBe(true);}
const digest=buffer=>createHash('sha256').update(buffer).digest('hex');
try{
 token=(await api('/admin/v1/auth/login',{username:'admin',password:process.env.QA_ADMIN_PASSWORD||'ChangeMe-local-only-2026'})).token;rootToken=token;
 const list=await api('/admin/v1/studio/dramas?page=1&pageSize=100'),seed=await api('/admin/v1/studio/dramas/'+list.items.find(e=>e.status==='published').id);
 site=await api('/admin/v1/resources/sites',{agent_id:'1',domain:run+'.localhost',appid:'wx-development-'+run,brand_name:run,logo_url:'',status:'active',config:{requirePhone:false}});
 const password='QA-Episodes-'+randomUUID();await api('/admin/v1/resources/admins',{username:run,password,role:'admin',site_ids:[String(site.id)],status:'active'});token=(await api('/admin/v1/auth/login',{username:run,password})).token;
 await api(`/admin/v1/sites/${site.id}/publish`,{version:Number(site.version)});
 const created=await api('/admin/v1/studio/dramas',{idempotencyKey:randomUUID(),title:run,intro:'Owned episode publication fixture',coverUrl:seed.drama.coverUrl,totalEpisodes:5,freeEpisodes:5,freeEpisodeNumbers:[1,2,3,4,5],unitPriceCoin:10,memberAllowed:true,completed:true,licenseUntil:'2030-12-31T00:00:00.000Z',filingNo:run});dramaId=created.drama.id;
 for(let no=1;no<=5;no++)await upload(no);
 let d=await latest();expect(d.episodes.map(e=>e.status)).toEqual(['draft','draft','draft','draft','draft']);expect(d.draft).toBe(null);checks.push('five uploads durably saved unpublished');
 await publishDrama();expect((await latest()).episodes.every(e=>e.status==='draft')).toBe(true);checks.push('whole-drama publication preserves single-episode states');
 let options=await api('/admin/v1/studio/options'),target=options.sites.find(e=>e.id===String(site.id));await api(`/admin/v1/studio/dramas/${dramaId}/distributions`,{targets:[{siteId:target.id,status:'active',expectedSiteVersion:target.version,expectedPublishedVersion:target.publishedVersion}],idempotencyKey:randomUUID()});
 const publicHeaders={Host:site.domain,Referer:`https://servicewechat.com/${site.appid}/1/page-frame.html`};
 const user=await api('/api/v1/auth/login',{code:'dev:'+run},undefined,{...publicHeaders,Authorization:''});
 const publicRead=path=>api(path,undefined,undefined,{...publicHeaders,Authorization:'Bearer '+user.token});
 const publicEpisodes=()=>publicRead(`/api/v1/dramas/${dramaId}/episodes`);
 expect((await publicRead('/api/v1/dramas/'+dramaId)).totalEpisodes).toBe(5);expect((await publicEpisodes()).items).toEqual([]);checks.push('whole drama visible when all episodes unpublished');
 for(let no=1;no<=5;no++)await command(no,'publish');
 await command(4,'archive');d=await latest();const fourth=d.episodes.find(e=>e.episodeNo===4);expect(d.drama.status).toBe('published');expect(d.drama.totalEpisodes).toBe(5);expect((await publicEpisodes()).items.map(e=>e.episodeNo)).toEqual([1,2,3,5]);
 const denied=await request(`/api/v1/episodes/${fourth.id}/access`,undefined,undefined,{...publicHeaders,Authorization:'Bearer '+user.token});expect(denied.status()).toBe(410);checks.push('only episode 4 hidden, total 5 and episode 5 identity preserved; direct playback rejected');
 const mini=await browser.newPage({viewport:{width:390,height:844}});
 try{
  const third=d.episodes.find(e=>e.episodeNo===3);
  await mini.goto('http://127.0.0.1:5175/?'+new URLSearchParams({devPreview:'1',devSite:site.domain,devAppId:site.appid,dramaId,episodeId:third.id}));
  await expect(mini.locator('.player-info')).toContainText('第3集',{timeout:20000});
  await mini.locator('#drama-video video').evaluate(video=>video.pause());
  if(!await mini.locator('.episode-grid').isVisible())await mini.locator('.player-bottom .pill').first().click();
  await expect(mini.locator('.episode-grid').getByText('4',{exact:true})).toHaveCount(0);
  await mini.locator('.episode-grid').getByText('5',{exact:true}).click();
  await expect(mini.locator('.player-info')).toContainText('第5集');
  await expect(mini.locator('.player-info')).toContainText('共5集');
  checks.push('actual miniapp selects episode 5 correctly with episode 4 absent');
 }finally{await mini.close();}

 // Metadata changes must not restore manually archived episodes.
 d=await latest();const draft=await api(`/admin/v1/studio/dramas/${dramaId}/draft`,{expectedDramaVersion:d.drama.version});await api(`/admin/v1/studio/dramas/${dramaId}`,{title:run+'-metadata',expectedVersion:draft.drama.version,draftId:draft.draft.id,expectedDraftVersion:draft.draft.version},'PATCH');await publishDrama();expect((await latest()).episodes.find(e=>e.episodeNo===4).status).toBe('archived');checks.push('metadata publication does not republish archived episode');
 // Replacement remains pending while the original stays playable.
 d=await latest();const fifth=d.episodes.find(e=>e.episodeNo===5);const original=(await(await publicRead(`/api/v1/episodes/${fifth.id}/access`)).playback).url;const before=digest(await(await page.request.get(original)).body());await upload(5,'第03集-blue.mp4');d=await latest();expect(d.episodes.find(e=>e.episodeNo===5).hasPendingVideo).toBe(true);const current=(await publicRead(`/api/v1/episodes/${fifth.id}/access`)).playback.url;expect(digest(await(await page.request.get(current)).body())).toBe(before);await command(5,'publish');const replacement=(await publicRead(`/api/v1/episodes/${fifth.id}/access`)).playback.url;expect(digest(await(await page.request.get(replacement)).body())).not.toBe(before);expect((await latest()).episodes.find(e=>e.episodeNo===5).id).toBe(fifth.id);checks.push('replacement waits for explicit publish and preserves episode identity');
 // Use the actual scheduler handler with local services; only this fixture has due plans.
 const env=parseEnv(await readFile('.env.example','utf8'));env.MYSQL_URL=env.DATABASE_URL.replace(':13306/',':23306/');env.REDIS_URL=env.REDIS_URL.replace(':13379',':16379').replace(':6379',':16379');env.CLICKHOUSE_URL=env.CLICKHOUSE_URL.replace(':13123',':18123').replace(':8123',':18123');ctx=resources(configuration(env));
 await command(4,'schedule',{publishAt:new Date(Date.now()+1200).toISOString()});await command(4,'cancelSchedule');await new Promise(resolve=>setTimeout(resolve,1300));await publishDueEpisodes(ctx);expect((await latest()).episodes.find(e=>e.episodeNo===4).status).toBe('archived');checks.push('cancelled schedule never publishes');
 await command(4,'schedule',{publishAt:new Date(Date.now()+1200).toISOString()});await new Promise(resolve=>setTimeout(resolve,1300));await Promise.all([publishDueEpisodes(ctx),publishDueEpisodes(ctx)]);d=await latest();expect(d.episodes.find(e=>e.episodeNo===4).status).toBe('published');expect(d.episodes.find(e=>e.episodeNo===4).scheduledPublishAt).toBe(null);checks.push('due publication is durable and concurrent execution is idempotent');
 const stale=await request(`/admin/v1/studio/dramas/${dramaId}/episodes/${fourth.id}/publication`,{action:'archive',expectedVersion:fourth.version});expect(stale.status()).toBe(409);checks.push('stale episode action rejected');
 await page.addInitScript(token=>sessionStorage.setItem('drama-admin-token',token),token);await page.goto(`http://127.0.0.1:5174/#/dramas/${dramaId}/detail`);const table=page.getByTestId('episode-management-table');await expect(table).toBeVisible();let row=table.locator('.el-table__body tr').filter({hasText:'第4集'});await row.getByRole('button',{name:'下架',exact:true}).click();await page.getByRole('dialog',{name:'确认下架'}).getByRole('button',{name:'确认下架',exact:true}).click();await expect(row).toContainText('已下架');await row.getByRole('button',{name:'定时上架',exact:true}).click();const dialog=page.getByRole('dialog',{name:'定时上架',exact:true});await expect(dialog).toBeVisible();
 const localTime=new Date(Date.now()+8*3600000+5000).toISOString().slice(0,19).replace('T',' ');
 await dialog.getByPlaceholder('选择未来的上架时间').fill(localTime);await dialog.getByPlaceholder('选择未来的上架时间').press('Enter');
 await dialog.getByRole('button',{name:'确认定时上架',exact:true}).click();await expect(row).toContainText('定时上架');
 await expect.poll(async()=>(await latest()).episodes.find(e=>e.episodeNo===4).status,{timeout:75000,intervals:[1000]}).toBe('published');
 await expect(row).toContainText('已上架',{timeout:10000});checks.push('browser schedules UTC+8 time; actual recurring worker automatically publishes');
 await row.getByRole('button',{name:'下架',exact:true}).click();await page.getByRole('dialog',{name:'确认下架'}).getByRole('button',{name:'确认下架',exact:true}).click();
 await row.getByRole('button',{name:'立即上架',exact:true}).click();await page.getByRole('dialog',{name:'确认上架'}).getByRole('button',{name:'确认上架',exact:true}).click();await expect(row).toContainText('已上架');checks.push('browser manual down/up');
 await page.locator('.studio-heading-actions').getByRole('button',{name:'编辑',exact:true}).click();await expect(page.getByLabel('批量选择剧集视频')).toHaveCount(0);await page.getByRole('button',{name:'退出编辑',exact:true}).click();expect((await latest()).episodes).toHaveLength(5);checks.push('exiting metadata edit preserves uploaded episodes');
 for(let no=1;no<=5;no++)await command(no,'archive');expect((await publicEpisodes()).items).toEqual([]);expect((await publicRead(`/api/v1/dramas/${dramaId}`)).totalEpisodes).toBe(5);checks.push('all episodes offline retains whole-drama detail');
 await mkdir(out,{recursive:true});await page.reload();await expect(page.getByTestId('episode-management-table')).toBeVisible();await expect(page.locator('[data-testid=drama-studio]')).toHaveAttribute('data-page-ready','true');await page.screenshot({animations:'disabled',path:out+'/admin.png',fullPage:true});await writeFile(out+'/report.json',JSON.stringify({result:'PASS',dramaId,siteId:site.id,checks,scope:'Actual local APIs, real generated videos, actual scheduler handler and admin browser. Only own fixture site/drama/admin modified.'},null,2));console.log(JSON.stringify({result:'PASS',checks}));
}catch(cause){console.log(JSON.stringify({completedChecks:checks}));await mkdir(out,{recursive:true});await page.screenshot({path:out+'/failure.png',fullPage:true}).catch(()=>{});throw cause;}
finally{
 if(dramaId&&token){const d=await latest().catch(()=>null);if(d?.draft)await api(`/admin/v1/studio/dramas/${dramaId}/draft/discard`,{draftId:d.draft.id,expectedDraftVersion:d.draft.version}).catch(()=>{});const live=await latest().catch(()=>null);if(live?.drama.status==='published')await api(`/admin/v1/studio/dramas/${dramaId}/archive`,{expectedDramaVersion:live.drama.version,idempotencyKey:randomUUID()}).catch(()=>{});}
 if(ctx)await closeResources(ctx);await browser.close();
}
