import {PromotionWriteSchema} from '@drama/contracts';
import type {Row} from '../api';

export function canCreatePromotion(form:Row):boolean {
 if(typeof form.name!=='string'||!form.name.trim()||form.expires_at==='')return false;
 const expiry=form.expires_at==null?null:new Date(String(form.expires_at));
 if(expiry&&Number.isNaN(expiry.getTime()))return false;
 return PromotionWriteSchema.safeParse({
  name:form.name,site_id:form.site_id,channel_id:form.channel_id,type:form.type,
  status:form.status,current_face:form.current_face??'A',expires_at:expiry?.toISOString()??null,
  drama_id:form.type==='h5'?null:form.drama_id||null,episode_id:null,
  h5_config:form.type==='h5'?form.h5_config:null,
 }).success && (form.type!=='h5'||form.h5_config!=null);
}
