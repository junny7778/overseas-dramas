import {ticketView,ownedTicket,appendUserMessage,ticketId,listUserTickets} from './tickets.js';
import {stableUploadURL,deleteUploadedObjects} from '../../platform/storage.js';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { type Context, rows, one, exec, tx, id, str, num, bool, json, person, params, query, hash, object, required, fail } from '../../core.js';
import { domain } from '../../platform/domain-db.js';
import { prepareUpload } from '../../platform/storage.js';
export async function currentAgreements(ctx:Context,siteId:string){
 ctx=domain(ctx,'admin');
 return rows(ctx.db,"SELECT a.* FROM agreement a WHERE a.retired_at IS NULL AND a.kind<>'minor' AND a.status='active' AND (a.site_id=? OR (a.site_id IS NULL AND NOT EXISTS(SELECT 1 FROM agreement local WHERE local.site_id=? AND local.kind=a.kind AND local.status='active' AND local.retired_at IS NULL))) ORDER BY a.kind,a.id",[siteId,siteId]);
}
// Legacy clients may still submit acceptance; validate scope without creating version records.
export async function acceptAgreements(ctx:Context,_personId:string,siteId:string,items:{id:string;version:string}[]){const current=await currentAgreements(ctx,siteId);for(const item of items)if(!current.some(row=>str(row.id)===item.id))fail(409,'AGREEMENT_CHANGED','协议已调整，请重新打开');}
export async function agreementStatus(ctx:Context,_personId:string,siteId:string){return {items:(await currentAgreements(ctx,siteId)).map(r=>({id:str(r.id),title:r.title,kind:r.kind,version:'current',isMajor:false,accepted:false}))};}
export async function anonymizeSupport(ctx:Context,personId:string){ctx=domain(ctx,'admin');const tickets=await rows(ctx.db,'SELECT id,image_urls FROM ticket WHERE person_id=?',[personId]);const attachments=await rows(ctx.db,'SELECT m.image_urls FROM ticket_message m JOIN ticket t ON t.id=m.ticket_id WHERE t.person_id=?',[personId]);const images=[...tickets,...attachments].flatMap(ticket=>z.array(z.string()).parse(json(ticket.image_urls)));await deleteUploadedObjects(ctx,images);await tx(ctx.db,async db=>{await exec(db,"UPDATE ticket_message m JOIN ticket t ON t.id=m.ticket_id SET m.text='内容已删除',m.image_urls=JSON_ARRAY() WHERE t.person_id=?",[personId]);await exec(db,"UPDATE ticket SET contact=NULL,image_urls=JSON_ARRAY(),description='已注销用户的工单（隐私内容已删除）',reply=NULL,history=JSON_ARRAY() WHERE person_id=?",[personId]);await exec(db,'DELETE FROM agreement_acceptance WHERE person_id=?',[personId]);});}
export async function transferSupport(ctx:Context,sourceId:string,targetId:string){ctx=domain(ctx,'admin');await exec(ctx.db,'UPDATE ticket SET person_id=? WHERE person_id=?',[targetId,sourceId]);}
export async function registerSupport(app:FastifyInstance,ctx:Context){ctx=domain(ctx,'admin');
 app.get('/api/v1/support/faqs',async req=>({items:(await rows(ctx.db,"SELECT id,question,answer FROM faq WHERE (site_id IS NULL OR site_id=?) AND status='active' ORDER BY id",[req.site.id])).map(r=>({...r,id:str(r.id)}))}));
 app.get('/api/v1/agreements',async req=>({items:(await currentAgreements(ctx,req.site.id)).map(r=>({id:str(r.id),title:r.title,kind:r.kind,version:'current'}))}));
 app.get('/api/v1/agreements/:id',async req=>{const r=required((await currentAgreements(ctx,req.site.id)).find(row=>str(row.id)===params(req).id));return {id:str(r.id),title:r.title,version:'current',content:r.content,operator:r.operator};});
 app.get('/api/v1/tickets',async req=>listUserTickets(ctx,person(req).personId,req.site.id,query(req).cursor?z.string().parse(query(req).cursor):undefined));
 app.get('/api/v1/tickets/:id',async req=>ticketView(ctx,await ownedTicket(ctx,person(req).personId,req.site.id,ticketId.parse(params(req).id)),true));
 app.post('/api/v1/tickets/:id/messages',async req=>appendUserMessage(ctx,person(req).personId,req.site.id,ticketId.parse(params(req).id),req.body));
 app.post('/api/v1/tickets/:id/read',async req=>{const b=z.object({readToken:z.string().regex(/^[a-f0-9]{64}$/)}).strict().parse(req.body);const t=await ownedTicket(ctx,person(req).personId,req.site.id,ticketId.parse(params(req).id));await exec(ctx.db,'UPDATE ticket SET user_read_token=?,updated_at=updated_at WHERE id=?',[b.readToken,t.id]);return {ok:true};});
 app.post('/api/v1/tickets',async req=>{const pid=person(req).personId;const b=z.object({requestId:z.uuid().optional(),type:z.enum(['content','payment','playback','infringement','other']),description:z.string().trim().min(1).max(200),contact:z.string().trim().max(100).optional(),imageUrls:z.array(z.url()).max(3).default([]),dramaId:ticketId.optional(),episodeId:ticketId.optional(),orderNo:z.string().optional(),agreementVersion:z.string().min(1).optional()}).strict().parse(req.body);
 if(b.orderNo&&!await one(domain(ctx,'assets').db,'SELECT id FROM commerce_order WHERE order_no=? AND person_id=? AND site_id=?',[b.orderNo,pid,req.site.id]))fail(404,'ORDER_NOT_FOUND','订单不存在');
 if(b.dramaId&&!await one(domain(ctx,'identity').db,'SELECT id FROM site_drama WHERE site_id=? AND drama_id=?',[req.site.id,b.dramaId]))fail(400,'DRAMA_UNAVAILABLE','关联短剧不属于当前站点');
 if(b.episodeId&&(!b.dramaId||!await one(domain(ctx,'catalog').db,'SELECT id FROM episode WHERE id=? AND drama_id=?',[b.episodeId,b.dramaId])))fail(400,'EPISODE_INVALID','关联剧集不正确');
 const stable=b.imageUrls.map(url=>stableUploadURL(ctx,url,pid));
 return tx(ctx.db,async db=>{await one(db,'SELECT id FROM admin_authorization_guard WHERE id=1 FOR UPDATE');
 if(b.requestId){const prior=await one(db,'SELECT * FROM ticket WHERE person_id=? AND site_id=? AND request_key=?',[pid,req.site.id,b.requestId]);if(prior){if(prior.type!==b.type||prior.description!==b.description||String(prior.contact??'')!==(b.contact??'')||String(prior.order_no??'')!==(b.orderNo??'')||String(prior.drama_id??'')!==(b.dramaId??'')||String(prior.episode_id??'')!==(b.episodeId??'')||JSON.stringify(json(prior.image_urls))!==JSON.stringify(stable))fail(409,'REQUEST_ID_CONFLICT','本次提交内容已变化，请重新提交');return {id:str(prior.id),ticketNo:str(prior.ticket_no),status:'open'};}}
 const recent=await one(db,'SELECT ticket_no FROM ticket WHERE person_id=? AND created_at>DATE_SUB(UTC_TIMESTAMP(),INTERVAL 30 SECOND) LIMIT 1',[pid]);if(recent)fail(429,'TICKET_COOLDOWN','请在30秒后再次提交');const tid=id(),ticketNo=`T${Date.now()}${id().slice(-6)}`;
 await exec(db,'INSERT INTO ticket(id,ticket_no,person_id,site_id,type,description,contact,image_urls,drama_id,episode_id,order_no,agreement_version,request_key) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',[tid,ticketNo,pid,req.site.id,b.type,b.description,b.contact??null,JSON.stringify(stable),b.dramaId??null,b.episodeId??null,b.orderNo??null,'current',b.requestId??null]);return {id:tid,ticketNo,status:'open'};});});
 app.post('/api/v1/uploads/prepare',req=>prepareUpload(ctx,req));
}

export {ticketView,validateTicketLink,recordRefundOutcome} from './tickets.js';
