import {writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createPool,one,rows,sign,object,exec,hash} from '../apps/server/src/core.js';
const db=createPool('mysql://root:drama_local_root@127.0.0.1:23306/drama');
let staffToken:string|undefined;
const prefix='审批验收1026';const output:any[]=[];
async function api(path:string,body?:unknown,token?:string,extra:Record<string,string>={}){const response=await fetch('http://localhost:3000'+path,{method:body===undefined?'GET':'POST',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{}),...extra},...(body===undefined?{}:{body:JSON.stringify(body)})});const data=await response.json() as any;if(!response.ok)throw Error(path+' '+response.status+' '+JSON.stringify(data));return data;}
try{
 const staff={id:'5003',token:randomUUID()};staffToken=staff.token;
 await exec(db,'INSERT INTO admin_session(token_hash,admin_id,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 10 MINUTE))',[hash(staff.token),staff.id]);
 const site=(await one(db,'SELECT * FROM site WHERE id=1'))!;
 const headers={host:String(site.domain),referer:`https://servicewechat.com/${site.appid}/1/page-frame.html`};
 const products=object(site.config).productIds as string[];
 const product=(await rows(db,"SELECT id,title,price_fen,coin_base,coin_bonus FROM product WHERE status='active' AND kind='coin' ORDER BY price_fen")).find(p=>products.map(String).includes(String(p.id)))!;
 for(const [index,kind,label] of [[0,'refund','整单退款'],[1,'adjust','余额扣减'],[2,'coin_grant','K币补偿'],[3,'member_grant','会员补偿']] as const){
  const login=await api('/api/v1/auth/login',{code:`dev:approval-manual-1026-${kind}`},undefined,headers);const token=login.token;
  await api('/api/v1/me',{nickname:prefix+'-'+label},token,{...headers,'x-http-method-override':'PATCH'});
  const person=(await one(db,'SELECT p.* FROM person p JOIN site_user s ON s.person_id=p.id WHERE s.site_id=1 AND s.openid=?',[`approval-manual-1026-${kind}`]))!;
  let order:any;
  if(kind==='refund'||kind==='adjust'){
   const phone='1991026000'+index;
   const bound=await api('/api/v1/phone/bind',{code:'dev:'+phone,sharedConsent:true},token,headers);
   const paidToken=bound.token??token;
   order=await api('/api/v1/orders',{productId:String(product.id),idempotencyKey:`approval-manual-1026-${kind}`,platform:'android',context:{source:'approval-manual-verification'}},paidToken,headers);
   const record=(await one(db,'SELECT * FROM commerce_order WHERE order_no=?',[order.orderNo]))!;
   if(record.status!=='CREDITED'){
    const merchant=(await one(db,'SELECT * FROM pay_merchant WHERE id=?',[record.merchant_id]))!;
    if(merchant.provider!=='development')throw Error('Refuse real payment fixture');
    const payment={orderNo:order.orderNo,merchantId:String(merchant.id),amountFen:Number(record.amount_fen),tradeNo:'dev_manual_'+order.orderNo,status:'PAID'};
    await api('/pay/notify/'+merchant.id,payment,undefined,{'x-pay-signature':sign(String(object(merchant.config).notifySecret),JSON.stringify(payment))});
   }
   order=await one(db,'SELECT id,order_no,status,amount_fen FROM commerce_order WHERE order_no=?',[order.orderNo]);
   if(order.status!=='CREDITED')throw Error('Order not credited');
  }
  const reason=`【${prefix}】${label}流程验证，请管理员手动审批`;
  const existing=await one(db,'SELECT id,status FROM approval WHERE reason=? AND requester_id=?',[reason,staff.id]);
  const path=kind==='refund'?`/admin/v1/orders/${order.id}/refund-request`:`/admin/v1/people/${person.id}/${kind==='adjust'?'adjust':kind==='coin_grant'?'coin-grant':'member-grant'}-request`;
  const application=existing??await api(path,{reason,...(kind==='refund'?{}:{siteId:'1'}),...(kind==='adjust'?{delta:-100}:kind==='coin_grant'?{amount:100,requestId:randomUUID()}:kind==='member_grant'?{days:7,requestId:randomUUID()}:{})},staff.token);
  output.push({kind,label,userId:String(person.id),publicId:person.public_id,nickname:prefix+'-'+label,approvalId:String(application.id),status:application.status,order,requested:kind==='adjust'?-100:kind==='coin_grant'?100:kind==='member_grant'?7:Number(order.amount_fen)/100});
  await writeFile('qa/evidence/approval-manual-fixtures-1026.json',JSON.stringify(output,null,2));
  console.log(JSON.stringify(output.at(-1)));
 }
 const approvals=await rows(db,'SELECT id,kind,status,requester_id FROM approval WHERE reason LIKE ?',['【'+prefix+'】%']);if(approvals.length!==4||approvals.some(a=>a.status!=='pending'))throw Error('Expected exactly four pending requests');
 console.log('Verified four pending approvals, requester support; no approvals executed.');
}finally{if(staffToken)await exec(db,'DELETE FROM admin_session WHERE token_hash=?',[hash(staffToken)]);await db.end();}
