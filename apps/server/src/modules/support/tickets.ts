import {z} from 'zod';
import {type Context,type Row,type Sql,rows,one,exec,tx,id,str,num,json,object,iso,hash,required,fail} from '../../core.js';
import {domain} from '../../platform/domain-db.js';
import {refreshUploadURL,stableUploadURL} from '../../platform/storage.js';
export const ticketId=z.string().regex(/^\d{1,20}$/);
export const messageSchema=z.object({requestId:z.uuid(),text:z.string().trim().min(1).max(200),imageUrls:z.array(z.url()).max(3).default([])}).strict();
export async function ownedTicket(ctx:Context,pid:string,siteId:string,id:string){return required(await one(domain(ctx,'admin').db,'SELECT * FROM ticket WHERE id=? AND person_id=? AND site_id=?',[id,pid,siteId]));}
export async function ticketBusiness(ctx:Context,ticketId:string,publicView=false){
 const approvals=await rows(domain(ctx,'admin').db,'SELECT * FROM approval WHERE ticket_id=? ORDER BY created_at,id',[ticketId]);
 return Promise.all(approvals.map(async a=>{const payload=object(a.payload);let summary=a.kind==='coin_grant'?`补偿 ${num(payload.amount)} K币`:`补偿 ${num(payload.days??0)} 天会员`,executionStatus=str(a.execution_status),updatedAt=iso(a.updated_at)??iso(a.created_at)??new Date(0).toISOString();if(a.kind==='refund'){const order=await one(domain(ctx,'assets').db,'SELECT amount_fen,status,updated_at FROM commerce_order WHERE id=?',[a.target_id]);summary=`整单退款 ¥${(num(order?.amount_fen??0)/100).toFixed(2)}`;const receipt=await one(domain(ctx,'assets').db,'SELECT restored FROM refund_entitlement_adjustment WHERE id=?',[a.id]);if(a.status==='approved'&&order&&receipt&&!num(receipt.restored)){if(order.status==='REFUNDED')executionStatus='completed';else if(order.status==='REFUNDING')executionStatus='processing';if(order.updated_at&&(iso(order.updated_at)??'')>updatedAt)updatedAt=iso(order.updated_at)!;}}
 return {id:str(a.id),kind:str(a.kind),summary,status:str(a.status),executionStatus,createdAt:iso(a.created_at),updatedAt,...(publicView?{}:{decisionReason:a.decision_reason??null})};}));
}
export async function ticketView(ctx:Context,row:Row,publicView=false):Promise<Row>{
 const records=await rows(domain(ctx,'admin').db,'SELECT m.*,u.username actor_name FROM ticket_message m LEFT JOIN admin_user u ON m.author=\'support\' AND u.id=m.actor_id WHERE m.ticket_id=? ORDER BY m.created_at,m.id',[row.id]);
 const history=Array.isArray(json(row.history))?json(row.history) as Row[]:[];
 const legacy=history.filter(h=>h.reply).map((h,i)=>({id:`legacy-${i}`,author:'support',text:str(h.reply),imageUrls:[] as string[],createdAt:typeof h.at==='string'?h.at:iso(row.updated_at),...(publicView?{}:{actorName:h.actorName??null})}));
 if(!legacy.length&&row.reply&&!records.length)legacy.push({id:'legacy-reply',author:'support',text:str(row.reply),imageUrls:[],createdAt:iso(row.updated_at)});
 const messages=[...legacy,...records.map(m=>({id:str(m.id),author:str(m.author),text:str(m.text),imageUrls:z.array(z.string()).parse(json(m.image_urls)).map(url=>refreshUploadURL(ctx,url)),createdAt:iso(m.created_at),...(publicView?{}:{actorName:m.actor_name??null})}))];
 const business=await ticketBusiness(ctx,str(row.id),publicView);
 const updatedAt=[iso(row.updated_at),...business.map(b=>b.updatedAt)].sort().at(-1)!;
 const activity=await ticketActivity(ctx,str(row.id));const readToken=str(activity.read_token);
 const unread=!!num(activity.has_updates)&&row.user_read_token!==readToken;
 const shared={messages,business,version:num(row.version),unread,readToken};
 if(publicView)return {...shared,id:str(row.id),ticketNo:str(row.ticket_no),type:str(row.type),description:str(row.description),imageUrls:z.array(z.string()).parse(json(row.image_urls)).map(url=>refreshUploadURL(ctx,url)),status:row.status==='closed'?'resolved':str(row.status),createdAt:iso(row.created_at),updatedAt};
 const {priority,assignee_id,assignee_name,user_read_token,request_key,...rest}=row;
 return {...rest,...shared,id:str(row.id),status:row.status==='closed'?'resolved':row.status,created_at:iso(row.created_at),updated_at:updatedAt,image_urls:z.array(z.string()).parse(json(row.image_urls)).map(url=>refreshUploadURL(ctx,url))};
}
export async function appendUserMessage(ctx:Context,pid:string,siteId:string,tid:string,body:unknown){const b=messageSchema.parse(body);const stable=b.imageUrls.map(url=>stableUploadURL(ctx,url,pid));const fingerprint=hash(JSON.stringify([b.text,stable]));const db=domain(ctx,'admin').db;return tx(db,async db=>{const t=required(await one(db,'SELECT * FROM ticket WHERE id=? AND person_id=? AND site_id=? FOR UPDATE',[tid,pid,siteId]));const prior=await one(db,"SELECT * FROM ticket_message WHERE ticket_id=? AND author='user' AND actor_id=? AND request_key=?",[tid,pid,b.requestId]);if(prior){if(prior.request_fingerprint!==fingerprint)fail(409,'REQUEST_ID_CONFLICT','请重新提交本次补充');return {ok:true};}const oldHistory=Array.isArray(json(t.history))?json(t.history) as Row[]:[];if(t.reply&&!oldHistory.some(h=>h.reply)&&!await one(db,'SELECT id FROM ticket_message WHERE ticket_id=? LIMIT 1',[tid])){oldHistory.push({reply:t.reply,status:t.status,at:iso(t.updated_at),legacy:true});await exec(db,'UPDATE ticket SET history=? WHERE id=?',[JSON.stringify(oldHistory),tid]);}await exec(db,"INSERT INTO ticket_message(id,ticket_id,author,actor_id,text,image_urls,request_key,request_fingerprint) VALUES(?,?,'user',?,?,?,?,?)",[id(),tid,pid,b.text,JSON.stringify(stable),b.requestId,fingerprint]);await exec(db,"UPDATE ticket SET status='open',version=version+1 WHERE id=?",[t.id]);return {ok:true};});}
export async function validateTicketLink(ctx:Context,tid:string,pid:string,siteId:string){const t=required(await one(domain(ctx,'admin').db,'SELECT id,person_id,site_id FROM ticket WHERE id=?',[tid]));if(str(t.person_id)!==pid||str(t.site_id)!==siteId)fail(400,'TICKET_LINK_INVALID','请选择本反馈用户及所属站点的业务');return t;}
const activitySQL=`SELECT t.*,GREATEST(t.updated_at,COALESCE(a.business_at,t.updated_at)) activity_at,
 SHA2(CONCAT(COALESCE(m.support_at,''),':',COALESCE(m.n,0),':',COALESCE(a.business_at,''),':',COALESCE(a.n,0),':',COALESCE(a.signature,0),':',COALESCE(t.reply,'')),256) read_token,
 (COALESCE(m.n,0)>0 OR COALESCE(a.n,0)>0 OR t.reply IS NOT NULL) has_updates
 FROM ticket t LEFT JOIN (SELECT ticket_id,MAX(created_at) support_at,COUNT(*) n FROM ticket_message WHERE author='support' GROUP BY ticket_id) m ON m.ticket_id=t.id
 LEFT JOIN (SELECT ticket_id,MAX(updated_at) business_at,COUNT(*) n,SUM(CRC32(CONCAT(id,':',status,':',execution_status))) signature FROM approval WHERE ticket_id IS NOT NULL GROUP BY ticket_id) a ON a.ticket_id=t.id`;
