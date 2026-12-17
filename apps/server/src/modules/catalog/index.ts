import {episodeIsFree} from '../../platform/episode-pricing.js';
import { publishedPromotionLink } from '../identity/index.js';
import { cachedCatalogRows, catalogCacheToken } from './cache.js';
import { readRows } from '../../platform/read-replica.js';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { DramaSchema, EpisodeSchema, type Drama } from '@drama/contracts';
import { type Context, type Row, type Site, rows, one, str, num, bool, json, required, params, query, fail, sign } from '../../core.js';
import { domain } from '../../platform/domain-db.js';
import { publishedCatalogConfiguration } from '../identity/index.js';
const globalVisible="TRIM(d.filing_no)<>'' AND d.status='published' AND d.license_until>UTC_TIMESTAMP()";
export function dramaDTO(row:Row):Drama{return DramaSchema.parse({id:str(row.id),title:row.title,coverUrl:row.cover_url,intro:row.intro,totalEpisodes:num(row.total_episodes),availableEpisodes:num(row.available_episodes??row.total_episodes),completed:bool(row.completed),freeEpisodes:num(row.free_episodes),unitPriceCoin:num(row.price_override??row.unit_price_coin),memberAllowed:bool(row.member_allowed),tags:json(row.tags),actors:json(row.actors),status:row.status});}
const actualCount="(SELECT COUNT(*) FROM episode ec JOIN media_asset mc ON mc.id=ec.media_asset_id WHERE ec.drama_id=d.id AND ec.status='published' AND mc.status='ready')";
function enabled(pool:Awaited<ReturnType<typeof publishedCatalogConfiguration>>['pool']){return pool.filter(p=>p.status==='active'&&(!p.startsAt||Date.parse(p.startsAt)<=Date.now())&&(!p.endsAt||Date.parse(p.endsAt)>Date.now()));}
async function visibleDramas(ctx:Context,siteId:string,q=''){ctx=domain(ctx,'catalog');const configuration=await publishedCatalogConfiguration(ctx,siteId);const pool=enabled(configuration.pool);if(!pool.length)return {configuration,items:[]};const result=await cachedCatalogRows(ctx,siteId,`list:${q}:${pool.map(p=>p.dramaId).sort().join(',')}`,primary=>readRows(ctx,'catalog',`SELECT d.*,${actualCount} available_episodes FROM drama d WHERE d.id IN (${pool.map(()=>'?').join(',')}) AND ${globalVisible} AND (d.title LIKE ? OR JSON_SEARCH(d.actors,'one',?,NULL,'$[*]') IS NOT NULL)`,[...pool.map(p=>p.dramaId),`%${q}%`,`%${q}%`],primary));const items=result.filter(row=>pool.some(p=>p.dramaId===str(row.id))&&Date.parse(str(row.license_until))>Date.now()).map((row):{row:Row;weight:number}=>{const entry=required(pool.find(p=>p.dramaId===str(row.id)));return {row:{...row,price_override:entry.priceOverride},weight:entry.weight};}).sort((a,b)=>b.weight-a.weight||(BigInt(str(a.row.id))<BigInt(str(b.row.id))?-1:1));return {configuration,items};}
export async function discover(ctx:Context,siteId:string,q='',cursor?:string){const search=z.string().max(120).parse(q);let after:{weight:number;id:string}|null=null;if(cursor){try{after=z.object({weight:z.number().int(),id:z.string().regex(/^\d+$/)}).parse(JSON.parse(Buffer.from(cursor,'base64url').toString()));}catch{fail(400,'CURSOR_INVALID','分页游标无效');}}const result=(await visibleDramas(ctx,siteId,search)).items.filter(item=>!after||item.weight<after.weight||(item.weight===after.weight&&BigInt(str(item.row.id))>BigInt(after.id)));const items=result.slice(0,20),last=items.at(-1);return {items:items.map(item=>dramaDTO(item.row)),nextCursor:result.length>20&&last?Buffer.from(JSON.stringify({weight:last.weight,id:str(last.row.id)})).toString('base64url'):null};}
export async function getDrama(ctx:Context,siteId:string,id:string,personId?:string,eventual=false):Promise<Drama>{ctx=domain(ctx,'catalog');const config=await publishedCatalogConfiguration(ctx,siteId);const entry=enabled(config.pool).find(p=>p.dramaId===id);const visible=entry||personId&&ctx.queries.dramaAccessible&&await ctx.queries.dramaAccessible(personId,id);if(!visible)fail(404,'DRAMA_UNAVAILABLE','该剧暂时不可观看');const load=(primary=!eventual)=>readRows(ctx,'catalog',`SELECT d.*,${actualCount} available_episodes FROM drama d WHERE d.id=? AND ${globalVisible}`,[id],primary);const row=(await(eventual?cachedCatalogRows(ctx,siteId,`drama:${id}`,load):load()))[0];if(!row||Date.parse(str(row.license_until))<=Date.now())fail(404,'DRAMA_UNAVAILABLE','该剧暂时不可观看');return dramaDTO({...row,price_override:entry?.priceOverride??null});}
export async function episodeForAccess(ctx:Context,site:Site,episodeId:string):Promise<Row>{ctx=domain(ctx,'catalog');const row=required(await one(ctx.db,"SELECT e.*,d.free_episode_numbers,d.free_episodes,d.unit_price_coin,d.member_allowed,d.status drama_status,d.license_until,d.filing_no,m.h264_url_path,m.h265_url_path,m.renditions,m.status media_status FROM episode e JOIN drama d ON d.id=e.drama_id JOIN media_asset m ON m.id=e.media_asset_id WHERE e.id=?",[episodeId]),'EPISODE_UNAVAILABLE');if(!str(row.filing_no??'').trim()||row.status!=='published'||row.drama_status!=='published'||row.media_status!=='ready'||!row.license_until||Date.parse(str(row.license_until))<Date.now())fail(410,'EPISODE_UNAVAILABLE','该集暂时不可观看');const config=await publishedCatalogConfiguration(ctx,site.id),entry=enabled(config.pool).find(p=>p.dramaId===str(row.drama_id));return {...row,site_status:entry?.status??'inactive',price_override:entry?.priceOverride??null,starts_at:entry?.startsAt??null,ends_at:entry?.endsAt??null};}
export {playback} from './playback.js';
export async function siteRecommendations(ctx:Context,siteId:string){
 const {configuration,items}=await visibleDramas(ctx,siteId);
 const eligible=new Set(configuration.pool.filter(item=>item.recommendEnabled).map(item=>item.dramaId));
 const available=items.filter(item=>eligible.has(str(item.row.id)));
 const byId=new Map(available.map(item=>[str(item.row.id),dramaDTO(item.row)]));
 const manual=configuration.home.filter(item=>item.status==='active'&&item.dramaId&&byId.has(item.dramaId));
 const banners=manual.filter(item=>item.kind==='banner').map(item=>({id:item.id,dramaId:required(item.dramaId),imageUrl:item.imageUrl||required(byId.get(required(item.dramaId))).coverUrl,title:required(byId.get(required(item.dramaId))).title}));
 async function ranked(kind:'must'|'hot'|'new'){
  const allowed=new Map(available.filter(item=>kind!=='new'||item.row.published_at&&Date.parse(str(item.row.published_at))>=Date.now()-30*86400000).map(item=>[str(item.row.id),required(byId.get(str(item.row.id)))]));
  const configured=manual.filter(item=>item.kind===kind).map(item=>required(item.dramaId));
  const selected=new Set(configured);
  const automatic=kind==='must'?[]:z.array(z.string()).parse(JSON.parse(await ctx.redis.get(`rank:${kind}:${siteId}`)??'[]'));
  const ids=[...new Set([...configured,...automatic,...(kind==='must'?[]:available.map(item=>str(item.row.id)))])];
  return ids.flatMap(id=>{const drama=allowed.get(id);return drama?[{drama,source:selected.has(id)?'manual' as const:'automatic' as const}]:[]}).slice(0,50);
 }
 const [must,hot,newest]=await Promise.all([ranked('must'),ranked('hot'),ranked('new')]);
 const ranks={must,hot,new:newest};
 const feed=[...new Set([...banners.map(item=>item.dramaId),...[...must,...hot,...newest].map(item=>item.drama.id)])].map(id=>required(byId.get(id)));
 return {banners,ranks,feed,candidates:[...byId.values()]};
}
export async function rank(ctx:Context,siteId:string,kind:'must'|'hot'|'new'){return (await siteRecommendations(ctx,siteId)).ranks[kind].map(item=>item.drama);}
export async function registerCatalog(app:FastifyInstance,ctx:Context){ctx=domain(ctx,'catalog');
 app.get('/api/v1/entry/preview',async req=>{
  const query=z.object({promoLinkId:z.string().max(200).optional(),dramaId:z.string().max(200).optional(),episodeId:z.string().max(200).optional()}).parse(req.query);
  const promotion=query.promoLinkId?await publishedPromotionLink(ctx,req.site.id,query.promoLinkId):null;
  if(query.promoLinkId&&(!promotion||promotion.type==='h5'||!promotion.drama_id))fail(404,'PROMOTION_UNAVAILABLE','该入口没有可预览的指定短剧');
  const dramaId=promotion?str(promotion.drama_id):required(query.dramaId);
  const episodeId=promotion?str(promotion.episode_id):query.episodeId;
  const drama=await getDrama(ctx,req.site.id,dramaId);
  const episodes=(await rows(ctx.db,"SELECT e.id,e.drama_id,e.episode_no,e.duration_sec,e.status FROM episode e JOIN media_asset m ON m.id=e.media_asset_id WHERE e.drama_id=? AND e.status='published' AND m.status='ready' ORDER BY e.episode_no",[dramaId])).map(row=>({id:str(row.id),dramaId:str(row.drama_id),episodeNo:num(row.episode_no),durationSec:num(row.duration_sec),status:str(row.status)}));
  const selected=episodeId?episodes.find(episode=>episode.id===episodeId):episodes[0];
  if(!selected)fail(404,'EPISODE_UNAVAILABLE','起始集暂不可观看');
  return {drama,episodes,episodeId:selected.id};
 });
 app.get('/api/v1/dramas',req=>{const q=query(req);return discover(ctx,req.site.id,q.q,q.cursor);});
 app.get('/api/v1/dramas/:id',req=>getDrama(ctx,req.site.id,required(params(req).id),req.principal?.personId,true));
 app.get('/api/v1/dramas/:id/episodes',async req=>{const dramaId=required(params(req).id),drama=await getDrama(ctx,req.site.id,dramaId,req.principal?.personId,true);const data=await cachedCatalogRows(ctx,req.site.id,`episodes:${dramaId}`,primary=>readRows(ctx,'catalog',"SELECT e.id,e.drama_id,e.episode_no,e.duration_sec,e.status,d.free_episode_numbers,d.free_episodes FROM episode e JOIN drama d ON d.id=e.drama_id JOIN media_asset m ON m.id=e.media_asset_id WHERE e.drama_id=? AND e.status='published' AND m.status='ready' ORDER BY e.episode_no",[dramaId],primary));const ids=data.map(row=>str(row.id)),pid=req.principal?.personId;const assets=pid&&ctx.queries.episodeAssets?await ctx.queries.episodeAssets(pid,ids):{purchasedIds:[],member:false};const watched=new Set(pid&&ctx.queries.episodeWatched?await ctx.queries.episodeWatched(pid,ids):[]),purchased=new Set(assets.purchasedIds);return {items:data.map(row=>({...EpisodeSchema.parse({id:str(row.id),dramaId:str(row.drama_id),episodeNo:num(row.episode_no),durationSec:num(row.duration_sec),status:row.status,access:episodeIsFree(row,num(row.episode_no))?'free':purchased.has(str(row.id))?'purchased':assets.member&&drama.memberAllowed?'member':'locked',price:drama.unitPriceCoin}),watched:watched.has(str(row.id))}))};});
 app.get('/api/v1/ranks/:kind',async req=>({items:await rank(ctx,req.site.id,z.enum(['must','hot','new']).parse(params(req).kind))}));
 app.get('/api/v1/feed',async req=>({items:(await siteRecommendations(ctx,req.site.id)).feed}));
 const memory=new Map<string,{until:number;data:unknown}>(),inflight=new Map<string,Promise<unknown>>();app.get('/api/v1/home',async req=>{const key=`home:${req.site.id}:${req.site.version}:${await catalogCacheToken(ctx,req.site.id)}`,cached=memory.get(key);if(cached&&cached.until>Date.now())return cached.data;const existing=inflight.get(key);if(existing)return existing;const load=(async()=>{const raw=await ctx.redis.get(key);if(raw){const result:unknown=JSON.parse(raw);memory.set(key,{until:Date.now()+5000,data:result});return result;}const recommendations=await siteRecommendations(ctx,req.site.id);const data={banners:recommendations.banners,ranks:{must:recommendations.ranks.must.map(item=>item.drama),hot:recommendations.ranks.hot.map(item=>item.drama),new:recommendations.ranks.new.map(item=>item.drama)},dramas:await discover(ctx,req.site.id),welfare:{enabled:req.site.config.welfareEnabled!==false}};await ctx.redis.set(key,JSON.stringify(data),{EX:60});memory.set(key,{until:Date.now()+5000,data});return data;})();inflight.set(key,load);try{return await load;}finally{inflight.delete(key);}});
}
export { registerMedia, pollVodEvents } from './media.js';

