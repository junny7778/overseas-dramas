import {z} from 'zod';
import {ApiError,ContextSchema,type Order} from '@drama/contracts';
import {developmentStorageKey} from './development-site';

const RequestSchema=z.object({productId:z.string().min(1),idempotencyKey:z.string().min(8),platform:z.enum(['android','ios','pc']),context:ContextSchema});
type Request=z.infer<typeof RequestSchema>;
const terminal=(order:Order)=>['CREDITED','CLOSED','REFUNDED'].includes(order.status);
const storageKey=(personId:string)=>developmentStorageKey(`purchase-intent:${personId}`);

// Keep the original request until a server-confirmed terminal state; timeouts never release it.
export async function recoverablePurchase(personId:string,request:Omit<Request,'idempotencyKey'>,create:(body:Request)=>Promise<Order>):Promise<Order>{
 const key=storageKey(personId),saved=uni.getStorageSync(key);
 const parsed=RequestSchema.safeParse(saved);
 if(saved&&!parsed.success)throw new Error('购买记录暂无法恢复，请在订单记录中核对后联系客服');
 const body=parsed.success?parsed.data:{...request,idempotencyKey:`buy-${Date.now()}-${Math.random().toString(36).slice(2)}`};
 uni.setStorageSync(key,body);
 let order:Order;
 try{order=await create(body);}catch(error){
  if(error instanceof ApiError&&['PRODUCT_NOT_AVAILABLE','PHONE_REQUIRED','IOS_PAYMENT_UNAVAILABLE','FIRST_CHARGE_USED','WALLET_FROZEN'].includes(error.code)){
   const current=RequestSchema.safeParse(uni.getStorageSync(key));
   if(current.success&&current.data.idempotencyKey===body.idempotencyKey){uni.removeStorageSync(key);uni.removeStorageSync(`${key}:order`);}
  }
  throw error;
 }
 const current=RequestSchema.safeParse(uni.getStorageSync(key));
 if(current.success&&current.data.idempotencyKey===body.idempotencyKey)rememberPurchase(personId,order);
 return order;
}
export function settlePurchase(personId:string,order:Order){
 if(!terminal(order))return;
 const key=storageKey(personId);
 // Only the matching purchase may clear this user's pending intent.
 const receipt=uni.getStorageSync(`${key}:order`);
 if(receipt===order.orderNo) {uni.removeStorageSync(key);uni.removeStorageSync(`${key}:order`);}
}
export function rememberPurchase(personId:string,order:Order){
 const key=storageKey(personId);
 uni.setStorageSync(`${key}:order`,order.orderNo);
 settlePurchase(personId,order);
}
