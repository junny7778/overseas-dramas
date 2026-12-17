import {createDecipheriv,createPrivateKey,createPublicKey,randomBytes,sign as rsaSign,verify as rsaVerify} from 'node:crypto';
import {z} from 'zod';
import {Fault,fail,object,str,num,type Row} from '../core.js';
import type {PaymentAdapter,PaymentResult,NotifyMetadata} from './pay-contract.js';
export type {NotifyMetadata} from './pay-contract.js';

const ConfigSchema=z.object({mchId:z.string().regex(/^\d+$/),appId:z.string().min(1),serialNo:z.string().min(1),privateKeyPem:z.string().min(1),apiV3Key:z.string().refine(value=>Buffer.byteLength(value)===32,'APIv3密钥必须32字节'),notifyUrl:z.url().refine(value=>value.startsWith('https://')),platformKeys:z.record(z.string(),z.string()).refine(value=>Object.keys(value).length>0)});
type Config=z.infer<typeof ConfigSchema>;
const TransactionSchema=z.object({mchid:z.string(),appid:z.string(),out_trade_no:z.string(),transaction_id:z.string().optional(),trade_state:z.string(),amount:z.object({total:z.number().int().positive(),currency:z.literal('CNY').optional()})});
const RefundSchema=z.object({refund_id:z.string(),out_refund_no:z.string(),out_trade_no:z.string(),status:z.enum(['SUCCESS','CLOSED','PROCESSING','ABNORMAL']),amount:z.object({total:z.number().int().positive(),refund:z.number().int().positive(),currency:z.literal('CNY')})});
function header(headers:NotifyMetadata['headers'],name:string){const item=headers[name]??headers[Object.keys(headers).find(key=>key.toLowerCase()===name)??''];return typeof item==='string'?item:undefined;}
export function verifyWechatMessage(config:Pick<Config,'platformKeys'>,metadata:NotifyMetadata,now=Date.now()){
 const timestamp=header(metadata.headers,'wechatpay-timestamp'),nonce=header(metadata.headers,'wechatpay-nonce'),serial=header(metadata.headers,'wechatpay-serial'),signature=header(metadata.headers,'wechatpay-signature');
 if(!timestamp||!/^\d+$/.test(timestamp)||!nonce||!serial||!signature||signature.startsWith('WECHATPAY/SIGNTEST/'))fail(401,'INVALID_SIGNATURE','微信支付通知签名信息无效');
 if(Math.abs(now/1000-Number(timestamp))>300)fail(401,'SIGNATURE_EXPIRED','微信支付签名时间已过期');
 const key=config.platformKeys[serial];if(!key)fail(401,'UNKNOWN_PAY_KEY','微信支付验签公钥未配置或需轮换');
 let valid=false;try{valid=rsaVerify('RSA-SHA256',Buffer.from(`${timestamp}\n${nonce}\n${metadata.rawBody}\n`),createPublicKey(key),Buffer.from(signature,'base64'));}catch{valid=false;}
 if(!valid)fail(401,'INVALID_SIGNATURE','微信支付签名验证失败');
}
export function decryptWechatResource(key:string,resource:unknown):unknown{
 const encrypted=z.object({algorithm:z.literal('AEAD_AES_256_GCM'),ciphertext:z.string(),nonce:z.string(),associated_data:z.string().optional()}).parse(resource);
 const bytes=Buffer.from(encrypted.ciphertext,'base64');if(bytes.length<=16)fail(400,'INVALID_NOTIFY','支付通知密文无效');
 try{const decipher=createDecipheriv('aes-256-gcm',Buffer.from(key),Buffer.from(encrypted.nonce));decipher.setAuthTag(bytes.subarray(bytes.length-16));decipher.setAAD(Buffer.from(encrypted.associated_data??''));return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(0,bytes.length-16)),decipher.final()]).toString('utf8'));}catch{return fail(401,'INVALID_NOTIFY','微信支付通知解密失败');}
}
export function wechatPayAdapter(merchant:Row,dependencies:{fetch?:typeof fetch}={}):PaymentAdapter{
 const parsed=ConfigSchema.safeParse(object(merchant.config));if(!parsed.success)return fail(503,'WXPAY_NOT_CONFIGURED','微信支付商户密钥、通知地址或验签公钥尚未配置');
 const config=parsed.data,merchantId=str(merchant.id),fetcher=dependencies.fetch??fetch;
 const privateKey=createPrivateKey(config.privateKeyPem);
 async function api(method:'GET'|'POST',path:string,payload?:unknown):Promise<unknown>{
  const body=payload===undefined?'':JSON.stringify(payload),timestamp=String(Math.floor(Date.now()/1000)),nonce=randomBytes(16).toString('hex');
  const signature=rsaSign('RSA-SHA256',Buffer.from(`${method}\n${path}\n${timestamp}\n${nonce}\n${body}\n`),privateKey).toString('base64');
  const authorization=`WECHATPAY2-SHA256-RSA2048 mchid="${config.mchId}",nonce_str="${nonce}",timestamp="${timestamp}",serial_no="${config.serialNo}",signature="${signature}"`;
  let response:Response;try{response=await fetcher(`https://api.mch.weixin.qq.com${path}`,{method,headers:{Accept:'application/json','Content-Type':'application/json',Authorization:authorization},...(payload===undefined?{}:{body}),signal:AbortSignal.timeout(10000)});}catch{return fail(503,'PAY_CHANNEL_UNAVAILABLE','微信支付请求失败，请稍后核对订单');}
  const raw=await response.text();const headers:NotifyMetadata['headers']={};response.headers.forEach((value,key)=>{headers[key]=value;});
  verifyWechatMessage(config,{rawBody:raw,headers});
  let value:unknown;try{value=raw?JSON.parse(raw):{};}catch{return fail(502,'INVALID_PAY_RESPONSE','微信支付响应格式无效');}
  if(!response.ok){const error=z.object({code:z.string(),message:z.string().optional()}).safeParse(value);throw new Fault(502,`WXPAY_${error.success?error.data.code:'HTTP_ERROR'}`,'微信支付请求未完成，请核对订单或商户配置');}
  return value;
 }
 function result(raw:unknown):PaymentResult{
  const value=TransactionSchema.parse(raw);if(value.mchid!==config.mchId||value.appid!==config.appId)fail(409,'PAYMENT_MISMATCH','微信支付商户或小程序不匹配');
  const state=value.trade_state==='SUCCESS'?'PAID':value.trade_state==='CLOSED'||value.trade_state==='REVOKED'?'CLOSED':'UNPAID';
  if(state==='PAID'&&!value.transaction_id)fail(502,'INVALID_PAY_RESPONSE','已支付交易缺少渠道交易号');
  return {orderNo:value.out_trade_no,merchantId,amountFen:value.amount.total,tradeNo:value.transaction_id??'',status:state};
 }
 return {
  async create(order){
   if(order.platform==='ios')fail(403,'IOS_PAYMENT_UNAVAILABLE','iOS虚拟商品不使用普通微信支付');
   const openid=z.string().min(1).parse(order.payer_openid);const snapshot=object(order.product_snapshot);
   const response=await api('POST','/v3/pay/transactions/jsapi',{appid:config.appId,mchid:config.mchId,description:z.string().parse(snapshot.title).slice(0,100),out_trade_no:str(order.order_no),notify_url:config.notifyUrl,amount:{total:num(order.amount_fen),currency:'CNY'},payer:{openid},...(order.expires_at?{time_expire:z.coerce.date().parse(order.expires_at).toISOString()}:{})});
   const prepay=z.object({prepay_id:z.string()}).parse(response);const timeStamp=String(Math.floor(Date.now()/1000)),nonceStr=randomBytes(16).toString('hex'),packageValue=`prepay_id=${prepay.prepay_id}`;
   const paySign=rsaSign('RSA-SHA256',Buffer.from(`${config.appId}\n${timeStamp}\n${nonceStr}\n${packageValue}\n`),privateKey).toString('base64');
   return {method:'wxpay_miniapp',timeStamp,nonceStr,package:packageValue,signType:'RSA',paySign};
  },
  async close(order){try{await api('POST',`/v3/pay/transactions/out-trade-no/${encodeURIComponent(str(order.order_no))}/close`,{mchid:config.mchId});}catch(error){if(!(error instanceof Fault)||!['WXPAY_ORDERPAID','WXPAY_ORDERCLOSED'].includes(error.code))throw error;}},
  async query(order){let raw:unknown;try{raw=await api('GET',`/v3/pay/transactions/out-trade-no/${encodeURIComponent(str(order.order_no))}?mchid=${encodeURIComponent(config.mchId)}`);}catch(error){if(error instanceof Fault&&['WXPAY_ORDER_NOT_EXIST','WXPAY_ORDERNOTEXIST'].includes(error.code)&&new Date(str(order.expires_at)).getTime()<=Date.now())return {orderNo:str(order.order_no),merchantId,amountFen:num(order.amount_fen),tradeNo:'',status:'CLOSED'};throw error;}const payment=result(raw);if(payment.orderNo!==str(order.order_no)||payment.amountFen!==num(order.amount_fen))fail(409,'PAYMENT_MISMATCH','微信查单结果与请求订单不匹配');return payment;},
  async refund(order,refundId){
   let response:unknown;try{response=await api('GET',`/v3/refund/domestic/refunds/${encodeURIComponent(refundId)}`);}catch(error){if(!(error instanceof Fault)||!['WXPAY_RESOURCE_NOT_EXISTS','WXPAY_REFUND_NOT_EXIST'].includes(error.code))throw error;response=await api('POST','/v3/refund/domestic/refunds',{out_trade_no:str(order.order_no),out_refund_no:refundId,amount:{refund:num(order.amount_fen),total:num(order.amount_fen),currency:'CNY'}});}
   const refund=RefundSchema.parse(response);if(refund.out_refund_no!==refundId||refund.out_trade_no!==str(order.order_no)||refund.amount.total!==num(order.amount_fen)||refund.amount.refund!==num(order.amount_fen))fail(409,'REFUND_MISMATCH','退款结果与原订单不匹配');
   if((refund.status==='PROCESSING'||refund.status==='ABNORMAL'))return {refundNo:refund.refund_id,status:'processing'};
   if(refund.status!=='SUCCESS')return {refundNo:refund.refund_id,status:'failed'};
   return {refundNo:refund.refund_id};
  },
  async parseNotify(_body,_signature,expectedMerchantId,metadata?:NotifyMetadata){
   if(expectedMerchantId!==merchantId)fail(409,'PAYMENT_MISMATCH','支付通知商户不匹配');if(!metadata)fail(400,'RAW_NOTIFY_REQUIRED','微信支付验签需要原始请求及签名头');
   verifyWechatMessage(config,metadata);
   let raw:unknown;try{raw=JSON.parse(metadata.rawBody);}catch{return fail(400,'INVALID_NOTIFY','支付通知不是有效JSON');}
   const envelope=z.object({event_type:z.literal('TRANSACTION.SUCCESS'),resource:z.unknown()}).parse(raw);
   return result(decryptWechatResource(config.apiV3Key,envelope.resource));
  }
 };
}
