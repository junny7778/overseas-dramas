import test from 'node:test';import assert from 'node:assert/strict';
import {isolatedRbacDatabase} from '../../../qa/rbac-harness.js';
import {exec,one,tx,str} from '../src/core.js';
import {prunePromotionMedia,refreshPromotionMediaReferences} from '../src/modules/identity/promotion-media-lifecycle.js';
import {validatePromotionMediaSelection,registerPromotionMedia} from '../src/modules/identity/promotion-media.js';
import {scheduleRecurring} from '../src/jobs.js';
import Fastify from 'fastify';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile,access,readFile,unlink} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';

test('shared library, reference lifecycle, 30-day boundary, retry and concurrent re-use',{skip:process.env.STUDIO_DB_TEST!=='true'},async()=>{
 const {ctx,db,cleanup}=await isolatedRbacDatabase();const app=Fastify();const now=new Date(),day=86400000;
 const key=(n:number)=>'promotion-'+n.toString(16).padStart(64,'0')+'.png';const url=(n:number)=>'https://cdn.test/media/promotion-assets/'+key(n);
 const config=(n:number)=>({A:{backgroundUrl:''},B:{backgroundUrl:url(n),posterUrl:url(n)}});
 const removed:string[]=[];const remove=async(k:string)=>{removed.push(k);};
 const asset=async(n:number,days:number,site=1)=>exec(db,'INSERT INTO site_logo(object_key,admin_id,site_id,content_type,unused_since) VALUES(?,1,?,?,?)',[key(n),site,'image/png',new Date(now.getTime()-days*day)]);
 const link=async(n:number,table='promo_link')=>exec(db,`INSERT INTO ${table}(id,site_id,channel_id,type,status,expires_at,h5_config) VALUES(?,2,1,'h5','inactive','2020-01-01',?)`,[n,JSON.stringify(config(n))]);
 try{
 await asset(1,31);await asset(2,29);await asset(3,30);await asset(4,31);await link(4);await asset(5,31);await link(5,'published_promo_link');await asset(9,31);await exec(db,"INSERT INTO published_promo_link(id,site_id,channel_id,type,h5_config) VALUES(9,2,1,'h5',?)",[JSON.stringify({A:{buttonStyle:'image',buttonImageUrl:url(9)}})]);
 await prunePromotionMedia(ctx,now,remove);assert.deepEqual(removed.sort(),[key(1),key(3)]);assert.ok(await one(db,'SELECT * FROM site_logo WHERE object_key=?',[key(2)]));for(const n of [4,5,9])assert.equal((await one(db,'SELECT unused_since FROM site_logo WHERE object_key=?',[key(n)]))!.unused_since,null);
 await tx(db,async c=>{await exec(c,'DELETE FROM promo_link WHERE id=4');await refreshPromotionMediaReferences(c,config(4));});const start=(await one(db,'SELECT unused_since FROM site_logo WHERE object_key=?',[key(4)]))!.unused_since;assert.ok(start);
 await prunePromotionMedia(ctx,new Date(new Date(str(start)).getTime()+29*day),remove);assert.ok(!removed.includes(key(4)));
 await tx(db,async c=>{await validatePromotionMediaSelection(c,url(4),'image','999');await exec(c,"INSERT INTO promo_link(id,site_id,channel_id,type,status,h5_config) VALUES(4,999,1,'h5','inactive',?)",[JSON.stringify(config(4))]);});assert.equal((await one(db,'SELECT unused_since FROM site_logo WHERE object_key=?',[key(4)]))!.unused_since,null);
 await asset(6,31);await assert.rejects(()=>prunePromotionMedia(ctx,now,async k=>{if(k===key(6))throw Error('storage unavailable');}));assert.ok((await one(db,'SELECT deleting_at FROM site_logo WHERE object_key=?',[key(6)]))!.deleting_at);await assert.rejects(()=>tx(db,c=>validatePromotionMediaSelection(c,url(6),'image')),/失效/);await prunePromotionMedia(ctx,now,remove);assert.ok(removed.includes(key(6)));
 await asset(7,31);let locked!:()=>void,release!:()=>void;const ready=new Promise<void>(r=>locked=r),gate=new Promise<void>(r=>release=r);
 const writer=tx(db,async c=>{await validatePromotionMediaSelection(c,url(7),'image');locked();await gate;await exec(c,"INSERT INTO promo_link(id,site_id,channel_id,type,h5_config) VALUES(7,1,1,'h5',?)",[JSON.stringify(config(7))]);});await ready;const pruning=prunePromotionMedia(ctx,now,remove);release();await writer;await pruning;assert.ok(!removed.includes(key(7)));
 // Any authorized promotion reader can browse assets from every site; missing grants are denied.
 let permitted=true;app.addHook('onRequest',async req=>{req.admin={id:'1',mustChangePassword:false,grants:permitted?[{permissions:['promotion.read','promotion.write'],scope:'sites',siteIds:['999']}]:[]} as typeof req.admin;});await registerPromotionMedia(app,ctx);
 const listing=await app.inject({url:'/admin/v1/promotion-media'});assert.equal(listing.statusCode,200,listing.body);assert.ok(listing.json().items.some((r:{objectKey:string})=>r.objectKey===key(4)));assert.ok(listing.json().items.some((r:{objectKey:string})=>r.objectKey===key(5)));
 const file=new URL('../var/site-logos/'+key(8),import.meta.url);await mkdir(new URL('../var/site-logos/',import.meta.url),{recursive:true});await asset(8,31);await writeFile(file,'temporary QA file');await prunePromotionMedia(ctx,now);await assert.rejects(()=>access(file));assert.equal(await one(db,'SELECT object_key FROM site_logo WHERE object_key=?',[key(8)]),undefined);
 const png=new URL('../var/site-logos/qa-shared-upload.png',import.meta.url);execFileSync('ffmpeg',['-y','-v','error','-f','lavfi','-i','color=c=blue:s=32x32','-frames:v','1',fileURLToPath(png)]);
 const uploaded=await app.inject({method:'POST',url:'/admin/v1/promotion-media',payload:{contentType:'image/png',content:(await readFile(png)).toString('base64')}});assert.equal(uploaded.statusCode,200,uploaded.body);const uploadedKey=new URL(uploaded.json().fileUrl).pathname.split('/').at(-1)!;assert.equal((await one(db,'SELECT site_id FROM site_logo WHERE object_key=?',[uploadedKey]))!.site_id,null);await exec(db,'UPDATE site_logo SET unused_since=? WHERE object_key=?',[new Date(now.getTime()-31*day),uploadedKey]);await prunePromotionMedia(ctx,now);
 permitted=false;assert.equal((await app.inject({url:'/admin/v1/promotion-media'})).statusCode,403);
 await scheduleRecurring(ctx,now);await scheduleRecurring(ctx,now);assert.equal(Number((await one(db,"SELECT COUNT(*) n FROM job WHERE type='promotion.media.prune'"))!.n),1);
 }finally{await unlink(new URL('../var/site-logos/qa-shared-upload.png',import.meta.url)).catch(()=>{});await app.close();await cleanup();}
});
