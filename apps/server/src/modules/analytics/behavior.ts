import {z} from 'zod';
import {type Context,type Row,str,fail} from '../../core.js';
import {adminDate} from '../../platform/admin-query.js';
import {operationReportSites,reportDay,shiftReportDay} from './operations-reports.js';
const stamp=(at:Date)=>at.toISOString().replace('T',' ').replace('Z','');
const Query=z.object({from:z.iso.date().optional(),to:z.iso.date().optional(),siteId:z.string().optional(),name:z.string().max(100).optional(),pageName:z.string().max(200).optional(),dramaId:z.string().regex(/^\d+$/).optional(),personId:z.string().regex(/^\d+$/).optional(),orderNo:z.string().max(80).optional(),clientType:z.enum(['all','miniapp','development_h5','server','test','legacy']).default('all'),cursor:z.string().max(1000).optional()});
export async function behaviorEvents(ctx:Context,siteIds:string[],raw:Record<string,string>,at=new Date()){
 const q=Query.parse(raw),today=reportDay(at),from=q.from??shiftReportDay(today,-29),to=q.to??today;
 const start=adminDate(from)!,end=new Date(Math.min(adminDate(to,true)!.getTime(),at.getTime()));
 if(from>to||to>today||adminDate(to,true)!.getTime()-start.getTime()>366*86400000)fail(400,'DATE_RANGE_INVALID','请选择不超过366天且不晚于今天的日期范围');
 const retainedSince=new Date(at.getTime()-90*86400000);
 const sites=(await operationReportSites(ctx)).filter(s=>siteIds.includes(str(s.id)));
 const params:Record<string,unknown>={sites:sites.filter(s=>!q.siteId||str(s.id)===q.siteId).map(s=>str(s.id)),start:stamp(new Date(Math.max(start.getTime(),retainedSince.getTime()))),end:stamp(end)};
 const conditions:string[]=[];
 for(const [field,column] of Object.entries({name:'name',personId:'person_id',pageName:"JSONExtractString(properties,'page')",dramaId:"JSONExtractString(properties,'dramaId')",orderNo:"JSONExtractString(properties,'orderNo')"})){const value=q[field as keyof typeof q];if(value){conditions.push(`${column}={${field}:String}`);params[field]=value;}}
 if(q.clientType!=='all'){conditions.push('client_type={clientType:String}');params.clientType=q.clientType;}
 const source=`SELECT event_id,site_id,person_id,min(e.at) at,argMin(e.name,e.at) name,argMin(e.properties,e.at) properties,multiIf(startsWith(name,'qa_'),'test',JSONExtractString(properties,'clientType') IN ('miniapp','development_h5'),JSONExtractString(properties,'clientType'),JSONExtractString(properties,'source')='server' OR name IN ('identity_resolve','jump_token_issue','jump_token_redeem','order_credited','order.refunded','episode.unlocked','identity.merged'),'server','legacy') client_type FROM events e WHERE e.site_id IN {sites:Array(String)} AND e.at >= {start:DateTime64(3)} AND e.at < {end:DateTime64(3)} GROUP BY event_id,site_id,person_id`;
 const filtered=`SELECT * FROM (${source}) WHERE ${conditions.join(' AND ')||'1'}`;
 const summaryResult=await ctx.clickhouse.query({query:`SELECT name,count() events,uniqExactIf(person_id,match(person_id,'^[0-9]+$')) people FROM (${filtered}) GROUP BY name ORDER BY events DESC,name`,query_params:params,format:'JSONEachRow'});
 const summary=z.array(z.object({name:z.string(),events:z.coerce.number(),people:z.coerce.number()})).parse(await summaryResult.json());
 const outcomeResult=await ctx.clickhouse.query({query:`SELECT JSONExtractString(properties,'result') result,count() events,uniqExactIf(person_id,match(person_id,'^[0-9]+$')) people FROM (${filtered}) WHERE name='phone_auth_result' GROUP BY result ORDER BY result`,query_params:params,format:'JSONEachRow'});
 const outcomes=z.array(z.object({result:z.string(),events:z.coerce.number(),people:z.coerce.number()})).parse(await outcomeResult.json());
 const metadataResult=await ctx.clickhouse.query({query:`SELECT count() events,uniqExactIf(person_id,match(person_id,'^[0-9]+$')) people,avgOrNullIf(JSONExtractFloat(properties,'firstFrameMs'),name='video_first_frame' AND JSONExtractFloat(properties,'firstFrameMs')>0) firstFrameMs FROM (${filtered})`,query_params:params,format:'JSONEachRow'});
 const totals=z.array(z.object({events:z.coerce.number(),people:z.coerce.number(),firstFrameMs:z.coerce.number().nullable()})).parse(await metadataResult.json())[0]??{events:0,people:0,firstFrameMs:null};
 let cursorWhere='';
 if(q.cursor){try{const c=z.object({at:z.iso.datetime(),id:z.string().min(1).max(200),siteId:z.string(),personId:z.string()}).parse(JSON.parse(Buffer.from(q.cursor,'base64url').toString()));cursorWhere=' WHERE (at,event_id,site_id,person_id)<({cursorAt:DateTime64(3)},{cursorId:String},{cursorSite:String},{cursorPerson:String})';Object.assign(params,{cursorAt:stamp(new Date(c.at)),cursorId:c.id,cursorSite:c.siteId,cursorPerson:c.personId});}catch{fail(400,'CURSOR_INVALID','分页位置无效，请重新查询');}}
 const detailResult=await ctx.clickhouse.query({query:`SELECT * FROM (${filtered})${cursorWhere} ORDER BY at DESC,event_id DESC,site_id DESC,person_id DESC LIMIT 51`,query_params:params,format:'JSONEachRow'});
 const data=await detailResult.json<Row>();
 const items=data.slice(0,50).map(r=>({id:str(r.event_id),siteId:str(r.site_id),personId:str(r.person_id),at:new Date(str(r.at).replace(' ','T')+'Z').toISOString(),name:str(r.name),clientType:str(r.client_type),properties:JSON.parse(str(r.properties)) as Record<string,unknown>}));
 const last=items.at(-1),nextCursor=data.length>50&&last?Buffer.from(JSON.stringify({at:last.at,id:last.id,siteId:last.siteId,personId:last.personId})).toString('base64url'):null;
 return {from,to,queriedAt:at.toISOString(),retainedSince:retainedSince.toISOString(),limited:start<retainedSince,sites:sites.map(s=>({id:str(s.id),name:str(s.brand_name)})),summary,outcomes,totals,items,nextCursor};
}
