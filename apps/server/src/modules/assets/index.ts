import {insertWithGeneratedIds,retryGeneratedIds} from '../../platform/generated-identifiers.js';
import {selectMerchant} from './merchant-pool.js';
import {resolveProductPages} from '@drama/contracts';
import {resolveProductSelection} from '../../platform/product-selection.js';
import {withAssetMutation} from './mutation.js';
import {walletLock,expire,credit} from './wallet.js';
export {walletLock,expire,credit} from './wallet.js';
import {compensationRecords,publicCompensation,shiftCompensationPeriods} from './compensation.js';
export {executeCompensation,compensationRecords} from './compensation.js';
import {episodeIsFree} from '../../platform/episode-pricing.js';
import { recordRewardDevice, rewardDevice } from './device-risk.js';
import { domain } from '../../platform/domain-db.js';
import type { FastifyInstance } from 'fastify';
import type { PoolConnection } from 'mysql2/promise';
import { z } from 'zod';
import { AccessSchema, ProductSchema, OrderSchema, ContextSchema, MeSchema, type Access } from '@drama/contracts';
import { type Context, type Site, type Row, type Sql, rows, one, exec, tx, id, num, str, bool, json, object, iso, fail, person, required, params, query, enqueue } from '../../core.js';
import { episodeForAccess, playback } from '../catalog/index.js';
import { hasPhone, ensureActive, identityProfile, updateIdentityProfile, merchantById, paidTemplateForPerson } from '../identity/index.js';

