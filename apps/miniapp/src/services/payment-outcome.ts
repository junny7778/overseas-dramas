export type PaymentOutcome='cancelled'|'failed'|'unknown';
export class PaymentPlatformError extends Error{constructor(readonly outcome:PaymentOutcome){super(outcome==='cancelled'?'已取消支付，订单已保留，可继续支付原订单':outcome==='failed'?'支付未成功，请检查支付方式后重试原订单':'支付结果尚未确认，请核对原订单，请勿重复下单');this.name='PaymentPlatformError';}}
export function paymentFailure(error:unknown):PaymentPlatformError{
 let message='';if(typeof error==='object'&&error!==null){const value=Reflect.get(error,'errMsg');if(typeof value==='string')message=value.toLowerCase();}
 if(/cancel|用户取消|取消支付/.test(message))return new PaymentPlatformError('cancelled');
 if(/timeout|network|connection|超时|网络/.test(message))return new PaymentPlatformError('unknown');
 if(/:fail\b/.test(message))return new PaymentPlatformError('failed');
 return error instanceof PaymentPlatformError?error:new PaymentPlatformError('unknown');
}
