import {registerPromotionMedia} from './promotion-media.js';
import type {FastifyInstance} from 'fastify';
import {z} from 'zod';
import {mkdir,writeFile,readFile,unlink} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {type Context,exec,one,required,params,id,hash,fail,object,num,str,audit} from '../../core.js';
import {domain} from '../../platform/domain-db.js';
import {requirePermission} from '../../platform/admin-authorization.js';
import {writeSiteLogo,readSiteLogo} from '../../platform/storage.js';
export const SiteLogoInput=z.object({siteId:z.string().regex(/^\d{1,20}$/).optional(),contentType:z.enum(['image/png','image/jpeg','image/webp']),content:z.string().min(4).max(409600)}).strict();
export const SiteLogoResult=z.object({fileUrl:z.string()});
const directory=new URL('../../../var/site-logos/',import.meta.url),run=promisify(execFile),keySchema=z.string().regex(/^[0-9a-f]{64}\.(png|jpg|webp)$/);
export async function registerSiteLogos(app:FastifyInstance,input:Context){
 await registerPromotionMedia(app,input);
 const ctx=domain(input,'identity');
 for(const purpose of ['logo','image'] as const)app.post(purpose==='logo'?'/admin/v1/site-logos':'/admin/v1/site-images',{bodyLimit:420000},async req=>{
  const body=SiteLogoInput.parse(req.body);
  const actor=body.siteId?requirePermission(req,purpose==='logo'?'site.update':'site.config.edit',{kind:'site',siteId:body.siteId}):requirePermission(req,'site.create',{kind:'platform'});
  if(body.siteId)required(await one(ctx.db,'SELECT id FROM site WHERE id=?',[body.siteId]));
  if(!process.env.COS_BASE_URL&&(ctx.config.DEV_ADAPTERS!=='true'||ctx.config.NODE_ENV==='production'))fail(503,'STORAGE_NOT_CONFIGURED','图片存储尚未配置');
  const data=Buffer.from(body.content,'base64');
  if(!data.length||data.length>300*1024||data.toString('base64')!==body.content)fail(400,'LOGO_SIZE_INVALID','图片文件必须不超过300KB');
  const magic=body.contentType==='image/png'?data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):body.contentType==='image/jpeg'?data[0]===255&&data[1]===216&&data[2]===255:data.toString('ascii',0,4)==='RIFF'&&data.toString('ascii',8,12)==='WEBP';
  if(!magic)fail(400,'LOGO_CONTENT_INVALID','文件内容不是声明的图片格式');
  const ext=body.contentType==='image/png'?'png':body.contentType==='image/jpeg'?'jpg':'webp',key=(purpose==='image'?'image-':'')+hash(id())+'.'+ext;
  await mkdir(directory,{recursive:true});const temporary=new URL('.'+key,directory);
  try{
   await writeFile(temporary,data,{flag:'wx'});
   let streams;try{const probe=await run(process.env.FFPROBE_PATH??'ffprobe',['-v','error','-count_frames','-show_streams','-of','json',fileURLToPath(temporary)],{timeout:10000,maxBuffer:1024*1024});streams=z.array(z.record(z.string(),z.unknown())).parse(object(JSON.parse(probe.stdout)).streams);}catch{fail(400,'LOGO_CONTENT_INVALID','无法解码图片');}
   const expected=body.contentType==='image/png'?'png':body.contentType==='image/jpeg'?'mjpeg':'webp';
   if(streams.length!==1||!streams.some(s=>s.codec_name===expected&&(purpose==='logo'?num(s.width)===512&&num(s.height)===512:num(s.width)>=32&&num(s.height)>=32&&num(s.width)<=2048&&num(s.height)<=2048)&&Number(s.nb_read_frames)===1))fail(400,'LOGO_DIMENSIONS_INVALID',purpose==='logo'?'Logo必须为512×512像素的静态图片':'图片宽高须在32至2048像素之间，且为静态图片');
   try{await run(process.env.FFMPEG_PATH??'ffmpeg',['-v','error','-xerror','-i',fileURLToPath(temporary),'-frames:v','1','-f','null','-'],{timeout:10000,maxBuffer:1024*1024});}catch{fail(400,'LOGO_CONTENT_INVALID','图片内容损坏');}
   if(process.env.COS_BASE_URL)await writeSiteLogo(key,data,body.contentType);else await writeFile(new URL(key,directory),data,{flag:'wx'});
   await exec(ctx.db,'INSERT INTO site_logo(object_key,admin_id,site_id,content_type) VALUES(?,?,?,?)',[key,actor.id,body.siteId??null,body.contentType]);
   await audit(ctx.db,actor.id,body.siteId??null,purpose==='logo'?'site.logo.upload':'site.image.upload',key,{size:data.length});
   return {fileUrl:new URL((purpose==='logo'?'/media/site-logos/':'/media/site-images/')+key,ctx.config.PUBLIC_API_URL).toString()};
  }finally{await unlink(temporary).catch(()=>undefined);}
 });
 for(const purpose of ['logo','image'] as const)app.get(purpose==='logo'?'/media/site-logos/:key':'/media/site-images/:key',async(req,reply)=>{
  const key=(purpose==='logo'?keySchema:z.string().regex(/^image-[0-9a-f]{64}\.(png|jpg|webp)$/)).parse(params(req).key),row=required(await one(ctx.db,'SELECT content_type FROM site_logo WHERE object_key=?',[key]));
  let data:Buffer;if(process.env.COS_BASE_URL)data=await readSiteLogo(key);else try{data=await readFile(new URL(key,directory));}catch{fail(404,'LOGO_NOT_FOUND','Logo图片不存在');}
  return reply.header('Cross-Origin-Resource-Policy','cross-origin').header('Cache-Control','public,max-age=31536000,immutable').type(str(row.content_type)).send(data);
 });
}