import { paymentAdapter, type PaymentResult } from '../../platform/payment.js';
export function productDTO(row:Row) {return ProductSchema.parse({id:str(row.id),title:row.title,kind:row.kind,priceFen:num(row.price_fen),coinBase:num(row.coin_base),coinBonus:num(row.coin_bonus),memberDays:num(row.member_days),firstCharge:bool(row.is_first_charge),tag:row.tag??null});}
export function orderDTO(row:Row) {return OrderSchema.parse({orderNo:str(row.order_no),status:row.status,product:json(row.product_snapshot),amountFen:num(row.amount_fen),createdAt:iso(row.created_at),expiresAt:iso(row.expires_at),creditedAt:iso(row.credited_at),context:json(row.context),payment:json(row.payment)});}
async function accessIn(ctx:Context,db:Sql,site:Site,pid:string,episodeId:string,row:Row,profile:Awaited<ReturnType<typeof identityProfile>>,preferredCodec:'h264'|'h265'='h264',quality:'720p'|'540p'='720p'):Promise<Access> {const account=required(await one(db,'SELECT * FROM wallet WHERE person_id=?',[pid]));const bought=await one(db,'SELECT episode_id FROM episode_entitlement WHERE person_id=? AND episode_id=?',[pid,episodeId]);const member=bool(row.member_allowed)&&await one(db,'SELECT person_id FROM member_entitlement WHERE person_id=? AND expires_at>UTC_TIMESTAMP()',[pid]);const isFree=episodeIsFree(row,num(row.episode_no));const siteVisible=row.site_status==='active'&&(!row.starts_at||new Date(str(row.starts_at)).getTime()<=Date.now())&&(!row.ends_at||new Date(str(row.ends_at)).getTime()>Date.now());
 const access=isFree?'free':bought?'purchased':member?'member':'locked';if(!siteVisible&&!bought&&!row.history_allowed)fail(404,'EPISODE_UNAVAILABLE','该剧未在本站提供');
 const usable=required(await one(db,'SELECT COALESCE(SUM(remaining),0) balance FROM coin_lot WHERE person_id=? AND remaining>0 AND (expires_at IS NULL OR expires_at>UTC_TIMESTAMP())',[pid]));
 return AccessSchema.parse({access,price:num(row.price_override??row.unit_price_coin),balance:num(usable.balance),autoUnlock:profile.autoUnlock,phoneBound:profile.phoneBound,unlockMethods:access==='locked'&&!bool(account.frozen)&&num(account.debt)===0?['coin']:[],playback:access==='locked'?null:playback(ctx,row,pid,preferredCodec,quality)});
}
export async function access(ctx:Context,site:Site,pid:string,episodeId:string,preferredCodec:'h264'|'h265'='h264',quality:'720p'|'540p'='720p'){ctx=domain(ctx,'assets');const episode=await episodeForAccess(ctx,site,episodeId),profile=await identityProfile(ctx,pid);await exec(ctx.db,'INSERT IGNORE INTO wallet(person_id) VALUES(?)',[pid]);episode.history_allowed=ctx.queries.dramaAccessible?await ctx.queries.dramaAccessible(pid,str(episode.drama_id)):false;return accessIn(ctx,ctx.db,site,pid,episodeId,episode,profile,preferredCodec,quality);}
export async function me(ctx:Context,pid:string){ctx=domain(ctx,'assets');const profile=await identityProfile(ctx,pid);await exec(ctx.db,'INSERT IGNORE INTO wallet(person_id) VALUES(?)',[pid]);const row=required(await one(ctx.db,'SELECT w.*,m.expires_at FROM wallet w LEFT JOIN member_entitlement m ON m.person_id=w.person_id WHERE w.person_id=?',[pid]));const lots=required(await one(ctx.db,"SELECT COALESCE(SUM(CASE WHEN expires_at IS NULL OR expires_at>UTC_TIMESTAMP() THEN remaining ELSE 0 END),0) balance,COALESCE(SUM(CASE WHEN kind IN ('bonus','reward') AND expires_at>UTC_TIMESTAMP() THEN remaining ELSE 0 END),0) bonus FROM coin_lot WHERE person_id=?",[pid]));return MeSchema.parse({...profile,balance:num(lots.balance),bonusBalance:num(lots.bonus),memberUntil:iso(row.expires_at),frozen:bool(row.frozen),debt:num(row.debt)});}
export async function applyPayment(ctx:Context,result:PaymentResult,notification:unknown=null) {
 ctx=domain(ctx,'assets');
 const confirmed=await tx(ctx.db,async db=>{
  const unlocked=required(await one(db,'SELECT person_id FROM commerce_order WHERE order_no=?',[result.orderNo]));await walletLock(db,str(unlocked.person_id));let order=required(await one(db,'SELECT * FROM commerce_order WHERE order_no=? FOR UPDATE',[result.orderNo]));if(str(order.person_id)!==str(unlocked.person_id))fail(409,'IDENTITY_CHANGED_RETRY','身份合并后请重试支付确认');
  if(str(order.merchant_id)!==result.merchantId||num(order.amount_fen)!==result.amountFen)fail(409,'PAYMENT_MISMATCH','支付金额或商户不匹配');
  if(result.status!=='PAID')return order;
  if(order.channel_trade_no&&str(order.channel_trade_no)!==result.tradeNo)fail(409,'PAYMENT_TRADE_MISMATCH','渠道交易号不匹配');
  if(['CREDITED','REFUNDING','REFUNDED'].includes(str(order.status)))return order;
  await exec(db,"UPDATE commerce_order SET status='PAID',paid_at=COALESCE(paid_at,UTC_TIMESTAMP(3)),channel_trade_no=? WHERE id=?",[result.tradeNo,order.id]);
  if(!order.paid_at)await exec(db,"INSERT INTO payment_attempt(id,order_id,status,channel_trade_no,raw_notify) VALUES(?,?,'PAID',?,?)",[id(),order.id,result.tradeNo,JSON.stringify(notification)]);
  order=required(await one(db,'SELECT * FROM commerce_order WHERE id=?',[order.id]));
  const attribution=object(order.attribution_snapshot??{});const current=attribution.version===2?(object(attribution.paymentTemplate??{}).channelId&&attribution.visit&&typeof attribution.visit==='object'?object(attribution.visit):null):attribution.current&&typeof attribution.current==='object'?object(attribution.current):null;const eventId=`payment:${result.orderNo}`;await enqueue(db,'conversion.payment',eventId,{eventId,personId:str(order.person_id),siteId:str(order.site_id),agentId:str(order.agent_id),channelId:current?.channelId?str(current.channelId):null,promoLinkId:current?.linkId?str(current.linkId):null,clickId:current?.clickId?str(current.clickId):null,occurredAt:iso(order.paid_at)!,orderNo:result.orderNo,amountFen:num(order.amount_fen)});
  await enqueue(db,'order.fulfill',`fulfill:${str(order.id)}`,{orderNo:result.orderNo});
  return order;
 });
 if(result.status!=='PAID'||['CREDITED','REFUNDING','REFUNDED'].includes(str(confirmed.status)))return orderDTO(confirmed);
 try{return await fulfillOrder(ctx,result.orderNo);}catch{return orderDTO(confirmed);}
}
export async function fulfillOrder(ctx:Context,orderNo:string){
 ctx=domain(ctx,'assets');
 // Persist verified payment and its outbox event before fulfillment, so fulfillment failures cannot erase a paid conversion.
 return tx(ctx.db,async db=>{
  const unlocked=required(await one(db,'SELECT person_id FROM commerce_order WHERE order_no=?',[orderNo]));await walletLock(db,str(unlocked.person_id));const order=required(await one(db,'SELECT * FROM commerce_order WHERE order_no=? FOR UPDATE',[orderNo]));if(str(order.person_id)!==str(unlocked.person_id))fail(409,'IDENTITY_CHANGED_RETRY','身份合并后请重试权益发放');
  if(['CREDITED','REFUNDING','REFUNDED'].includes(str(order.status)))return orderDTO(order);
  if(!order.paid_at||!['PAID','CREDIT_FAILED'].includes(str(order.status)))fail(409,'PAYMENT_NOT_CONFIRMED','订单尚未确认支付成功');
 const p=ProductSchema.parse(json(order.product_snapshot));const site={id:str(order.site_id),agentId:str(order.agent_id)};
 await credit(db,{personId:str(order.person_id),amount:p.coinBase,kind:'paid',sourceType:'order',sourceId:str(order.id),site});
 await credit(db,{personId:str(order.person_id),amount:p.coinBonus,kind:'bonus',sourceType:'order',sourceId:str(order.id),site,expiresAt:new Date(Date.now()+30*86400000)});
 if(p.kind==='member'){const current=await one(db,'SELECT expires_at FROM member_entitlement WHERE person_id=? FOR UPDATE',[order.person_id]);const startsAt=new Date(Math.max(Date.now(),current?new Date(str(current.expires_at)).getTime():0));const endsAt=new Date(startsAt.getTime()+p.memberDays*86400000);const added=await exec(db,'INSERT IGNORE INTO member_period(id,person_id,order_id,days,starts_at,ends_at) VALUES(?,?,?,?,?,?)',[id(),order.person_id,order.id,p.memberDays,startsAt,endsAt]);if(added)await exec(db,'INSERT INTO member_entitlement(person_id,expires_at) VALUES(?,?) ON DUPLICATE KEY UPDATE expires_at=VALUES(expires_at)',[order.person_id,endsAt]);}
 await exec(db,"UPDATE commerce_order SET status='CREDITED',credited_at=UTC_TIMESTAMP(3) WHERE id=?",[order.id]);await enqueue(db,'order.credited',`credited:${str(order.id)}`,{orderNo:orderNo,personId:str(order.person_id)});return orderDTO(required(await one(db,'SELECT * FROM commerce_order WHERE id=?',[order.id])));
 });
}
export async function checkOrder(ctx:Context,orderNo:string,pid?:string) {
 ctx=domain(ctx,'assets');
 const checked=await tx(ctx.db,async db=>{
  const order=required(await one(db,'SELECT * FROM commerce_order WHERE order_no=?'+(pid?' AND person_id=?':'')+' FOR UPDATE',pid?[orderNo,pid]:[orderNo]));
  if(['CREDITED','REFUNDING','REFUNDED','CLOSED'].includes(str(order.status)))return {order,result:null};
  if(order.paid_at&&['PAID','CREDIT_FAILED'].includes(str(order.status)))return {order,result:null};
  const adapter=paymentAdapter(ctx,{id:order.merchant_id,...object(order.merchant_snapshot)});
  const validate=(result:PaymentResult)=>{if(result.orderNo!==str(order.order_no)||result.merchantId!==str(order.merchant_id)||result.amountFen!==num(order.amount_fen))fail(409,'PAYMENT_MISMATCH','查单结果与当前订单不匹配');return result;};
  let result=validate(await adapter.query(order));
  if(result.status==='UNPAID'&&new Date(str(order.expires_at)).getTime()<=Date.now()){await adapter.close(order);result=validate(await adapter.query(order));}
  if(result.status==='CLOSED')await exec(db,"UPDATE commerce_order SET status='CLOSED' WHERE id=? AND status IN ('CREATED','PAYING')",[order.id]);
  return {order:required(await one(db,'SELECT * FROM commerce_order WHERE id=?',[order.id])),result};
 });
 if(checked.order.paid_at&&['PAID','CREDIT_FAILED'].includes(str(checked.order.status)))return fulfillOrder(ctx,orderNo);
 return checked.result?.status==='PAID'?applyPayment(ctx,checked.result):orderDTO(checked.order);
}
export {requestRefund,refundPreview} from './refunds.js';
export {merchantSummary} from './merchant-pool.js';
export async function reward(ctx:Context,pid:string,site:Site,type:string,key:string,amount:number,work:(db:PoolConnection)=>Promise<void>,deviceHash?:string) {ctx=domain(ctx,'assets');return withAssetMutation(ctx,{personId:pid,siteId:site.id,agentId:site.agentId},async db=>{const account=await walletLock(db,pid);if(bool(account.frozen))fail(409,'WALLET_FROZEN','账户已冻结');await expire(db,pid,site);if(await one(db,'SELECT person_id FROM reward_grant WHERE person_id=? AND type=? AND source_key=?',[pid,type,key]))return {reward:0,balance:num(required(await one(db,'SELECT balance FROM wallet WHERE person_id=?',[pid])).balance)};if(deviceHash&&amount>0)await recordRewardDevice(db,deviceHash,pid,site.id);await work(db);await exec(db,'INSERT INTO reward_grant(person_id,type,source_key,amount) VALUES(?,?,?,?)',[pid,type,key,amount]);await credit(db,{personId:pid,amount,kind:'reward',sourceType:type,sourceId:`${pid}:${key}`,site,expiresAt:new Date(Date.now()+30*86400000)});return {reward:amount,balance:num(required(await one(db,'SELECT balance FROM wallet WHERE person_id=?',[pid])).balance)};});}

