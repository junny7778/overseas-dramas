import type {FastifyInstance} from 'fastify';
import {z} from 'zod';
import {mkdir,writeFile,readFile,unlink} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {type Context,type Sql,exec,one,rows,required,params,id,hash,fail,object,num,str,audit,iso} from '../../core.js';
import {domain} from '../../platform/domain-db.js';
import {requirePermission} from '../../platform/admin-authorization.js';
import {writeSiteLogo,readSiteLogo} from '../../platform/storage.js';
export const PromotionMediaInput=z.object({siteId:z.string().regex(/^\d{1,20}$/).optional(),contentType:z.enum(['image/png','image/jpeg','image/webp','video/mp4']),content:z.string().min(4).max(41943040)}).strict();
const directory=new URL('../../../var/site-logos/',import.meta.url),run=promisify(execFile);
export async function validatePromotionMedia(data:Buffer,contentType:string,path:string){
 const video=contentType==='video/mp4';
 if(!data.length||data.length>(video?30:5)*1024*1024)fail(400,'MEDIA_SIZE_INVALID',video?'视频不能超过30MB':'图片不能超过5MB');
 const magic=video?data.toString('ascii',4,8)==='ftyp':contentType==='image/png'?data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):contentType==='image/jpeg'?data[0]===255&&data[1]===216&&data[2]===255:data.toString('ascii',0,4)==='RIFF'&&data.toString('ascii',8,12)==='WEBP';
 if(!magic)fail(400,'MEDIA_CONTENT_INVALID','文件内容不是声明的格式');
 let probe;try{const result=await run(process.env.FFPROBE_PATH??'ffprobe',['-v','error','-show_streams','-show_format','-of','json',path],{timeout:15000,maxBuffer:1024*1024});probe=object(JSON.parse(result.stdout));}catch{fail(400,'MEDIA_CONTENT_INVALID','素材无法解码');}
 const streams=z.array(z.record(z.string(),z.unknown())).parse(probe.streams),visual=streams.filter(s=>s.codec_type==='video'),v=visual[0];
 const expected=contentType==='image/png'?'png':contentType==='image/jpeg'?'mjpeg':'webp';
 if(visual.length!==1||!v||num(v.width)<32||num(v.height)<32||num(v.width)>4096||num(v.height)>4096||(!video&&v.codec_name!==expected))fail(400,'MEDIA_DIMENSIONS_INVALID','素材须为32至4096像素的图片或视频');
 if(video&&(v.codec_name!=='h264'||num(object(probe.format).duration)<=0||num(object(probe.format).duration)>120))fail(400,'MEDIA_VIDEO_INVALID','请上传不超过120秒的H.264 MP4视频');
 try{await run(process.env.FFMPEG_PATH??'ffmpeg',['-v','error','-xerror','-i',path,...(video?[]:['-frames:v','1']),'-f','null','-'],{timeout:60000,maxBuffer:1024*1024});}catch{fail(400,'MEDIA_CONTENT_INVALID','素材内容损坏或无法解码');}
}
export async function validatePromotionMediaSelection(db:Sql,url:string,kind:'image'|'video',_siteId?:string){
 const path=new URL(url,'https://local.invalid').pathname;
 const key=path.startsWith('/media/promotion-assets/')?path.slice('/media/promotion-assets/'.length):null;
 if(key){const asset=await one(db,'SELECT content_type,deleting_at FROM site_logo WHERE object_key=? FOR UPDATE',[key]);if(!asset||asset.deleting_at)fail(400,'PROMOTION_MEDIA_INVALID','素材已失效，请重新选择素材库中的素材');if(kind==='video'?asset.content_type!=='video/mp4':!str(asset.content_type).startsWith('image/'))fail(400,'PROMOTION_MEDIA_TYPE_INVALID','素材类型与背景或封面类型不一致');await exec(db,'UPDATE site_logo SET unused_since=NULL WHERE object_key=?',[key]);}
 else if(kind==='video'?/\.(png|jpe?g|webp)$/i.test(path):/\.mp4$/i.test(path))fail(400,'PROMOTION_MEDIA_TYPE_INVALID','素材类型与背景或封面类型不一致');
}
export function validateButtonImageData(data:Buffer){
 if(data.length<24||!data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||data.readUInt32BE(16)!==654||data.readUInt32BE(20)!==104)fail(400,'BUTTON_IMAGE_INVALID','按钮图片必须为 654 × 104px 的 PNG，支持透明底');
}
export async function validatePromotionButtonImage(db:Sql,url:string){
 const key=new URL(url,'https://local.invalid').pathname.match(/^\/media\/promotion-assets\/(promotion-[0-9a-f]{64}\.png)$/)?.[1];
 if(!key)fail(400,'BUTTON_IMAGE_INVALID','请上传 654 × 104px 的 PNG 按钮图片');
 await validatePromotionMediaSelection(db,url,'image');
 const data=process.env.COS_BASE_URL?await readSiteLogo(key):await readFile(new URL(key,directory));
 validateButtonImageData(data);
}
export function promotionRange(header:string|undefined,size:number):{start:number;end:number}|null{
 if(!header)return null;const match=/^bytes=(\d*)-(\d*)$/.exec(header);if(!match||(!match[1]&&!match[2]))return {start:-1,end:-1};
 const start=match[1]?Number(match[1]):Math.max(0,size-Number(match[2])),end=match[1]?(match[2]?Math.min(Number(match[2]),size-1):size-1):size-1;
 return !Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=size||end<start?{start:-1,end:-1}:{start,end};
}
export async function registerPromotionMedia(app:FastifyInstance,input:Context){
 const ctx=domain(input,'identity');
 app.get('/admin/v1/promotion-media',async req=>{
  const q=z.object({siteId:z.string().regex(/^\d{1,20}$/).optional(),cursor:z.string().regex(/^promotion-[0-9a-f]{64}\.(png|jpg|webp|mp4)$/).optional()}).strict().parse(req.query);
  requirePermission(req,'promotion.read');
  const result=await rows(ctx.db,"SELECT object_key,content_type,created_at FROM site_logo WHERE deleting_at IS NULL AND object_key LIKE 'promotion-%' AND (? IS NULL OR object_key>?) ORDER BY object_key LIMIT 25",[q.cursor??null,q.cursor??null]);
  const page=result.slice(0,24);
  return {items:page.map(row=>({objectKey:str(row.object_key),fileUrl:new URL('/media/promotion-assets/'+str(row.object_key),ctx.config.PUBLIC_API_URL).toString(),contentType:str(row.content_type),createdAt:iso(row.created_at)})),nextCursor:result.length>24?str(page[page.length-1]!.object_key):null};
 });
 app.post('/admin/v1/promotion-media',{bodyLimit:43*1024*1024},async req=>{
  const body=PromotionMediaInput.parse(req.body),actor=requirePermission(req,'promotion.write');
  if(!process.env.COS_BASE_URL&&(ctx.config.DEV_ADAPTERS!=='true'||ctx.config.NODE_ENV==='production'))fail(503,'STORAGE_NOT_CONFIGURED','素材存储尚未配置');
  const data=Buffer.from(body.content,'base64');if(data.toString('base64')!==body.content)fail(400,'MEDIA_CONTENT_INVALID','素材编码无效');
  const ext=body.contentType==='video/mp4'?'mp4':body.contentType==='image/png'?'png':body.contentType==='image/jpeg'?'jpg':'webp',key='promotion-'+hash(id())+'.'+ext;
  await mkdir(directory,{recursive:true});const temporary=new URL('.'+key,directory);
  try{await writeFile(temporary,data,{flag:'wx'});await validatePromotionMedia(data,body.contentType,fileURLToPath(temporary));
   if(process.env.COS_BASE_URL)await writeSiteLogo(key,data,body.contentType);else await writeFile(new URL(key,directory),data,{flag:'wx'});
   await exec(ctx.db,'INSERT INTO site_logo(object_key,admin_id,site_id,content_type) VALUES(?,?,?,?)',[key,actor.id,null,body.contentType]);
   await audit(ctx.db,actor.id,null,'promotion.media.upload',key,{size:data.length});return{fileUrl:new URL('/media/promotion-assets/'+key,ctx.config.PUBLIC_API_URL).toString()};
  }finally{await unlink(temporary).catch(()=>undefined);}
 });
 app.get('/media/promotion-assets/:key',async(req,reply)=>{
  const key=z.string().regex(/^promotion-[0-9a-f]{64}\.(png|jpg|webp|mp4)$/).parse(params(req).key),row=required(await one(ctx.db,'SELECT content_type FROM site_logo WHERE object_key=? AND deleting_at IS NULL',[key]));
  let data:Buffer;if(process.env.COS_BASE_URL)data=await readSiteLogo(key);else try{data=await readFile(new URL(key,directory));}catch{fail(404,'MEDIA_NOT_FOUND','素材不存在');}
  reply.header('Cross-Origin-Resource-Policy','cross-origin').header('Cache-Control','public,max-age=31536000,immutable').header('Accept-Ranges','bytes').type(str(row.content_type));
  const range=promotionRange(req.headers.range,data.length);if(range){if(range.start<0)return reply.code(416).header('Content-Range',`bytes */${data.length}`).send();return reply.code(206).header('Content-Range',`bytes ${range.start}-${range.end}/${data.length}`).send(data.subarray(range.start,range.end+1));}return reply.send(data);
 });
}
