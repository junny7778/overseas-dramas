import {promotionMaterialState} from './promotion-material-state.js';
import {paymentAdapter} from './payment.js';
import {activeSiteConfig,completeSiteConfiguration,validateProductPages} from '@drama/contracts';
import type {PoolConnection} from 'mysql2/promise';
import {z} from 'zod';
import {selectionSchema} from './product-selection.js';
import {type Context,type Row,type Sql,one,rows,exec,tx,num,str,bool,json,fail,required,audit,token,object} from '../core.js';
import {definitions,type Resource} from './resource-contract.js';
export type ResourceLookup=(table:string,id:string)=>Promise<Row|undefined>;
export type ResourceCommand={action:'create'|'update'|'archive';resource:Resource;target:string;values:Record<string,unknown>;version?:number;adminId:string;reason?:string;commandId?:string};
const referenceLabels:Record<string,string>={agent_id:'代理商',site_id:'站点',drama_id:'短剧',media_asset_id:'视频媒资',channel_id:'推广渠道',episode_id:'剧集'};
const encode=(key:string,value:unknown)=>typeof value==='string'&&(key.endsWith('_at')||key.endsWith('_until'))?new Date(value):typeof value==='object'&&value!==null?JSON.stringify(value):value;
export function resourceStore(ctx:Context,owned:readonly Resource[],lookup:ResourceLookup,receiptTable:string,afterWrite?:((db:Sql,input:ResourceCommand,previous:Row|undefined)=>Promise<void>),validateWrite?:((db:Sql,name:Resource,row:Row)=>Promise<void>)){
 const definition=(name:Resource)=>{if(!owned.includes(name))fail(403,'DOMAIN_RESOURCE_FORBIDDEN','资源不属于此业务域');return definitions[name]};
 async function get(name:Resource,target:string){return one(ctx.db,`SELECT * FROM ${definition(name).table} WHERE id=?${name==='agreements'?" AND retired_at IS NULL AND kind<>'minor'":''}`,[target]);}
 async function list(name:Resource,clause:string,values:unknown[]){const data=await rows(ctx.db,`SELECT * FROM ${definition(name).table}${clause} ORDER BY ${name==='agents'?'agent_number':'id'} DESC LIMIT 100`,values);if(!data.length)return data;const ids=data.map(r=>str(r.id)),marks=ids.map(()=>'?').join(',');if(name==='channels'){const counts=await rows(ctx.db,`SELECT channel_id,type,COUNT(*) count FROM promo_link WHERE channel_id IN (${marks}) GROUP BY channel_id,type`,ids);for(const row of data){row.miniapp_count=num(counts.find(c=>str(c.channel_id)===str(row.id)&&c.type==='miniapp')?.count??0);row.h5_count=num(counts.find(c=>str(c.channel_id)===str(row.id)&&c.type==='h5')?.count??0);}}if(name==='promo-links'){const titles=new Map<string,string>();for(const r of data){const h=json(r.h5_config??null);const target=r.type==='h5'&&h&&typeof h==='object'?object(object(h)[str(r.current_face)]).dramaId:r.drama_id;if(target&&!titles.has(str(target))){const drama=await lookup('drama',str(target));titles.set(str(target),drama?str(drama.title):'短剧');}}const materials=await rows(ctx.db,`SELECT * FROM promotion_material WHERE promo_link_id IN (${marks})`,ids);for(const row of data){const m=materials.find(m=>str(m.promo_link_id)===str(row.id));row.material_status=promotionMaterialState(row,m).materialStatus;const h=json(row.h5_config??null);const page=row.type==='h5'&&h?object(object(h)[str(row.current_face)]):null;const target=page?.dramaId??row.drama_id;row.target_summary=page?.targetType==='url'?`打开网址：${str(page.targetUrl)}`:target?`${titles.get(str(target))??'短剧'} · 第一集`:'打开小程序（沿用站点设置）';}}return data;}
 async function validate(db:Sql,name:Resource,b:Row,target:string,reference:ResourceLookup){
  for(const[field,table]of Object.entries({agent_id:'agent',site_id:'site',drama_id:'drama',media_asset_id:'media_asset',channel_id:'channel',episode_id:'episode'}))if(b[field]!==undefined&&b[field]!==null&&!await reference(table,str(b[field])))fail(400,'INVALID_REFERENCE',`${referenceLabels[field]??'关联记录'}不存在，请重新选择`);
  if(name==='sites'){const config=selectionSchema.parse(json(b.config));const products=[];for(const productId of config.productIds){const row=await lookup('product',productId);if(!row)fail(400,'PRODUCT_INVALID','所选商品不存在');products.push({id:productId,kind:z.enum(['coin','member']).parse(row.kind)});}if(config.productPages){try{validateProductPages(products,config.productPages);}catch(error){fail(400,'PRODUCT_PAGE_INVALID',error instanceof Error?error.message:'商品页面配置无效');}}b.config=completeSiteConfiguration(config,products);}
  if(name==='dramas'){if(num(b.free_episodes)>num(b.total_episodes))fail(400,'FREE_EPISODES_INVALID','免费集数不能超过总集数');if(b.status==='published'){if(!b.filing_no||!b.license_until||!z.url().safeParse(b.cover_url).success)fail(400,'PUBLISH_METADATA_REQUIRED','上架需完整封面、备案号及版权期');if(new Date(str(b.license_until)).getTime()<=Date.now())fail(400,'LICENSE_EXPIRED','版权已过期');if(!target||!await one(db,"SELECT e.id FROM episode e JOIN media_asset m ON m.id=e.media_asset_id WHERE e.drama_id=? AND e.status='published' AND m.status='ready' LIMIT 1",[target]))fail(400,'PUBLISH_MEDIA_REQUIRED','请先保存草稿并准备至少一集可播媒资');}}
  if(name==='products'){if(b.kind==='coin'&&num(b.coin_base)<=0)fail(400,'PRODUCT_INVALID','币包需配置付费币');if(b.kind==='coin'&&num(b.member_days)!==0)fail(400,'PRODUCT_INVALID','充值套餐不能配置会员天数');if(b.kind==='member'&&(num(b.coin_base)!==0||num(b.coin_bonus)!==0))fail(400,'PRODUCT_INVALID','会员套餐不能配置K币');if(b.kind==='member'&&num(b.member_days)<=0)fail(400,'PRODUCT_INVALID','会员需配置有效天数');}
  if(name==='promo-links'){const episode=b.episode_id?required(await reference('episode',str(b.episode_id))):null;const channel=required(await reference('channel',str(b.channel_id)));if((episode&&str(episode.drama_id)!==str(b.drama_id))||str(channel.site_id)!==str(b.site_id))fail(400,'PROMO_REFERENCE_MISMATCH','推广剧集或渠道与站点不匹配');}
  if(name==='site-dramas'&&await one(db,'SELECT id FROM site_drama WHERE site_id=? AND drama_id=? AND id<>?',[b.site_id,b.drama_id,target]))fail(409,'SITE_DRAMA_DUPLICATE','该短剧已在本站，请修改已有记录或重新启用');
  if(name==='home-config'&&await one(db,'SELECT id FROM home_config WHERE site_id=? AND kind=? AND drama_id=? AND id<>?',[b.site_id,b.kind,b.drama_id,target]))fail(409,'HOME_DRAMA_DUPLICATE','该模块已添加此短剧，请修改已有记录');
  if(name==='home-config'&&b.status==='active'&&!await one(db,"SELECT id FROM site_drama WHERE site_id=? AND drama_id=? AND status='active' AND recommend_enabled=1",[b.site_id,b.drama_id]))fail(400,'HOME_DRAMA_HIDDEN','推荐短剧必须在本站启用并开启参与推荐');
 }
 async function command(input:ResourceCommand,connection?:PoolConnection){
  const def=definition(input.resource);const fields=Object.keys(z.toJSONSchema(def.schema).properties??{});
  if(Object.keys(input.values).some(key=>!fields.includes(key)))fail(400,'FIELD_INVALID','包含不允许修改的字段');
  // Cross-domain reference snapshots are resolved before the owning domain transaction.
  const current=input.action==='create'?undefined:required(await one(connection??ctx.db,`SELECT * FROM ${def.table} WHERE id=?`,[input.target]));
  const candidate:Row={};const merged={...current,...input.values};for(const key of fields){let value=merged[key];if(['config','tags','actors','renditions','product_ids','h5_config'].includes(key)&&value!==undefined)value=json(value);if(['member_allowed','completed','is_first_charge','is_major','recommend_enabled'].includes(key)&&value!==undefined)value=bool(value);if(value instanceof Date)value=value.toISOString();if(value!==undefined)candidate[key]=value;}
  const parsed=input.action==='archive'?{}:Object.fromEntries(Object.entries(def.schema.parse(candidate) as Row));if(input.resource==='sites'&&parsed.config)parsed.config=activeSiteConfig({requirePhone:true,shareQualifies:false,payChannel:'thirdparty_embed',...z.record(z.string(),z.unknown()).parse(json(parsed.config))});
  if(input.resource==='promo-links'&&current&&current.type!==parsed.type&&input.action!=='archive')fail(409,'PROMOTION_TYPE_LOCKED','请复制配置创建另一种推广类型');
  if(input.resource==='promo-links'&&input.action!=='archive')parsed.episode_id=null;
  const references=new Map<string,Row|undefined>();for(const[field,table]of Object.entries({agent_id:'agent',site_id:'site',drama_id:'drama',media_asset_id:'media_asset',channel_id:'channel',episode_id:'episode'}))if(parsed[field]!==undefined&&parsed[field]!==null)references.set(`${table}:${str(parsed[field])}`,await lookup(table,str(parsed[field])));
  const work=async(db:PoolConnection)=>{
   if(input.commandId){const receipt=await one(db,`SELECT command_id FROM ${receiptTable} WHERE command_id=? FOR UPDATE`,[input.commandId]);if(receipt)return{ok:true,duplicate:true};}
   if(input.resource==='agreements'){if(current?.retired_at||current?.kind==='minor')fail(404,'NOT_FOUND','协议不存在');if(input.action!=='archive'&&await one(db,'SELECT id FROM agreement WHERE retired_at IS NULL AND site_id<=>? AND kind=? AND id<>? LIMIT 1',[parsed.site_id,parsed.kind,input.target]))fail(409,'AGREEMENT_EXISTS','该范围和类型已有协议，请编辑现有内容');}
   if(input.resource==='dramas'){
    const live=await one(db,'SELECT status FROM drama WHERE id=? FOR UPDATE',[input.target]);const pending=await one(db,'SELECT id FROM studio_drama_draft WHERE drama_id=?',[input.target]);
    if(live?.status==='published'||pending||parsed.status==='published')fail(409,'EDIT_DRAFT_REQUIRED','已发布短剧请在短剧工作台保存更新草稿并确认发布；下架也请使用工作台操作');
   }
   if(input.resource==='episodes'){
    const ids=[...new Set([current?.drama_id,parsed.drama_id].filter(v=>v!==undefined).map(str))].sort();if(ids.length){const protectedRows=await rows(db,`SELECT id,status FROM drama WHERE id IN (${ids.map(()=>'?').join(',')}) ORDER BY id FOR UPDATE`,ids);if(protectedRows.some(r=>r.status==='published')||await one(db,`SELECT id FROM studio_drama_draft WHERE drama_id IN (${ids.map(()=>'?').join(',')}) LIMIT 1`,ids))fail(409,'EDIT_DRAFT_REQUIRED','线上剧集请在短剧工作台的更新草稿中替换，确认后生效');}
   }
   if(input.resource==='media'&&input.action!=='create'&&await one(db,"SELECT d.id FROM drama d WHERE (d.status='published' OR EXISTS(SELECT 1 FROM studio_drama_draft sd WHERE sd.drama_id=d.id)) AND EXISTS(SELECT 1 FROM episode e WHERE e.drama_id=d.id AND e.media_asset_id=?) ORDER BY d.id LIMIT 1 FOR UPDATE",[input.target]))fail(409,'EDIT_DRAFT_REQUIRED','线上媒资不能直接修改，请通过短剧更新草稿替换视频');
   if(input.resource==='media'&&input.action!=='create'&&await one(db,'SELECT draft_id FROM studio_draft_episode WHERE media_asset_id=? LIMIT 1',[input.target]))fail(409,'EDIT_DRAFT_REQUIRED','草稿媒资请通过更新草稿替换视频，不能直接修改底层媒资');
   if(['home-config','channels','promo-links','site-dramas'].includes(input.resource)){const sites=[...new Set([parsed.site_id,current?.site_id].filter(value=>value!==null&&value!==undefined).map(str))];if(sites.length)await rows(db,`SELECT id FROM site WHERE id IN (${sites.map(()=>'?').join(',')}) ORDER BY id FOR UPDATE`,sites);}
   if(input.resource==='merchants'&&input.action!=='archive'){if(parsed.merchant_no&&await one(db,'SELECT id FROM pay_merchant WHERE provider=? AND merchant_no=? AND id<>? LIMIT 1',[parsed.provider,parsed.merchant_no,input.target]))fail(409,'MERCHANT_NUMBER_EXISTS','该商户号已存在');if(parsed.status==='active'&&parsed.provider==='wxpay_miniapp')paymentAdapter(ctx,{...current,...parsed,config:object(current?.config??{})});}
   if(input.action!=='archive'){await validate(db,input.resource,parsed,input.target,async(table,target)=>references.get(`${table}:${target}`));await validateWrite?.(db,input.resource,parsed);}
   if(input.resource==='sites'&&input.action==='archive')fail(409,'SITE_STATUS_ACTION_REQUIRED','请使用站点上下架操作');
   if(input.resource==='sites'&&input.action!=='archive'&&parsed.logo_url&&parsed.logo_url!==current?.logo_url){
    let logoURL:URL;try{logoURL=new URL(str(parsed.logo_url));}catch{fail(400,'LOGO_UPLOAD_REQUIRED','请通过本地上传设置站点标志');}
    const key=logoURL.pathname.match(/^\/media\/site-logos\/([0-9a-f]{64}\.(?:png|jpg|webp))$/)?.[1];
    if(logoURL.origin!==new URL(ctx.config.PUBLIC_API_URL).origin||!key||logoURL.search||logoURL.hash)fail(400,'LOGO_UPLOAD_REQUIRED','请通过本地上传设置站点标志');
    const logo=await one(db,'SELECT admin_id,site_id FROM site_logo WHERE object_key=? FOR UPDATE',[key]);
    if(!logo||(logo.site_id!==null?str(logo.site_id)!==input.target:str(logo.admin_id)!==input.adminId))fail(403,'LOGO_SCOPE','只能使用本站或本人新上传的Logo');
    if(logo.site_id===null)await exec(db,'UPDATE site_logo SET site_id=? WHERE object_key=?',[input.target,key]);
   }
   if(input.resource==='sites'&&input.action==='update'){
    if(input.values.status!==undefined&&input.values.status!==current?.status)fail(409,'SITE_STATUS_ACTION_REQUIRED','保存不能改变站点状态，请使用独立上下架操作');
    const live=required(await one(db,'SELECT agent_id,appid,published_version,published_config,brand_name,logo_url FROM site WHERE id=? FOR UPDATE',[input.target]));
    if(str(live.agent_id)!==str(parsed.agent_id)||live.appid!==parsed.appid){
     if(num(live.published_version)>0||await one(db,'SELECT id FROM site_user WHERE site_id=? LIMIT 1',[input.target])||await one(db,'SELECT id FROM site_revision WHERE site_id=? LIMIT 1',[input.target]))fail(409,'SITE_IDENTITY_LOCKED','站点已发布或已有用户，不能更换所属代理商或小程序AppID，请新建站点');
    }

   }
   if(input.action==='create'){
    const values={...parsed};if(input.resource==='promo-links')values.public_code=token().slice(0,32);if(input.resource==='sites'){values.status='draft';values.published_config={brand:{name:str(values.brand_name),logoUrl:str(values.logo_url)}};values.published_version=0;}if(input.resource==='dramas'&&values.status==='published')values.published_at=new Date();const entries=Object.entries(values);await exec(db,`INSERT INTO ${def.table}(id,${entries.map(([key])=>key).join(',')}) VALUES(?,${entries.map(()=>'?').join(',')})`,[input.target,...entries.map(([key,value])=>encode(key,value))]);
   }else if(input.action==='update'){
    const values:Row={};if(input.resource==='promo-links')values.episode_id=parsed.episode_id;for(const key of Object.keys(input.values))values[key]=parsed[key];if(input.resource==='dramas'&&values.status==='published'&&current?.status!=='published')values.published_at=new Date();const entries=Object.entries(values);if(!entries.length)fail(400,'NO_CHANGES','没有修改内容');const count=await exec(db,`UPDATE ${def.table} SET ${entries.map(([key])=>`${key}=?`).join(',')},version=version+1 WHERE id=? AND version=?`,[...entries.map(([key,value])=>encode(key,value)),input.target,input.version]);if(!count)fail(409,'VERSION_CONFLICT','内容已被他人修改，请刷新');
   }else if(input.resource==='home-config'){const count=await exec(db,'DELETE FROM home_config WHERE id=? AND version=?',[input.target,input.version??current?.version]);if(!count)fail(409,'VERSION_CONFLICT','内容已被他人修改，请刷新');}else {const count=await exec(db,`UPDATE ${def.table} SET status=?,version=version+1 WHERE id=? AND version=?`,[['dramas','episodes'].includes(input.resource)?'archived':'inactive',input.target,input.version??current?.version]);if(!count)fail(409,'VERSION_CONFLICT','内容已被他人修改，请刷新');}
   if(['home-config','channels','promo-links','site-dramas'].includes(input.resource)){const sites=[...new Set([parsed.site_id,current?.site_id].filter(value=>value!==null&&value!==undefined).map(str))];await exec(db,`UPDATE site SET version=version+1 WHERE id IN (${sites.map(()=>'?').join(',')})`,sites);}
   if(input.commandId)await exec(db,`INSERT INTO ${receiptTable}(command_id) VALUES(?)`,[input.commandId]);
   if(afterWrite)await afterWrite(db,input,current);
   await audit(db,input.adminId,input.resource==='sites'?input.target:parsed.site_id?str(parsed.site_id):current?.site_id?str(current.site_id):null,`${input.resource}.${input.action}`,input.target,{fields:Object.keys(input.values),reason:input.reason??null,before:input.resource==='merchants'?{status:current?.status??null}:Object.fromEntries(Object.keys(input.values).map(key=>[key,current?.[key]??null])),after:input.resource==='merchants'?{status:input.action==='archive'?'inactive':parsed.status??null}:input.values,commandId:input.commandId??null});return{ok:true,duplicate:false};
  };
  try{return await (connection?work(connection):tx(ctx.db,work));}catch(error){if(input.resource==='agreements'&&error instanceof Error&&'code' in error&&error.code==='ER_DUP_ENTRY')fail(409,'AGREEMENT_EXISTS','该范围和类型已有协议，请编辑现有内容');throw error;}
 }
 return{get,list,command};
}
