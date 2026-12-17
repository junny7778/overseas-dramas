import {requirePermission,canPermission} from '../../platform/admin-authorization.js';
import { selectVodRenditions } from '../../platform/video-quality.js';
import { EpisodeVideoFilenameSchema, VideoRenditionSchema } from '@drama/contracts';
import { invalidateCatalog } from './cache.js';
import { domain } from '../../platform/domain-db.js';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { writeFile, mkdir, stat, readFile, copyFile, rm } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { type Context, rows, one, exec, tx, id, token, sign, str, num, object, iso, required, fail, params, query, audit } from '../../core.js';
import { vodConfigured, uploadSignature, vodApi } from '../../platform/tencent-vod.js';
const run=promisify(execFile);
export async function runVideoTool(command:string,args:string[],timeout=60000){
 try{return await run(command,args,{timeout,maxBuffer:1024*1024});}
 catch(error){
  if(error instanceof Error){
   const code='code'in error?error.code:undefined;
   if(code==='ENOENT'||code==='EACCES'||code==='ENOEXEC')fail(503,'MEDIA_TOOL_UNAVAILABLE','视频处理工具暂不可用，请联系管理员');
   if(code==='ETIMEDOUT'||code==='ERR_CHILD_PROCESS_STDIO_MAXBUFFER'||('killed'in error&&error.killed===true))fail(503,'MEDIA_PROCESSING_UNAVAILABLE','视频处理服务超时或资源不足，请稍后重试');
   const stderr='stderr'in error&&typeof error.stderr==='string'?error.stderr:'';
   if(typeof code==='number'&&/moov atom not found|invalid data found when processing input|error reading header|error while decoding stream|invalid nal unit size|error splitting the input into nal units|partial file/i.test(stderr))fail(400,'INVALID_VIDEO','视频文件损坏或无法解码，请重新选择完整的视频文件');
  }
  throw error;
 }
}

export async function prepareLocalVideo(source:string,output:string,filename:string){
 EpisodeVideoFilenameSchema.parse(filename);
 const result=await runVideoTool(process.env.FFPROBE_PATH??'ffprobe',['-v','error','-show_format','-show_streams','-of','json',source]);
 const metadata=object(JSON.parse(result.stdout)),format=object(metadata.format);
 const streams=z.array(z.record(z.string(),z.unknown())).parse(metadata.streams),video=streams.find(stream=>stream.codec_type==='video');
 if(!video||!String(format.format_name).split(',').some(name=>['mov','mp4','asf','matroska'].includes(name)))fail(400,'INVALID_VIDEO','文件不是支持的视频格式或不包含视频画面');
 if(/\.mp4$/i.test(filename)&&video.codec_name==='h264'&&streams.filter(stream=>stream.codec_type==='audio').every(stream=>stream.codec_name==='aac'))await copyFile(source,output);
 else await runVideoTool(process.env.FFMPEG_PATH??'ffmpeg',['-y','-i',source,'-map','0:v:0','-map','0:a:0?','-c:v','libx264','-preset','veryfast','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',output],120000);
 return Math.ceil(num(format.duration));
}
const directory=new URL('../../../var/vod/',import.meta.url);
function admin(req:FastifyRequest){return requirePermission(req,'media.upload',{kind:'platform'});}
export async function processVodMetadata(ctx:Context,uploadId:string,fileId:string){ctx=domain(ctx,'catalog');const upload=required(await one(ctx.db,'SELECT * FROM media_upload WHERE id=?',[uploadId]));if(upload.status==='ready'||upload.superseded_at)return;
 if(upload.draft_id)return;
 const result=await vodApi('DescribeMediaInfos',{FileIds:[fileId],Filters:['basicInfo','metaData','transcodeInfo']});const raw=z.array(z.record(z.string(),z.unknown())).parse(result.MediaInfoSet)[0];if(!raw)fail(502,'VOD_FILE_NOT_FOUND','点播文件尚不可查询');const basic=object(raw.BasicInfo);const metadata=object(raw.MetaData);const transcode=object(raw.TranscodeInfo);const definitions=z.record(z.string(),z.number().int().positive()).parse(JSON.parse(process.env.VOD_PROFILE_DEFINITIONS??'{}'));const renditions=selectVodRenditions(transcode.TranscodeSet??[],definitions);
 if(renditions.length!==4){await exec(ctx.db,"UPDATE media_upload SET status='processing',file_id=?,last_error='WAITING_QUALITY_RENDITIONS' WHERE id=?",[fileId,uploadId]);return;}const h264=required(renditions.find(r=>r.quality==='720p'&&r.codec==='h264')).url,h265=required(renditions.find(r=>r.quality==='720p'&&r.codec==='h265')).url;await finalize(ctx,uploadId,{fileId,h264,h265,renditions,cover:z.url().parse(basic.CoverUrl),duration:Math.ceil(num(metadata.Duration))});}

