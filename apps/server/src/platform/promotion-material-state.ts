import {PromotionH5Schema,type PromotionMaterial} from '@drama/contracts';
import {type Row,json,str} from '../core.js';

export function promotionMaterialState(link:Row,stored:Row|undefined):Pick<PromotionMaterial,'opensMiniapp'|'materialStatus'|'error'|'urlLink'|'urlLinkExpiresAt'> {
 const opensMiniapp=link.type!=='h5'||PromotionH5Schema.parse(json(link.h5_config))[link.current_face==='B'?'B':'A'].targetType==='miniapp';
 if(!opensMiniapp)return {opensMiniapp:false,materialStatus:'ready',error:null,urlLink:null,urlLinkExpiresAt:null};
 const expires=stored?.expires_at?new Date(str(stored.expires_at)):null;
 return {opensMiniapp:true,materialStatus:stored?.error?'failed':!stored?.url_link||!expires?'missing':expires.getTime()<=Date.now()?'expired':'ready',error:stored?.error?str(stored.error):null,urlLink:stored?.url_link?str(stored.url_link):null,urlLinkExpiresAt:expires?.toISOString()??null};
}
