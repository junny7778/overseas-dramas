import {z} from 'zod';
import {type Context,type Sql,type Row,rows,one,exec,tx,id,hash,str,num,object,fail,required,enqueue} from '../../core.js';
import {domain} from '../../platform/domain-db.js';
import {vodApi} from '../../platform/tencent-vod.js';
import {tencentPlaybackURL} from '../../platform/playback.js';
const strings=z.array(z.string());
function urlsFrom(row:Row){const variants=Array.isArray(row.renditions)?row.renditions:typeof row.renditions==='string'?JSON.parse(row.renditions):[];return [...variants.map((item:unknown)=>object(item).url),row.h264_url_path,row.h265_url_path].filter((value):value is string=>typeof value==='string'&&value.length>0);}
export async function preheatPlan(input:Context,dramaId:string,db:Sql=domain(input,'catalog').db){
 const drama=await one(db,"SELECT id FROM drama WHERE id=? AND status IN ('draft','published') AND TRIM(filing_no)<>'' AND license_until>UTC_TIMESTAMP()",[dramaId]);
 if(!drama)fail(409,'PREHEAT_CONTENT_UNAVAILABLE','剧目已下架、备案或版权信息不完整');
 const media=await rows(db,"SELECT e.episode_no,m.h264_url_path,m.h265_url_path,m.renditions FROM episode e JOIN media_asset m ON m.id=e.media_asset_id WHERE e.drama_id=? AND e.episode_no<=10 AND e.status='published' AND m.status='ready' ORDER BY e.episode_no",[dramaId]);
 const hosts=new Set((process.env.VOD_PREHEAT_HOSTS??'').split(',').map(value=>value.trim().toLowerCase()).filter(Boolean));
 if(!hosts.size)fail(503,'PREHEAT_HOSTS_NOT_CONFIGURED','尚未配置允许预热的点播域名');
 const urls=[...new Set(media.flatMap(urlsFrom))];
 if(!urls.length)fail(409,'PREHEAT_CONTENT_UNAVAILABLE','前十集没有可预热的已就绪媒资');
 for(const value of urls){const url=new URL(value);if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||url.port||!hosts.has(url.hostname.toLowerCase())||!url.pathname.toLowerCase().endsWith('.mp4'))fail(409,'PREHEAT_URL_NOT_ALLOWED','预热地址必须为受控点播域名的原始MP4地址');}
 return {dramaId,episodeNumbers:media.map(row=>num(row.episode_no)),urls,hash:hash(JSON.stringify({dramaId,urls}))};
}
function dto(row:Row){const receipts=z.array(z.string()).parse(typeof row.receipts==='string'?JSON.parse(row.receipts):row.receipts);const urls=strings.parse(typeof row.urls==='string'?JSON.parse(row.urls):row.urls);return {id:str(row.id),dramaId:str(row.drama_id),status:z.enum(['pending','processing','submitted','failed']).parse(row.status),urlCount:urls.length,submittedBatches:receipts.length,totalBatches:Math.ceil(urls.length/20),requestIds:receipts,error:row.last_error?str(row.last_error):null,deliveryVerified:false as const};}
export async function requestPreheat(input:Context,dramaId:string,adminId:string,idempotencyKey:string){
 const ctx=domain(input,'catalog'),plan=await preheatPlan(ctx,dramaId),dedupe=hash(`${adminId}:${dramaId}:${idempotencyKey}`);
 return tx(ctx.db,async db=>{await exec(db,"INSERT INTO cdn_preheat(id,drama_id,requested_by,dedupe_key,plan_hash,urls,receipts) VALUES(?,?,?,?,?,?,'[]') ON DUPLICATE KEY UPDATE id=id",[id(),dramaId,adminId,dedupe,plan.hash,JSON.stringify(plan.urls)]);const record=required(await one(db,'SELECT * FROM cdn_preheat WHERE dedupe_key=? FOR UPDATE',[dedupe]));if(record.plan_hash!==plan.hash)fail(409,'PREHEAT_IDEMPOTENCY_CONFLICT','相同请求编号的媒资已变化，请重新提交');await enqueue(db,'cdn.preheat',`cdn.preheat:${str(record.id)}`,{preheatId:str(record.id)});return dto(record);});
}
export async function retryPreheat(input:Context,preheatId:string){
 const ctx=domain(input,'catalog');
 return tx(ctx.db,async db=>{const record=required(await one(db,'SELECT * FROM cdn_preheat WHERE id=? FOR UPDATE',[preheatId]));if(record.status!=='failed')return dto(record);const plan=await preheatPlan(ctx,str(record.drama_id),db);if(plan.hash!==record.plan_hash)fail(409,'PREHEAT_PLAN_STALE','媒资已变化，请提交新的预热计划');await exec(db,"UPDATE cdn_preheat SET status='pending',last_error=NULL WHERE id=?",[preheatId]);await enqueue(db,'cdn.preheat',`cdn.preheat:${preheatId}:retry:${id()}`,{preheatId});return dto({...record,status:'pending',last_error:null});});
}
export async function preheatStatus(input:Context,preheatId:string){return dto(required(await one(domain(input,'catalog').db,'SELECT * FROM cdn_preheat WHERE id=?',[preheatId])));}
export async function runPreheat(input:Context,preheatId:string,provider:typeof vodApi=vodApi){
 const ctx=domain(input,'catalog');
 try{for(;;){const done=await tx(ctx.db,async db=>{
  const record=required(await one(db,'SELECT * FROM cdn_preheat WHERE id=? FOR UPDATE',[preheatId]));if(record.status==='submitted')return true;
  const plan=await preheatPlan(ctx,str(record.drama_id),db);if(plan.hash!==record.plan_hash)fail(409,'PREHEAT_PLAN_STALE','媒资已变化，请重新提交预热');
  const urls=strings.parse(typeof record.urls==='string'?JSON.parse(record.urls):record.urls),receipts=strings.parse(typeof record.receipts==='string'?JSON.parse(record.receipts):record.receipts);
  const next=urls.slice(receipts.length*20,(receipts.length+1)*20);
  if(!next.length){await exec(db,"UPDATE cdn_preheat SET status='submitted',last_error=NULL WHERE id=?",[preheatId]);return true;}
  const signingKey=process.env.VOD_ANTI_LEECH_KEY;
  const result=await provider('PushUrlCache',{Urls:next.map(url=>signingKey?tencentPlaybackURL(url,signingKey,new Date(Date.now()+7200000)):url)});
  const requestId=z.string().min(1).parse(result.RequestId);receipts.push(requestId);
  const complete=receipts.length*20>=urls.length;
  await exec(db,'UPDATE cdn_preheat SET status=?,receipts=?,last_error=NULL WHERE id=?',[complete?'submitted':'processing',JSON.stringify(receipts),preheatId]);return complete;
 });if(done)return preheatStatus(ctx,preheatId);}}
 catch(error){await exec(ctx.db,"UPDATE cdn_preheat SET status='failed',last_error=? WHERE id=? AND status<>'submitted'",[error instanceof Error?error.message:'预热提交失败',preheatId]);throw error;}
}