async function paymentForOrder(ctx:Context,order:Row,openid:string){
 const current=await tx(ctx.db,async db=>{
  const locked=required(await one(db,'SELECT * FROM commerce_order WHERE id=? FOR UPDATE',[order.id]));
  if(new Date(str(locked.expires_at)).getTime()<=Date.now()||locked.payment||!['CREATED','PAYING'].includes(str(locked.status)))return locked;
  const merchant={id:locked.merchant_id,...object(locked.merchant_snapshot)};
  const payment=await paymentAdapter(ctx,merchant).create({...locked,payer_openid:openid});
  await exec(db,"UPDATE commerce_order SET payment=?,status='PAYING' WHERE id=? AND status='CREATED'",[JSON.stringify(payment),locked.id]);
  return required(await one(db,'SELECT * FROM commerce_order WHERE id=?',[locked.id]));
 });
 return new Date(str(current.expires_at)).getTime()<=Date.now()?checkOrder(ctx,str(current.order_no),str(current.person_id)):orderDTO(current);
}
export async function registerAssets(app:FastifyInstance,ctx:Context){ctx=domain(ctx,'assets');
 app.get('/api/v1/compensations',async req=>({items:(await compensationRecords(ctx,{personId:person(req).personId})).map(publicCompensation)}));
 app.post('/api/v1/payment/confirm',async req=>{person(req);z.object({agreementVersion:z.string(),guardianConfirmed:z.boolean(),acknowledged:z.literal(true)}).strict().parse(req.body);return {ok:true,expiresAt:new Date(Date.now()+30*60000).toISOString()};});
 app.get('/api/v1/me',req=>me(ctx,person(req).personId));
 const updateMe=async (req:import('fastify').FastifyRequest)=>{const p=person(req);const b=z.object({nickname:z.string().min(1).max(80).optional(),avatarUrl:z.url().max(1000).optional(),autoUnlock:z.boolean().optional(),autoExplained:z.boolean().optional(),autoPlay:z.boolean().optional()}).strict().parse(req.body);await updateIdentityProfile(ctx,p.personId,b);return me(ctx,p.personId);};
 app.patch('/api/v1/me',updateMe);
 app.post('/api/v1/me',async req=>{if(req.headers['x-http-method-override']!=='PATCH')fail(405,'METHOD_NOT_ALLOWED','不支持此请求');return updateMe(req);});
 app.get('/api/v1/products',async req=>{const p=person(req);const bought=await one(ctx.db,"SELECT id FROM commerce_order WHERE person_id=? AND (paid_at IS NOT NULL OR (status IN ('CREATED','PAYING','PAID','CREDITED','CREDIT_FAILED','REFUNDING','REFUNDED') AND JSON_EXTRACT(product_snapshot,'$.firstCharge')=TRUE)) LIMIT 1",[p.personId]);const template=await paidTemplateForPerson(ctx,p.personId,req.site.id,req.headers['x-visit-token']);const selection=resolveProductSelection(req.site.config,template.productIds,template.productPages);const available=selection.ids.length?await rows(ctx.db,`SELECT * FROM product WHERE id IN (${selection.ids.map(()=>'?').join(',')}) AND status='active' AND (?=0 OR is_first_charge=0)`,[...selection.ids,bought?1:0]):[];const byId=new Map(available.map(row=>[str(row.id),row]));const items=selection.ids.flatMap(id=>{const row=byId.get(id);return row?[productDTO(row)]:[]});const pages=resolveProductPages(items,selection.pages,selection.recommended);return {template:template.channelId?{channelId:template.channelId}:null,pages,items:items.map(item=>({...item,recommended:item.id===pages.all.defaultProductId}))};});
 app.get('/api/v1/episodes/:id/access',req=>access(ctx,req.site,person(req).personId,required(params(req).id),z.enum(['h264','h265']).parse(query(req).codec??'h264'),z.enum(['720p','540p']).parse(query(req).quality??'720p')));
 app.post('/api/v1/episodes/:id/unlock',async req=>{const p=person(req);const b=z.object({method:z.enum(['coin','ad']),codec:z.enum(['h264','h265']).default('h264'),quality:z.enum(['720p','540p']).default('720p')}).strict().parse(req.body);if(b.method!=='coin')fail(400,'UNLOCK_METHOD_DISABLED','该解锁方式尚未启用');await ensureActive(ctx,p.personId);const episodeId=required(params(req).id);const row=await episodeForAccess(ctx,req.site,episodeId);const profile=await identityProfile(ctx,p.personId);row.history_allowed=ctx.queries.dramaAccessible?await ctx.queries.dramaAccessible(p.personId,str(row.drama_id)):false;
 return withAssetMutation(ctx,{personId:p.personId,siteId:req.site.id,agentId:req.site.agentId},async db=>{const account=await walletLock(db,p.personId);await expire(db,p.personId,req.site);const current=await accessIn(ctx,db,req.site,p.personId,episodeId,row,profile,b.codec,b.quality);if(current.access!=='locked')return current;if(bool(account.frozen)||num(account.debt)>0)fail(409,'WALLET_FROZEN','账户存在待处理欠款');if(req.site.config.requirePhone!==false&&!current.phoneBound)fail(403,'PHONE_REQUIRED','购买前请授权手机号');if(current.balance<current.price)fail(409,'INSUFFICIENT','K币余额不足');const ledgerId=id();const lots=await rows(db,'SELECT * FROM coin_lot WHERE person_id=? AND remaining>0 AND (expires_at IS NULL OR expires_at>UTC_TIMESTAMP()) ORDER BY expires_at IS NULL,expires_at,id FOR UPDATE',[p.personId]);let remaining=current.price;for(const lot of lots){if(!remaining)break;const take=Math.min(remaining,num(lot.remaining));await exec(db,'UPDATE coin_lot SET remaining=remaining-? WHERE id=?',[take,lot.id]);await exec(db,'INSERT INTO coin_consumption(person_id,ledger_id,lot_id,amount) VALUES(?,?,?,?)',[p.personId,ledgerId,lot.id,take]);remaining-=take;}if(remaining)fail(409,'INSUFFICIENT','可用K币不足');await exec(db,'UPDATE wallet SET balance=balance-?,version=version+1 WHERE person_id=?',[current.price,p.personId]);await exec(db,"INSERT INTO coin_ledger(id,person_id,delta,balance_after,type,ref_type,ref_id,site_id,agent_id) VALUES(?,?,?,?,'consume','episode',?,?,?)",[ledgerId,p.personId,-current.price,current.balance-current.price,episodeId,req.site.id,req.site.agentId]);await exec(db,"INSERT INTO episode_entitlement(person_id,episode_id,drama_id,source,ledger_id,site_id,price_coin) VALUES(?,?,?,'coin',?,?,?)",[p.personId,episodeId,row.drama_id,ledgerId,req.site.id,current.price]);await enqueue(db,'episode.unlocked',`unlock:${p.personId}:${episodeId}`,{personId:p.personId,siteId:req.site.id,agentId:req.site.agentId,episodeId,occurredAt:new Date().toISOString()});return accessIn(ctx,db,req.site,p.personId,episodeId,row,profile,b.codec,b.quality);});
 });
 app.post('/api/v1/orders',async req=>{const p=person(req);const b=z.object({productId:z.string().min(1),idempotencyKey:z.string().min(8).max(100),platform:z.enum(['android','ios','pc']),context:ContextSchema}).strict().parse(req.body);await ensureActive(ctx,p.personId);const priorOrder=await one(ctx.db,'SELECT * FROM commerce_order WHERE person_id=? AND idempotency_key=?',[p.personId,b.idempotencyKey]);if(priorOrder){if(str(priorOrder.product_id)!==b.productId||str(priorOrder.site_id)!==req.site.id||str(priorOrder.platform)!==b.platform)fail(409,'IDEMPOTENCY_CONFLICT','相同请求标识不能用于不同订单');return paymentForOrder(ctx,priorOrder,p.openid);}const template=await paidTemplateForPerson(ctx,p.personId,req.site.id,req.headers['x-visit-token']);const allowedProducts=resolveProductSelection(req.site.config,null,null).ids;const selection=resolveProductSelection(req.site.config,template.productIds,template.productPages);if(!selection.ids.includes(b.productId))fail(403,'PRODUCT_NOT_AVAILABLE','该商品未在当前站点或渠道销售');if(req.site.config.requirePhone!==false&&!await hasPhone(ctx,p.personId))fail(403,'PHONE_REQUIRED','付费前请授权手机号');
 const method=z.enum(['thirdparty_embed','wxpay_miniapp']).parse(req.site.config.payChannel??'thirdparty_embed');if(b.platform==='ios'&&method==='wxpay_miniapp')fail(403,'IOS_PAYMENT_UNAVAILABLE','iOS不支持该虚拟商品支付渠道');const attribution=template.attribution;
 const order=await retryGeneratedIds(()=>withAssetMutation(ctx,{personId:p.personId,siteId:req.site.id,agentId:req.site.agentId},async (db,identityConnection)=>{const account=await walletLock(db,p.personId);if(bool(account.frozen)||num(account.debt)>0)fail(409,'WALLET_FROZEN','账户存在待处理欠款');const previous=await one(db,'SELECT * FROM commerce_order WHERE person_id=? AND idempotency_key=?',[p.personId,b.idempotencyKey]);if(previous){if(str(previous.product_id)!==b.productId||str(previous.site_id)!==req.site.id||str(previous.platform)!==b.platform)fail(409,'IDEMPOTENCY_CONFLICT','相同请求标识不能用于不同订单');return previous;}const product=required(await one(db,"SELECT * FROM product WHERE id=? AND status='active' FOR SHARE",[b.productId]));if(bool(product.is_first_charge)&&await one(db,"SELECT id FROM commerce_order WHERE person_id=? AND (paid_at IS NOT NULL OR (status IN ('CREATED','PAYING','PAID','CREDITED','CREDIT_FAILED','REFUNDING','REFUNDED') AND JSON_EXTRACT(product_snapshot,'$.firstCharge')=TRUE))",[p.personId]))fail(409,'FIRST_CHARGE_USED','首充商品已购买或正在支付');const oid=id();const createdAt=new Date();const merchant=await selectMerchant(ctx,db,{channel:method,amountFen:num(product.price_fen),orderId:oid,createdAt,identityConnection});const orderNo=`D${Date.now()}${id().slice(-8)}`;await insertWithGeneratedIds(db,"INSERT INTO commerce_order(id,order_no,idempotency_key,person_id,site_id,agent_id,merchant_id,product_id,product_snapshot,merchant_snapshot,amount_fen,platform,pay_method,context,expires_at,attribution_link_id,attribution_snapshot,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,DATE_ADD(UTC_TIMESTAMP(3),INTERVAL 2 MINUTE),?,?,?)",[oid,orderNo,b.idempotencyKey,p.personId,req.site.id,req.site.agentId,merchant.id,b.productId,JSON.stringify(productDTO(product)),JSON.stringify({provider:merchant.provider,config:json(merchant.config)}),product.price_fen,b.platform,method,JSON.stringify(b.context),attribution.linkId,JSON.stringify({...attribution.snapshot,paymentTemplate:{channelId:template.channelId,productIds:template.productIds,siteProductIds:allowedProducts,recommendedProductId:selection.recommended}}),createdAt],['PRIMARY','order_no']);await enqueue(db,'order.reconcile',`reconcile:${oid}`,{orderNo},120);return required(await one(db,'SELECT * FROM commerce_order WHERE id=?',[oid]));}));
 return paymentForOrder(ctx,order,p.openid);
 });
 app.get('/api/v1/orders',async req=>({items:(await rows(ctx.db,'SELECT * FROM commerce_order WHERE person_id=? ORDER BY created_at DESC LIMIT 100',[person(req).personId])).map(orderDTO),nextCursor:null}));
 app.get('/api/v1/orders/:orderNo',async req=>orderDTO(required(await one(ctx.db,'SELECT * FROM commerce_order WHERE order_no=? AND person_id=?',[params(req).orderNo,person(req).personId]))));
 app.post('/api/v1/orders/:orderNo/check',req=>checkOrder(ctx,required(params(req).orderNo),person(req).personId));
 app.get('/api/v1/wallet/ledger',async req=>({items:(await rows(ctx.db,'SELECT * FROM coin_ledger WHERE person_id=? ORDER BY created_at DESC,id DESC LIMIT 100',[person(req).personId])).map(r=>({id:str(r.id),type:str(r.type),delta:num(r.delta),balanceAfter:num(r.balance_after),title:r.ref_type==='compensation'?'K币补偿':str(r.ref_type),createdAt:iso(r.created_at),siteId:str(r.site_id),agentId:str(r.agent_id)})),nextCursor:null}));
 app.post('/pay/notify/:merchantId',async req=>{const merchant=await merchantById(ctx,required(params(req).merchantId));const signature=typeof req.headers['x-pay-signature']==='string'?req.headers['x-pay-signature']:undefined;const result=await paymentAdapter(ctx,merchant).parseNotify(req.body,signature,str(merchant.id),{rawBody:req.rawBody,headers:req.headers});if(result.merchantId!==str(merchant.id))fail(409,'PAYMENT_MISMATCH','商户不匹配');await applyPayment(ctx,result,req.body);return {code:'SUCCESS'};});
}