async function finalize(ctx:Context,uploadId:string,media:{fileId:string;h264:string;h265:string|null;renditions?:z.infer<typeof VideoRenditionSchema>[];cover:string;duration:number}){
 ctx=domain(ctx,'catalog');const descriptor=required(await one(ctx.db,'SELECT drama_id FROM media_upload WHERE id=?',[uploadId]));
 await tx(ctx.db,async db=>{
  const live=required(await one(db,'SELECT * FROM drama WHERE id=? FOR UPDATE',[descriptor.drama_id])),upload=required(await one(db,'SELECT * FROM media_upload WHERE id=? FOR UPDATE',[uploadId]));if(upload.status==='ready')return;if(upload.superseded_at)fail(409,'UPLOAD_SUPERSEDED','该上传任务已被替代');
  if(upload.draft_id)fail(409,'DRAFT_UPLOAD_DISABLED','请在独立剧集管理中上传视频');
  const current=await one(db,'SELECT * FROM episode WHERE drama_id=? AND episode_no=? FOR UPDATE',[upload.drama_id,upload.episode_no]);
  if(num(current?.version??0)!==num(upload.expected_episode_version))fail(409,'EPISODE_VERSION_CONFLICT','该集已变化，请刷新后重新上传');
  const mediaId=id();await exec(db,"INSERT INTO media_asset(id,vod_file_id,h264_url_path,h265_url_path,renditions,cover_path,duration_sec,status) VALUES(?,?,?,?,?,?,?,'ready')",[mediaId,media.fileId,media.h264,media.h265,media.renditions?JSON.stringify(media.renditions):null,media.cover,media.duration]);
  if(current){
   await exec(db,'UPDATE episode SET pending_media_asset_id=?,scheduled_publish_at=NULL,scheduled_media_asset_id=NULL,version=version+1 WHERE id=?',[mediaId,current.id]);
  }else{
   await exec(db,"INSERT INTO episode(id,drama_id,episode_no,media_asset_id,duration_sec,status) VALUES(?,?,?,?,?,'draft')",[id(),live.id,upload.episode_no,mediaId,media.duration]);
  }
  await invalidateCatalog(db);
  await exec(db,"UPDATE media_upload SET status='ready',media_asset_id=?,file_id=?,last_error=NULL WHERE id=?",[mediaId,media.fileId,uploadId]);await audit(db,str(upload.admin_id),null,'media.upload.ready',uploadId,{mediaId,dramaId:str(live.id),episodeNo:num(upload.episode_no),draftId:upload.draft_id?str(upload.draft_id):null});
 });
}

