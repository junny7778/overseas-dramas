import type {Row} from '../core.js';
export type PaymentResult={orderNo:string;merchantId:string;amountFen:number;tradeNo:string;status:'PAID'|'UNPAID'|'CLOSED'|'REFUNDED'};
export type NotifyMetadata={rawBody:string;headers:Record<string,string|string[]|undefined>};
export interface PaymentAdapter{
 create(order:Row):Promise<unknown>;
 close(order:Row):Promise<void>;
 query(order:Row):Promise<PaymentResult>;
 refund(order:Row,refundId:string):Promise<{refundNo:string;status?:'success'|'processing'|'failed'}>;
 parseNotify(body:unknown,signature:string|undefined,merchantId:string,metadata?:NotifyMetadata):Promise<PaymentResult>;
}