export { transferMergeAssets, releaseMergeAssets } from './merge.js';

export async function expireDueCoins(ctx:Context){ctx=domain(ctx,'assets');const people=await rows(ctx.db,'SELECT DISTINCT person_id FROM coin_lot WHERE remaining>0 AND expires_at<=UTC_TIMESTAMP() LIMIT 1000');for(const person of people){const pid=str(person.person_id);await tx(ctx.db,async db=>{await walletLock(db,pid);const lot=await one(db,'SELECT site_id,agent_id FROM coin_lot WHERE person_id=? AND remaining>0 AND expires_at<=UTC_TIMESTAMP() LIMIT 1',[pid]);if(!lot)return;await expire(db,pid,{id:str(lot.site_id),agentId:str(lot.agent_id)});});}}
export async function orderAnalytics(ctx:Context,orderNo:string){ctx=domain(ctx,'assets');const order=required(await one(ctx.db,'SELECT * FROM commerce_order WHERE order_no=?',[orderNo]));const product=ProductSchema.parse(json(order.product_snapshot));const snapshot=object(order.attribution_snapshot??{}),current=snapshot.acquisition&&typeof snapshot.acquisition==='object'&&object(snapshot.acquisition).kind==='promotion'?object(snapshot.acquisition):snapshot.version===2?null:snapshot.first&&typeof snapshot.first==='object'?object(snapshot.first):null;return {attribution:{channelId:current?.channelId?str(current.channelId):null,promoLinkId:current?.linkId?str(current.linkId):null,clickId:current?.clickId?str(current.clickId):null,touchedAt:current?.at?str(current.at):null},creditedAt:iso(order.credited_at),personId:str(order.person_id),siteId:str(order.site_id),agentId:str(order.agent_id),amountFen:num(order.amount_fen),productKind:product.kind,paidAt:iso(order.paid_at)??iso(order.created_at)??new Date().toISOString()};}