export async function pollVodEvents(ctx:Context){ctx=domain(ctx,'catalog');if(!vodConfigured())return;const result=await vodApi('PullEvents');const events=z.array(z.record(z.string(),z.unknown())).parse(result.EventSet??[]);for(const event of events){const handle=z.string().parse(event.EventHandle);let fileId:string|undefined;let context:string|undefined;if(event.EventType==='NewFileUpload'){const payload=object(event.FileUploadEvent);fileId=z.string().parse(payload.FileId);context=typeof payload.SourceContext==='string'?payload.SourceContext:undefined;}else if(event.EventType==='ProcedureStateChanged'){const payload=object(event.ProcedureStateChangeEvent);fileId=z.string().parse(payload.FileId);context=typeof payload.SessionContext==='string'?payload.SessionContext:undefined;}let upload=context?await one(ctx.db,'SELECT id FROM media_upload WHERE context_token=?',[context]):undefined;if(!upload&&fileId)upload=await one(ctx.db,'SELECT id FROM media_upload WHERE file_id=?',[fileId]);if(upload&&fileId)await processVodMetadata(ctx,str(upload.id),fileId);await vodApi('ConfirmEvents',{EventHandles:[handle]});}for(const pending of await rows(ctx.db,"SELECT id,file_id FROM media_upload WHERE status='processing' AND provider='tencent-vod' AND file_id IS NOT NULL ORDER BY created_at,id LIMIT 20")){await processVodMetadata(ctx,str(pending.id),str(pending.file_id));}return events.length;}
export async function discardPendingUpload(input:Context,uploadId:string,adminId:string){
 const ctx=domain(input,'catalog'),descriptor=required(await one(ctx.db,'SELECT drama_id FROM media_upload WHERE id=?',[uploadId]));
 return tx(ctx.db,async db=>{
  await one(db,'SELECT id FROM drama WHERE id=? FOR UPDATE',[descriptor.drama_id]);
  const upload=required(await one(db,'SELECT * FROM media_upload WHERE id=? FOR UPDATE',[uploadId]));
  if(str(upload.admin_id)!==adminId)fail(403,'FORBIDDEN','不能清理其他操作员的上传任务');
  if(upload.status!=='pending'||upload.file_id)return {status:str(upload.status)};
  await exec(db,"UPDATE media_upload SET status='superseded',superseded_at=UTC_TIMESTAMP(3),last_error='上传中断，已自动清理' WHERE id=?",[uploadId]);
  await audit(db,adminId,null,'media.upload.discard',uploadId,{dramaId:str(upload.drama_id)});
  return {status:'superseded'};
 });
}
export async function registerMedia(app:FastifyInstance,ctx:Context){ctx=domain(ctx,'catalog');
 app.post('/admin/v1/media/uploads',async req=>{
 const a=admin(req),body=z.object({filename:EpisodeVideoFilenameSchema,dramaId:z.string().regex(/^\d+$/),episodeNo:z.number().int().positive().max(10000),clientKey:z.string().min(8).max(100).optional(),expectedEpisodeVersion:z.number().int().min(0).optional()}).strict().parse(req.body);
 const upload=await tx(ctx.db,async db=>{
  const drama=required(await one(db,'SELECT * FROM drama WHERE id=? FOR UPDATE',[body.dramaId]));
  const same=(previous:Record<string,unknown>)=>str(previous.drama_id)===body.dramaId&&num(previous.episode_no)===body.episodeNo&&previous.filename===body.filename&&!previous.draft_id;
  if(body.clientKey){const previous=await one(db,'SELECT * FROM media_upload WHERE admin_id=? AND client_key=?',[a.id,body.clientKey]);if(previous){if(!same(previous))fail(409,'IDEMPOTENCY_CONFLICT','上传编号已用于不同文件或草稿');return previous;}}
  if(body.episodeNo>num(drama.total_episodes))fail(400,'EPISODE_NUMBER_INVALID','集数超过标称总集数');
  const episode=await one(db,'SELECT version FROM episode WHERE drama_id=? AND episode_no=?',[body.dramaId,body.episodeNo]);const expected=num(episode?.version??0);if(episode&&body.expectedEpisodeVersion===undefined)fail(409,'EPISODE_REPLACE_CONFIRM_REQUIRED','该集已有视频，请明确确认替换并提交当前集版本');if(body.expectedEpisodeVersion!==undefined&&body.expectedEpisodeVersion!==expected)fail(409,'EPISODE_VERSION_CONFLICT','剧集版本已变化');
  const uploadId=id(),context=token(),provider=vodConfigured()?'tencent-vod':ctx.config.DEV_ADAPTERS==='true'?'local':fail(503,'VOD_NOT_CONFIGURED','云点播尚未配置');await exec(db,'INSERT INTO media_upload(id,admin_id,drama_id,episode_no,filename,provider,context_token,client_key,expected_episode_version,draft_id) VALUES(?,?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE id=media_upload.id',[uploadId,a.id,body.dramaId,body.episodeNo,body.filename,provider,context,body.clientKey??null,expected,null]);const inserted=body.clientKey?required(await one(db,'SELECT * FROM media_upload WHERE admin_id=? AND client_key=?',[a.id,body.clientKey])):required(await one(db,'SELECT * FROM media_upload WHERE id=?',[uploadId]));if(!same(inserted))fail(409,'IDEMPOTENCY_CONFLICT','上传编号已用于不同文件或草稿');if(str(inserted.id)!==uploadId)return inserted;
  await exec(db,"UPDATE media_upload SET status='superseded',superseded_at=UTC_TIMESTAMP(3),last_error='该集已有新上传任务' WHERE drama_id=? AND episode_no=? AND draft_id<=>? AND id<>? AND status IN ('pending','processing')",[body.dramaId,body.episodeNo,null,uploadId]);return inserted;
 });
 const uploadId=str(upload.id);if(upload.provider==='tencent-vod')return {uploadId,method:'vod_web',...uploadSignature(str(upload.context_token))};const expires=Math.floor(Date.now()/1000)+900,url=new URL(`/dev/vod/uploads/${uploadId}`,ctx.config.PUBLIC_API_URL);url.searchParams.set('expires',String(expires));url.searchParams.set('signature',sign(ctx.config.CDN_SIGNING_KEY,`${uploadId}|${expires}|upload`));return {uploadId,method:'local_put',uploadUrl:url.toString(),expiresAt:new Date(expires*1000).toISOString()};
 });
 app.get('/admin/v1/media/uploads/:id',async req=>{const a=admin(req);const r=required(await one(ctx.db,'SELECT * FROM media_upload WHERE id=?',[params(req).id]));if(!canPermission(req,'media.manage',{kind:'platform'})&&str(r.admin_id)!==a.id)fail(403,'FORBIDDEN','不能查看其他操作员上传任务');const media=r.media_asset_id?await one(ctx.db,'SELECT cover_path,duration_sec FROM media_asset WHERE id=?',[r.media_asset_id]):undefined;return {id:str(r.id),status:r.status,mediaAssetId:r.media_asset_id?str(r.media_asset_id):null,error:r.last_error,dramaId:str(r.drama_id),episodeNo:num(r.episode_no),coverUrl:media?.cover_path?str(media.cover_path):null,durationSec:media?num(media.duration_sec):null};});
 app.post('/admin/v1/media/uploads/:id/discard-pending',async req=>{const a=admin(req);z.object({}).strict().parse(req.body);return discardPendingUpload(ctx,z.string().regex(/^\d+$/).parse(params(req).id),a.id);});
 app.post('/admin/v1/media/uploads/:id/complete',async req=>{const a=admin(req);const b=z.object({fileId:z.string().min(1)}).strict().parse(req.body);const upload=required(await one(ctx.db,'SELECT * FROM media_upload WHERE id=?',[params(req).id]));if(!canPermission(req,'media.manage',{kind:'platform'})&&str(upload.admin_id)!==a.id)fail(403,'FORBIDDEN','不能完成其他操作员上传任务');if(upload.provider!=='tencent-vod')fail(400,'UPLOAD_PROVIDER_MISMATCH','该上传任务由本地接收完成');await processVodMetadata(ctx,str(upload.id),b.fileId);return {ok:true};});
 if(ctx.config.DEV_ADAPTERS==='true'&&ctx.config.NODE_ENV!=='production')await app.register(async child=>{
 child.addContentTypeParser(['video/mp4','application/octet-stream'],{parseAs:'buffer',bodyLimit:120*1024*1024},(_req,body,done)=>done(null,body));
 child.put('/dev/vod/uploads/:id',{bodyLimit:120*1024*1024},async req=>{const uploadId=z.string().regex(/^\d+$/).parse(params(req).id);const q=query(req),expires=z.coerce.number().int().parse(q.expires);if(expires<Date.now()/1000||q.signature!==sign(ctx.config.CDN_SIGNING_KEY,`${uploadId}|${expires}|upload`))fail(403,'UPLOAD_SIGNATURE_INVALID','视频上传签名无效');const upload=required(await one(ctx.db,'SELECT * FROM media_upload WHERE id=?',[uploadId]));if(upload.status==='ready')return {ok:true};if(upload.superseded_at)fail(409,'UPLOAD_SUPERSEDED','该上传任务已被替代');if(!Buffer.isBuffer(req.body)||req.body.length<12)fail(400,'INVALID_VIDEO','视频文件为空或不完整');const lockKey=`vod:upload:${uploadId}`,lockValue=token();if(!await ctx.redis.set(lockKey,lockValue,{NX:true,PX:180000}))fail(409,'UPLOAD_IN_PROGRESS','该上传正在处理中，请先查询状态');try{await mkdir(directory,{recursive:true});const source=new URL(`${uploadId}.source`,directory),file=new URL(`${uploadId}.mp4`,directory);await writeFile(source,req.body);const changed=await exec(ctx.db,"UPDATE media_upload SET status='processing' WHERE id=? AND status IN ('pending','failed') AND superseded_at IS NULL",[uploadId]);if(!changed)fail(409,'UPLOAD_SUPERSEDED','上传任务已关闭或正在处理');try{const duration=await prepareLocalVideo(fileURLToPath(source),fileURLToPath(file),str(upload.filename));const cover=new URL(`${uploadId}.jpg`,directory);await runVideoTool(process.env.FFMPEG_PATH??'ffmpeg',['-y','-i',fileURLToPath(file),'-frames:v','1','-vf','scale=360:-2',fileURLToPath(cover)]);const base=ctx.config.PUBLIC_API_URL;await finalize(ctx,uploadId,{fileId:`dev:${uploadId}`,h264:`${base}/media/vod/${uploadId}.mp4`,h265:null,cover:`${base}/media/vod/${uploadId}.jpg`,duration});return {ok:true};}catch(error){await exec(ctx.db,"UPDATE media_upload SET status='failed',last_error=? WHERE id=? AND superseded_at IS NULL",[error instanceof Error?error.message:'视频处理失败',uploadId]);throw error;}finally{await rm(source,{force:true});}}finally{await ctx.redis.eval("if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) else return 0 end",{keys:[lockKey],arguments:[lockValue]});}});
 child.get('/media/vod/:file',async(req,reply)=>{const filename=z.string().regex(/^\d+\.(mp4|jpg)$/).parse(params(req).file);const q=query(req);if(filename.endsWith('.mp4')){const expires=z.coerce.number().int().parse(q.expires);if(expires<Date.now()/1000||q.sign!==sign(ctx.config.CDN_SIGNING_KEY,`/media/vod/${filename}|${q.uid??''}|${expires}`))fail(403,'VIDEO_SIGNATURE_INVALID','视频地址签名无效或已过期');}const file=new URL(filename,directory);let info;try{info=await stat(file);}catch{return fail(404,'MEDIA_NOT_FOUND','媒资文件不存在');}const range=req.headers.range;reply.header('Cross-Origin-Resource-Policy','cross-origin').type(filename.endsWith('.mp4')?'video/mp4':'image/jpeg').header('Accept-Ranges','bytes');if(range){const match=/^bytes=(\d+)-(\d*)$/.exec(range);if(!match)return reply.code(416).send();const start=Number(match[1]),end=match[2]?Math.min(Number(match[2]),info.size-1):info.size-1;if(start>end||start>=info.size)return reply.code(416).header('Content-Range',`bytes */${info.size}`).send();return reply.code(206).header('Content-Range',`bytes ${start}-${end}/${info.size}`).header('Content-Length',end-start+1).send(createReadStream(file,{start,end}));}return reply.header('Content-Length',info.size).send(createReadStream(file));});});
}