export { catalogManagement } from './management.js';
export * from './management.js';
export async function promotionContent(ctx:Context,dramaId:string,episodeId?:string){ctx=domain(ctx,'catalog');const row=await one(ctx.db,`SELECT e.id,e.episode_no,d.title FROM drama d JOIN episode e ON e.drama_id=d.id JOIN media_asset m ON m.id=e.media_asset_id WHERE d.id=? AND ${globalVisible} AND e.status='published' AND m.status='ready' ${episodeId?'AND e.id=?':'AND e.episode_no=1'} ORDER BY e.episode_no LIMIT 1`,[dramaId,...(episodeId?[episodeId]:[])]);return row?{episodeNo:num(row.episode_no),episodeId:str(row.id),title:str(row.title)}:null;}

export { requestPreheat, runPreheat, preheatStatus, retryPreheat } from './preheat.js';
export {studioCatalogList,studioCatalogSnapshot,studioCreateDraft,studioUpdateDraft,studioEpisodes,studioOperation,studioGlobalCommand,studioDramaDTO,studioDraftDetail} from './studio.js';

export {startStudioDraft,discardStudioDraft} from './drafts.js';

export {changeEpisodePublication,publishDueEpisodes,saveEpisodeUploadSettings} from './episode-publication.js';

export async function globalDramaPrices(input:Context,dramaIds:string[]){const ctx=domain(input,'catalog'),ids=[...new Set(dramaIds)];if(!ids.length)return [];return (await rows(ctx.db,`SELECT id,title,unit_price_coin FROM drama WHERE id IN (${ids.map(()=>'?').join(',')})`,ids)).map(row=>({dramaId:str(row.id),title:str(row.title),unitPriceCoin:num(row.unit_price_coin)}));}
