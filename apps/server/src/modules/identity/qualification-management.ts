import {type Context,one,exec,audit} from '../../core.js';
import {withActiveSitePerson} from './ownership.js';

export async function changeQualification(input:Context,args:{personId:string;siteId:string;status:'active'|'revoked';reason:string;adminId:string}){
 return withActiveSitePerson(input,args,async(_target,db)=>{
  const before=await one(db,'SELECT * FROM bface_qualification WHERE person_id=? FOR UPDATE',[args.personId]);
  await exec(db,"INSERT INTO bface_qualification(person_id,source_site_id,status) VALUES(?,?,?) ON DUPLICATE KEY UPDATE source_site_id=VALUES(source_site_id),status=VALUES(status),promo_link_id=NULL,expires_at=NULL,granted_at=UTC_TIMESTAMP(3)",[args.personId,args.siteId,args.status]);
  await audit(db,args.adminId,args.siteId,'person.qualification.change',args.personId,{reason:args.reason,before:before??null,after:{status:args.status,sourceSiteId:args.siteId}});
  return {ok:true,status:args.status,siteId:args.siteId};
 });
}