export async function closeAccountAssets(ctx:Context,args:{deletionId:string;personId:string;siteId:string;agentId:string}){ctx=domain(ctx,'assets');await tx(ctx.db,async db=>{const wallet=await walletLock(db,args.personId);const key=`account-close:${args.deletionId}`;if(await one(db,'SELECT command_id FROM assets_management_receipt WHERE command_id=?',[key]))return;const unsettled=await one(db,"SELECT id FROM commerce_order WHERE person_id=? AND status IN ('CREATED','PAYING','PAID','CREDIT_FAILED','REFUNDING') LIMIT 1",[args.personId]);if(num(wallet.debt)>0||unsettled)fail(409,'ACCOUNT_UNSETTLED','注销前需处理未结订单或欠款');const balance=num(wallet.balance);if(balance){await exec(db,"INSERT INTO coin_ledger(id,person_id,delta,balance_after,type,ref_type,ref_id,site_id,agent_id) VALUES(?,?,?,0,'adjust','account_deletion',?,?,?)",[id(),args.personId,-balance,args.deletionId,args.siteId,args.agentId]);await exec(db,'UPDATE coin_lot SET remaining=0 WHERE person_id=?',[args.personId]);}await exec(db,'DELETE FROM reward_device_claim WHERE person_id=?',[args.personId]);await exec(db,'UPDATE wallet SET balance=0,frozen=TRUE,version=version+1 WHERE person_id=?',[args.personId]);await exec(db,'UPDATE member_entitlement SET expires_at=UTC_TIMESTAMP() WHERE person_id=?',[args.personId]);await exec(db,'INSERT INTO assets_management_receipt(command_id) VALUES(?)',[key]);await enqueue(db,'identity.erase',`identity-erase:${args.deletionId}`,{deletionId:args.deletionId});});}


