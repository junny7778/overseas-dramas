import {z} from 'zod';
import {type Context,type Row,id,one,exec,tx,num,str,required,fail} from '../../core.js';
import {domain} from '../../platform/domain-db.js';
import {definitions} from '../../platform/resource-contract.js';
import {resourceStore,type ResourceLookup} from '../../platform/resource-store.js';
import {validateSiteAppearance,syncSiteConfiguration} from './configuration.js';
const identifier=z.string().regex(/^\d{1,20}$/);
const change=z.discriminatedUnion('action',[
 z.object({action:z.literal('create'),resource:z.enum(['site-dramas','home-config']),values:z.record(z.string(),z.unknown())}).strict(),
 z.object({action:z.literal('update'),resource:z.enum(['site-dramas','home-config']),id:identifier,version:z.number().int().positive(),values:z.record(z.string(),z.unknown())}).strict(),
 z.object({action:z.literal('archive'),resource:z.enum(['site-dramas','home-config']),id:identifier,version:z.number().int().positive()}).strict()
]);
export const siteWorkspaceSchema=z.object({version:z.number().int().positive(),site:definitions.sites.schema.partial().optional(),changes:z.array(change).max(500).default([])}).strict();
export type SiteWorkspaceInput=z.infer<typeof siteWorkspaceSchema>;
export async function saveSiteWorkspace(input:Context,siteId:string,body:SiteWorkspaceInput,adminId:string,lookup:ResourceLookup,commandId?:string){
 const ctx=domain(input,'identity');
 const store=resourceStore(ctx,['sites','site-dramas','home-config'],lookup,'identity_management_receipt',undefined,async(_db,name,row)=>{if(name==='sites')validateSiteAppearance(z.record(z.string(),z.unknown()).parse(row.config));});
 return tx(ctx.db,async db=>{
  if(commandId&&await one(db,'SELECT command_id FROM identity_management_receipt WHERE command_id=?',[commandId]))return {ok:true};
  const site=required(await one(db,'SELECT version FROM site WHERE id=? FOR UPDATE',[siteId]));
  if(num(site.version)!==body.version)fail(409,'VERSION_CONFLICT','站点已被他人修改，请保留当前输入并刷新后重试');
  if(!Object.keys(body.site??{}).length&&!body.changes.length)fail(400,'NO_CHANGES','没有修改内容');
  const seen=new Set<string>();
  for(const item of body.changes){
   if(item.action!=='create'){
    const key=item.resource+':'+item.id;if(seen.has(key))fail(400,'DUPLICATE_CHANGE','同一条记录不能重复提交');seen.add(key);
    const row=required(await one(db,`SELECT site_id,version FROM ${definitions[item.resource].table} WHERE id=? FOR UPDATE`,[item.id]));
    if(str(row.site_id)!==siteId)fail(403,'SITE_SCOPE','不能修改其他站点的记录');
    if(num(row.version)!==item.version)fail(409,'VERSION_CONFLICT','站点内容已变化，请刷新后重试');
   }
   if(item.action!=='archive'&&item.values.site_id!==undefined&&str(item.values.site_id)!==siteId)fail(403,'SITE_SCOPE','不能移动记录至其他站点');
  }
  if(body.site&&Object.keys(body.site).length)await store.command({action:'update',resource:'sites',target:siteId,version:body.version,values:body.site,adminId},db);
  // Apply the content pool before validating homepage references.
  for(const resource of ['site-dramas','home-config'] as const)for(const item of body.changes.filter(item=>item.resource===resource)){
   const values:Row=item.action==='archive'?{}:{...item.values,site_id:siteId};
   await store.command({action:item.action,resource,target:item.action==='create'?id():item.id,values,adminId,...(item.action==='create'?{}:{version:item.version})},db);
  }
  await syncSiteConfiguration(db,siteId);
  if(commandId)await exec(db,'INSERT INTO identity_management_receipt(command_id) VALUES(?)',[commandId]);
  return {ok:true};
 });
}
