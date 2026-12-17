import {entryQuery,hasEntryTarget} from './entry-query';
import {developmentStorageKey} from './development-site';
import {z} from 'zod';
import {ContextSchema,type Order} from '@drama/contracts';
const common={orderNo:z.string(),requestId:z.string().min(1),source:z.string(),context:ContextSchema,createdAt:z.number(),expiresAt:z.number()};
export const PendingPaymentSchema=z.discriminatedUnion('payMethod',[
 z.object({...common,payMethod:z.literal('thirdparty_embed'),expectedAppId:z.string().min(1)}),
 z.object({...common,payMethod:z.literal('wxpay_miniapp')})
]);
export type PendingPayment=z.infer<typeof PendingPaymentSchema>;
let latestShow:unknown={};
export function captureAppShow(options:unknown){latestShow=options&&typeof options==='object'?options:{}}
export function savePendingPayment(order:Order):PendingPayment{
 if(!order.payment)throw new Error('当前订单缺少支付参数');
 const createdAt=Date.now();const values={orderNo:order.orderNo,source:order.context.source,context:order.context,createdAt,expiresAt:createdAt+1800000};
 const parsedRequest=order.payment.method==='thirdparty_embed'?z.string().min(1).safeParse(order.payment.extraData.requestId):null;if(parsedRequest&&!parsedRequest.success)throw new Error('支付渠道参数不完整，请联系客服');
 const pending:PendingPayment=order.payment.method==='thirdparty_embed'?{...values,payMethod:'thirdparty_embed',requestId:parsedRequest?.success?parsedRequest.data:order.orderNo,expectedAppId:order.payment.appId}:{...values,payMethod:'wxpay_miniapp',requestId:order.orderNo};
 uni.setStorageSync(developmentStorageKey('payment-context'),pending);return pending;
}
export function readPendingPayment():PendingPayment|null{
 const result=PendingPaymentSchema.safeParse(uni.getStorageSync(developmentStorageKey('payment-context')));
 if(!result.success||result.data.expiresAt<=Date.now()){uni.removeStorageSync(developmentStorageKey('payment-context'));return null;}
 return result.data;
}
export function canRecoverPayment(pending:PendingPayment,context:z.infer<typeof ContextSchema>,show:unknown=latestShow):boolean{
 if(pending.expiresAt<=Date.now()||pending.source!==context.source||pending.context.dramaId!==context.dramaId||pending.context.episodeId!==context.episodeId||pending.context.episodeNo!==context.episodeNo)return false;
 const options=z.object({scene:z.number().optional(),referrerInfo:z.object({appId:z.string().optional(),extraData:z.unknown().optional()}).optional()}).safeParse(show);
 if(!options.success)return false;
 const referrer=options.data.referrerInfo;
 if(!referrer?.appId){
  if(show&&typeof show==='object'&&'query' in show){try{if(hasEntryTarget(entryQuery(show.query)))return false;}catch{return false;}}
  return options.data.scene!==1038;
 }
 if(pending.payMethod!=='thirdparty_embed'||referrer.appId!==pending.expectedAppId)return false;
 const extra=z.object({requestId:z.string(),source:z.string(),orderNo:z.string().optional()}).safeParse(referrer.extraData);
 return extra.success&&extra.data.requestId===pending.requestId&&extra.data.source===pending.source&&(!extra.data.orderNo||extra.data.orderNo===pending.orderNo);
}
