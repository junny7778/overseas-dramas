import type {PoolConnection} from 'mysql2/promise';
import {domain} from '../../platform/domain-db.js';
import {type Context,type Sql,one,rows,str,fail,tx} from '../../core.js';

export async function assertPersonAgent(db:Sql,personId:string,agentId:string){
 const owner=await one(db,'SELECT agent_id FROM person WHERE id=?',[personId]);
 if(!owner?.agent_id||str(owner.agent_id)!==agentId)fail(403,'CROSS_AGENT_IDENTITY','账号不属于当前代理商，请重新登录');
}

export async function assertSameAgent(db:Sql,source:string,target:string){
 const people=await rows(db,'SELECT id,agent_id FROM person WHERE id IN (?,?) ORDER BY id FOR UPDATE',[source,target]);
 if(source===target||people.length!==2||people.some(p=>!p.agent_id)||str(people[0]?.agent_id)!==str(people[1]?.agent_id))fail(409,'CROSS_AGENT_IDENTITY','不同代理商的账号不能关联或合并');
 return str(people[0]?.agent_id);
}

type ActiveSitePersonTarget={personId:string;siteId:string;agentId?:string};
async function activeSitePerson(db:Sql,args:ActiveSitePersonTarget){
 const row=await one(db,"SELECT p.agent_id,s.agent_id site_agent FROM person p JOIN site_user u ON u.person_id=p.id JOIN site s ON s.id=u.site_id WHERE p.id=? AND s.id=? AND p.status='active' AND s.status='active'",[args.personId,args.siteId]);
 if(!row||!row.agent_id||str(row.agent_id)!==str(row.site_agent)||args.agentId!==undefined&&str(row.agent_id)!==args.agentId)fail(409,'IDENTITY_TARGET_INVALID','用户状态或站点归属已变化，请重新登录');
 return {siteId:args.siteId,agentId:str(row.agent_id)};
}
export async function validateCompensationTarget(input:Context,args:ActiveSitePersonTarget){return activeSitePerson(domain(input,'identity').db,args);}
export async function withActiveSitePerson<T>(input:Context,args:ActiveSitePersonTarget,work:(target:{siteId:string;agentId:string},connection:PoolConnection)=>Promise<T>){
 return tx(domain(input,'identity').db,async db=>{await one(db,'SELECT id FROM person WHERE id=? FOR UPDATE',[args.personId]);const target=await activeSitePerson(db,args);return work(target,db);});
}

