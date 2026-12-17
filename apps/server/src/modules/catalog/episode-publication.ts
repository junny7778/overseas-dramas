import {z} from 'zod';
import {type Context,type Row,type Sql,one,rows,exec,tx,str,num,required,fail,audit} from '../../core.js';
import {domain} from '../../platform/domain-db.js';
import {EpisodePublicationCommand,EpisodeUploadSettings} from '../../platform/studio-contract.js';
import {freeEpisodeNumbers} from '../../platform/episode-pricing.js';
import {invalidateCatalog} from './cache.js';

type Command=z.infer<typeof EpisodePublicationCommand>;
async function publish(db:Sql,episode:Row,mediaId:string,adminId:string){
 const media=required(await one(db,'SELECT * FROM media_asset WHERE id=?',[mediaId]));
 if(media.status!=='ready'||!media.h264_url_path||num(media.duration_sec)<=0)fail(409,'MEDIA_NOT_READY','视频尚未处理完成，暂不能上架');
 await exec(db,"UPDATE episode SET media_asset_id=?,duration_sec=?,pending_media_asset_id=NULL,status='published',scheduled_publish_at=NULL,scheduled_media_asset_id=NULL,version=version+1 WHERE id=?",[mediaId,media.duration_sec,episode.id]);
 await invalidateCatalog(db);await audit(db,adminId,null,'episode.publish',str(episode.id),{episodeNo:num(episode.episode_no)});
}
export async function changeEpisodePublication(input:Context,dramaId:string,episodeId:string,adminId:string,command:Command){
 const ctx=domain(input,'catalog');
 await tx(ctx.db,async db=>{
  required(await one(db,'SELECT id FROM drama WHERE id=? FOR UPDATE',[dramaId]));
  const episode=required(await one(db,'SELECT * FROM episode WHERE id=? AND drama_id=? FOR UPDATE',[episodeId,dramaId]));
  if(num(episode.version)!==command.expectedVersion)fail(409,'EPISODE_VERSION_CONFLICT','该集已发生变化，请刷新后重试');
  switch(command.action){
   case 'publish':await publish(db,episode,str(episode.pending_media_asset_id??episode.media_asset_id),adminId);break;
   case 'archive':
    await exec(db,"UPDATE episode SET status='archived',scheduled_publish_at=NULL,scheduled_media_asset_id=NULL,version=version+1 WHERE id=?",[episodeId]);
    await invalidateCatalog(db);await audit(db,adminId,null,'episode.archive',episodeId,{});break;
   case 'schedule':{
    const at=new Date(command.publishAt);if(at.getTime()<=Date.now())fail(400,'SCHEDULE_TIME_INVALID','请选择未来的上架时间');
    if(episode.status==='published'&&!episode.pending_media_asset_id)fail(409,'EPISODE_ALREADY_PUBLISHED','该集已上架，且没有待发布新版');
    const mediaId=str(episode.pending_media_asset_id??episode.media_asset_id),media=required(await one(db,'SELECT status,h264_url_path,duration_sec FROM media_asset WHERE id=?',[mediaId]));
    if(media.status!=='ready'||!media.h264_url_path||num(media.duration_sec)<=0)fail(409,'MEDIA_NOT_READY','视频尚未处理完成，暂不能定时上架');
    await exec(db,'UPDATE episode SET scheduled_publish_at=?,scheduled_media_asset_id=?,version=version+1 WHERE id=?',[at,mediaId,episodeId]);
    await audit(db,adminId,null,'episode.schedule',episodeId,{publishAt:command.publishAt});break;
   }
   case 'cancelSchedule':
    await exec(db,'UPDATE episode SET scheduled_publish_at=NULL,scheduled_media_asset_id=NULL,version=version+1 WHERE id=?',[episodeId]);
    await audit(db,adminId,null,'episode.schedule.cancel',episodeId,{});break;
   default:{const exhaustive:never=command;return exhaustive;}
  }
 });
}
export async function publishDueEpisodes(input:Context){
 const ctx=domain(input,'catalog');
 const due=await rows(ctx.db,'SELECT id,drama_id FROM episode WHERE scheduled_publish_at<=UTC_TIMESTAMP(3) ORDER BY scheduled_publish_at,id LIMIT 100');
 for(const item of due)await tx(ctx.db,async db=>{
  required(await one(db,'SELECT id FROM drama WHERE id=? FOR UPDATE',[item.drama_id]));
  const episode=required(await one(db,'SELECT *,scheduled_publish_at<=UTC_TIMESTAMP(3) due FROM episode WHERE id=? FOR UPDATE',[item.id]));
  if(!episode.due||!episode.scheduled_media_asset_id)return;
  await publish(db,episode,str(episode.scheduled_media_asset_id),'0');
 });
 return due.length;
}
export async function saveEpisodeUploadSettings(input:Context,dramaId:string,adminId:string,settings:z.infer<typeof EpisodeUploadSettings>){
 const ctx=domain(input,'catalog');
 await tx(ctx.db,async db=>{
  const drama=required(await one(db,'SELECT * FROM drama WHERE id=? FOR UPDATE',[dramaId]));
  if(num(drama.version)!==settings.expectedVersion)fail(409,'VERSION_CONFLICT','短剧资料已变化，请刷新后重试');
  if(await one(db,'SELECT id FROM studio_drama_draft WHERE drama_id=?',[dramaId]))fail(409,'EDIT_DRAFT_ACTIVE','请先退出资料编辑，再管理剧集');
  const total=Math.max(num(drama.total_episodes),settings.totalEpisodes);
  if(settings.episodes.some(e=>e.episodeNo>total))fail(400,'EPISODE_NUMBER_INVALID','集号超过总集数');
  const free=new Set(freeEpisodeNumbers(drama));for(const item of settings.episodes){if(item.isFree)free.add(item.episodeNo);else free.delete(item.episodeNo);}
  const numbers=[...free].sort((a,b)=>a-b);
  await exec(db,'UPDATE drama SET total_episodes=?,free_episode_numbers=?,free_episodes=?,version=version+1 WHERE id=?',[total,JSON.stringify(numbers),numbers.length,dramaId]);
  await invalidateCatalog(db);await audit(db,adminId,null,'episode.settings',dramaId,{totalEpisodes:total});
 });
}