export async function batchEpisodeAssets(ctx:Context,pid:string,episodeIds:string[]){ctx=domain(ctx,'assets');const purchased=episodeIds.length?await rows(ctx.db,`SELECT episode_id FROM episode_entitlement WHERE person_id=? AND episode_id IN (${episodeIds.map(()=>'?').join(',')})`,[pid,...episodeIds]):[];return {purchasedIds:purchased.map(row=>str(row.episode_id)),member:!!await one(ctx.db,'SELECT person_id FROM member_entitlement WHERE person_id=? AND expires_at>UTC_TIMESTAMP()',[pid])};}

export { assetsManagement } from './management.js';
export async function executeAssetAdjustment(ctx:Context,args:{approvalId:string;personId:string;delta:number;siteId:string;agentId:string}){
 if(!Number.isInteger(args.delta)||args.delta>=0)fail(400,'POSITIVE_ADJUSTMENT_DISABLED','余额扣减必须为负整数，发放请使用补偿申请');
 ctx=domain(ctx,'assets');const key=`adjust:${args.approvalId}`,requested=-args.delta;
 const result=async(db:Parameters<typeof one>[0])=>{const ledger=await one(db,"SELECT delta FROM coin_ledger WHERE ref_type='approval' AND ref_id=? AND person_id=? AND type='adjust'",[args.approvalId,args.personId]);const deducted=ledger?-num(ledger.delta):0;return {requested,deducted,undeducted:requested-deducted};};
 if(await one(ctx.db,'SELECT command_id FROM assets_management_receipt WHERE command_id=?',[key]))return result(ctx.db);
 const profile=await identityProfile(ctx,args.personId);if(profile.status!=='active')fail(409,'ADJUSTMENT_IDENTITY_INACTIVE','调账目标已合并、注销或正在处理中');
 return tx(ctx.db,async db=>{
  const wallet=await walletLock(db,args.personId);
  if(await one(db,'SELECT command_id FROM assets_management_receipt WHERE command_id=?',[key]))return result(db);
  if(bool(wallet.frozen)||num(wallet.debt)>0)fail(409,'WALLET_FROZEN','账户冻结或欠款处理中，不能执行此调账');
  await expire(db,args.personId,{id:args.siteId,agentId:args.agentId});
  const current=required(await one(db,'SELECT balance FROM wallet WHERE person_id=?',[args.personId]));
  const lots=await rows(db,'SELECT * FROM coin_lot WHERE person_id=? AND remaining>0 ORDER BY expires_at IS NULL,expires_at,id FOR UPDATE',[args.personId]);
  const deducted=Math.min(requested,num(current.balance));let need=deducted;
  for(const lot of lots){if(!need)break;const take=Math.min(need,num(lot.remaining));await exec(db,'UPDATE coin_lot SET remaining=remaining-? WHERE id=?',[take,lot.id]);need-=take;}
  if(need)fail(409,'WALLET_INCONSISTENT','账户余额与可用K币不一致，请核查');
  if(deducted){await exec(db,'UPDATE wallet SET balance=balance-?,version=version+1 WHERE person_id=?',[deducted,args.personId]);await exec(db,"INSERT INTO coin_ledger(id,person_id,delta,balance_after,type,ref_type,ref_id,site_id,agent_id) VALUES(?,?,?,?,'adjust','approval',?,?,?)",[id(),args.personId,-deducted,num(current.balance)-deducted,args.approvalId,args.siteId,args.agentId]);}
  await exec(db,'INSERT INTO assets_management_receipt(command_id) VALUES(?)',[key]);
  return {requested,deducted,undeducted:requested-deducted};
 });
}
export * from './management.js';
export async function assetSummary(ctx:Context,personId:string){ctx=domain(ctx,'assets');const wallet=await one(ctx.db,'SELECT balance,debt FROM wallet WHERE person_id=?',[personId]);let hasAssets=wallet&&(num(wallet.balance)>0||num(wallet.debt)>0)?true:false;for(const table of ['episode_entitlement','member_period','coin_lot','commerce_order'])if(!hasAssets&&await one(ctx.db,`SELECT person_id FROM ${table} WHERE person_id=? LIMIT 1`,[personId]))hasAssets=true;if(!hasAssets&&await one(ctx.db,'SELECT person_id FROM member_entitlement WHERE person_id=? AND expires_at>UTC_TIMESTAMP()',[personId]))hasAssets=true;return {hasAssets,balance:wallet?num(wallet.balance):0,debt:wallet?num(wallet.debt):0,unsettled:!!await one(ctx.db,"SELECT id FROM commerce_order WHERE person_id=? AND status IN ('CREATED','PAYING','PAID','CREDIT_FAILED','REFUNDING') LIMIT 1",[personId])};}
export async function ownsDrama(ctx:Context,personId:string,dramaId:string){ctx=domain(ctx,'assets');return !!await one(ctx.db,'SELECT episode_id FROM episode_entitlement WHERE person_id=? AND drama_id=? LIMIT 1',[personId,dramaId]);}
export async function ownsOrder(ctx:Context,personId:string,orderNo:string){ctx=domain(ctx,'assets');return !!await one(ctx.db,'SELECT id FROM commerce_order WHERE person_id=? AND order_no=?',[personId,orderNo]);}
export async function welfareState(ctx:Context,personId:string){ctx=domain(ctx,'assets');const latest=await one(ctx.db,'SELECT day,streak FROM checkin WHERE person_id=? ORDER BY day DESC LIMIT 1',[personId]);return {day:latest?.day?str(latest.day).slice(0,10):null,streak:latest?num(latest.streak):0};}
export async function grantCheckin(ctx:Context,pid:string,site:Site,rewards:number[],deviceId?:unknown){const deviceHash=rewardDevice(ctx,deviceId);ctx=domain(ctx,'assets');const day=new Date(Date.now()+8*3600000).toISOString().slice(0,10),yesterday=new Date(Date.now()+8*3600000-86400000).toISOString().slice(0,10);const previous=await welfareState(ctx,pid);const streak=previous.day===day?previous.streak:previous.day===yesterday?previous.streak+1:1;const amount=required(rewards[(streak-1)%7]);const result=await reward(ctx,pid,site,'checkin',day,amount,async db=>{await exec(db,'INSERT INTO checkin(person_id,day,streak,reward) VALUES(?,?,?,?)',[pid,day,streak,amount]);},deviceHash);return {...result,streak};}
export async function accountClosed(ctx:Context,deletionId:string){ctx=domain(ctx,'assets');return !!await one(ctx.db,'SELECT command_id FROM assets_management_receipt WHERE command_id=?',[`account-close:${deletionId}`]);}

