import {PromotionH5Schema} from '@drama/contracts';
import {type Context,type Row,exec,one,tx,hash,id,json,str,required,fail} from '../../core.js';
import {domain} from '../../platform/domain-db.js';
import type {ResourceLookup} from '../../platform/resource-store.js';
import {identityManagement} from './management.js';
import {generatePromotionMaterial} from './promotion.js';

export async function createPromotion(input:Context,lookup:ResourceLookup,adminId:string,requestId:string,values:Row){
 const ctx=domain(input,'identity'),key=hash(`promotion-create:${adminId}:${requestId}`);
 const fingerprint=hash(JSON.stringify(Object.fromEntries(Object.entries(values).sort(([a],[b])=>a.localeCompare(b)))));
 await exec(ctx.db,'INSERT IGNORE INTO promotion_creation_request(request_key,promo_link_id) VALUES(?,?)',[key,id()]);
 return tx(ctx.db,async db=>{
  const attempt=required(await one(db,'SELECT * FROM promotion_creation_request WHERE request_key=? FOR UPDATE',[key]));
  const target=str(attempt.promo_link_id);
  if(attempt.completed){
   if(attempt.payload_hash!==fingerprint)fail(409,'PROMOTION_REQUEST_CHANGED','该请求已创建成功，请返回推广列表查看');
   return required(await one(db,'SELECT * FROM promo_link WHERE id=?',[target]));
  }
  const needsWechat=values.type==='miniapp'||Object.values(PromotionH5Schema.parse(json(values.h5_config))).some(page=>page.targetType==='miniapp');
  if(needsWechat)await generatePromotionMaterial(input,{...values,id:target});
  if(!needsWechat)await exec(db,'DELETE FROM promotion_material WHERE promo_link_id=?',[target]);
  await identityManagement(input,lookup).command({action:'create',resource:'promo-links',target,values,adminId},db);
  await exec(db,'UPDATE promotion_creation_request SET completed=TRUE,payload_hash=? WHERE request_key=?',[fingerprint,key]);
  return required(await one(db,'SELECT * FROM promo_link WHERE id=?',[target]));
 });
}
