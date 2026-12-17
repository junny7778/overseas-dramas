import type {Row} from '../api';
export function canCheckPayment(row:Row){return ['CREATED','PAYING','PAID','CREDIT_FAILED'].includes(String(row.status));}
export function paymentCheckMessage(row:Row){
 const messages:Record<string,string>={CREDITED:'已确认支付，权益已到账',CLOSED:'支付渠道已确认订单关闭',CREATED:'暂未查询到付款',PAYING:'暂未查询到付款',PAID:'已确认支付，权益尚未到账',CREDIT_FAILED:'已确认支付，权益到账失败，请继续处理'};
 return messages[String(row.status)]??'订单状态已同步';
}
export function orderBenefits(product:Row){
 const parts:string[]=[];
 const base=Number(product.coinBase??product.coin_base??0),bonus=Number(product.coinBonus??product.coin_bonus??0),days=Number(product.memberDays??product.member_days??0);
 if(days>0)parts.push(`${days} 天会员`);
 if(base>0)parts.push(`${base.toLocaleString('zh-CN')} K币`);
 if(bonus>0)parts.push(`赠送 ${bonus.toLocaleString('zh-CN')} K币`);
 return parts.join(' + ')||'购买权益未记录';
}