export async function ticketActivity(ctx:Context,tid:string){return required(await one(domain(ctx,'admin').db,activitySQL+' WHERE t.id=?',[tid]));}
export async function listUserTickets(ctx:Context,pid:string,siteId:string,cursor?:string){
 const db=domain(ctx,'admin').db;let after:{at:string;id:string}|undefined;
 if(cursor){try{after=z.object({at:z.iso.datetime(),id:ticketId}).parse(JSON.parse(Buffer.from(cursor,'base64url').toString()));}catch{fail(400,'INVALID_CURSOR','请刷新反馈列表');}}
 const page=await rows(db,`SELECT * FROM (${activitySQL} WHERE t.person_id=? AND t.site_id=?) activity ${after?'WHERE (activity_at<? OR (activity_at=? AND id<?))':''} ORDER BY activity_at DESC,id DESC LIMIT 31`,[pid,siteId,...(after?[new Date(after.at),new Date(after.at),after.id]:[])]);
 const count=required(await one(db,`SELECT COUNT(*) n FROM (${activitySQL} WHERE t.person_id=? AND t.site_id=?) activity WHERE has_updates=1 AND (user_read_token IS NULL OR user_read_token<>read_token)`,[pid,siteId]));
 const items=page.slice(0,30).map(row=>({id:str(row.id),ticketNo:str(row.ticket_no),type:str(row.type),description:str(row.description),imageUrls:[],status:row.status==='closed'?'resolved':str(row.status),createdAt:iso(row.created_at),updatedAt:iso(row.activity_at),version:num(row.version),unread:!!num(row.has_updates)&&row.user_read_token!==row.read_token,readToken:str(row.read_token),messages:[],business:[]}));
 const last=page[29];return {items,nextCursor:page.length>30&&last?Buffer.from(JSON.stringify({at:iso(last.activity_at),id:str(last.id)})).toString('base64url'):null,unreadCount:num(count.n)};
}
export async function recordRefundOutcome(ctx:Context,orderId:string){const refund=await one(domain(ctx,'assets').db,"SELECT id FROM refund WHERE order_id=? AND status='completed'",[orderId]);if(refund)await exec(domain(ctx,'admin').db,"UPDATE approval SET execution_status='completed',execution_error=NULL WHERE id=? AND kind='refund' AND status='approved' AND execution_status<>'completed'",[refund.id]);}
