import { z } from 'zod';
import { wechatPayAdapter } from './wxpay.js';
import type { PaymentAdapter, PaymentResult } from './pay-contract.js';
export type { PaymentAdapter, PaymentResult, NotifyMetadata } from './pay-contract.js';
import { timingSafeEqual } from 'node:crypto';
import { type Context, type Row, object, str, num, fail, sign, token } from '../core.js';
const paidSchema=z.object({orderNo:z.string(),merchantId:z.string(),amountFen:z.number().int().positive(),tradeNo:z.string().min(1),status:z.enum(['PAID','UNPAID','CLOSED','REFUNDED'])});
export function paymentAdapter(ctx:Context,merchant:Row):PaymentAdapter {
 if(merchant.provider==='wxpay_miniapp')return wechatPayAdapter(merchant);
 const config=object(merchant.config);const merchantId=str(merchant.id);
 if(ctx.config.NODE_ENV!=='production'&&ctx.config.DEV_ADAPTERS==='true'&&merchant.provider==='development'){
  const key=`dev:pay:${merchantId}:`;
  return {
   async create(order){return {method:'thirdparty_embed',appId:'wx-dev-payment',path:`pages/pay?orderNo=${str(order.order_no)}`,extraData:{orderNo:str(order.order_no),requestId:token()}};},
   async close(order){const closed={orderNo:str(order.order_no),merchantId,amountFen:num(order.amount_fen),tradeNo:`dev_${str(order.order_no)}`,status:'CLOSED'};await ctx.redis.eval("local raw=redis.call('GET',KEYS[1]); if raw then local state=cjson.decode(raw); if state.status~='UNPAID' then return 0 end end; redis.call('SET',KEYS[1],ARGV[1]); return 1",{keys:[key+str(order.order_no)],arguments:[JSON.stringify(closed)]});},
   async query(order){const raw=await ctx.redis.get(key+str(order.order_no));return raw?paidSchema.parse(JSON.parse(raw)):{orderNo:str(order.order_no),merchantId,amountFen:num(order.amount_fen),tradeNo:`dev_${str(order.order_no)}`,status:'UNPAID'};},
   async refund(order,refundId){await ctx.redis.set(key+str(order.order_no),JSON.stringify({orderNo:str(order.order_no),merchantId,amountFen:num(order.amount_fen),tradeNo:`dev_${str(order.order_no)}`,status:'REFUNDED'}));return {refundNo:`dev_refund_${refundId}`};},
   async parseNotify(body,signature){const secret=z.string().min(32).parse(config.notifySecret);const expected=Buffer.from(sign(secret,JSON.stringify(body)));const actual=Buffer.from(signature??'');if(actual.length!==expected.length||!timingSafeEqual(actual,expected))fail(401,'INVALID_SIGNATURE','支付通知签名无效');return paidSchema.parse(body);}
  };
 }
 return {
  async create(){return fail(503,'PAYMENT_PROVIDER_NOT_CONFIGURED','支付供应商接口与验签协议尚未接入');},
  async close(){return fail(503,'PAYMENT_PROVIDER_NOT_CONFIGURED','支付供应商关单接口尚未接入');},
  async query(){return fail(503,'PAYMENT_PROVIDER_NOT_CONFIGURED','支付供应商查单接口尚未接入');},
  async refund(){return fail(503,'PAYMENT_PROVIDER_NOT_CONFIGURED','支付供应商退款接口尚未接入');},
  async parseNotify(){return fail(503,'PAYMENT_PROVIDER_NOT_CONFIGURED','支付供应商验签协议尚未接入');}
 };
}