export async function pruneDeviceRisk(ctx:Context){ctx=domain(ctx,'assets');await tx(ctx.db,async db=>{await exec(db,"DELETE FROM reward_device_claim WHERE day<DATE_SUB(DATE(DATE_ADD(UTC_TIMESTAMP(),INTERVAL 8 HOUR)),INTERVAL 30 DAY)");await exec(db,"DELETE FROM reward_risk_flag WHERE day<DATE_SUB(DATE(DATE_ADD(UTC_TIMESTAMP(),INTERVAL 8 HOUR)),INTERVAL 30 DAY)");await exec(db,"DELETE FROM reward_device_guard WHERE created_at<DATE_SUB(UTC_TIMESTAMP(),INTERVAL 30 DAY) AND NOT EXISTS(SELECT 1 FROM reward_device_claim c WHERE c.device_hash=reward_device_guard.device_hash) AND NOT EXISTS(SELECT 1 FROM reward_risk_flag f WHERE f.device_hash=reward_device_guard.device_hash)");});}

export async function eraseDeviceClaims(ctx:Context,personId:string){ctx=domain(ctx,'assets');await exec(ctx.db,'DELETE FROM reward_device_claim WHERE person_id=?',[personId]);}

export async function reconcileExpiredOrders(ctx:Context){
 ctx=domain(ctx,'assets');let cursor='0';let firstError:unknown;
 for(;;){const due=await rows(ctx.db,"SELECT id,order_no FROM commerce_order WHERE status IN ('CREATED','PAYING','PAID','CREDIT_FAILED') AND expires_at<=UTC_TIMESTAMP(3) AND id>? ORDER BY id LIMIT 500",[cursor]);if(!due.length)break;for(const order of due){cursor=str(order.id);try{await checkOrder(ctx,str(order.order_no));}catch(error){firstError??=error;}}}
 if(firstError)throw firstError;
}

export async function refundAnalytics(input:Context,orderId:string){
 const ctx=domain(input,'assets');const row=required(await one(ctx.db,"SELECT o.order_no,o.site_id,o.agent_id,o.person_id,o.amount_fen,r.completed_at FROM commerce_order o JOIN refund r ON r.order_id=o.id WHERE o.id=? AND r.status='completed'",[orderId]));
 return {orderId,orderNo:str(row.order_no),siteId:str(row.site_id),agentId:str(row.agent_id),personId:str(row.person_id),amountFen:num(row.amount_fen),occurredAt:iso(row.completed_at),source:'server'};
}
