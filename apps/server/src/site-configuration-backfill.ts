import {completeSiteConfiguration} from '@drama/contracts';
import {z} from 'zod';
import {type Sql,rows,exec,object,str} from './core.js';

export async function backfillSiteConfigurations(db:Sql){
 const products=(await rows(db,'SELECT id,kind FROM product')).map(row=>({id:str(row.id),kind:z.enum(['coin','member']).parse(row.kind)}));
 let updated=0;
 for(const site of await rows(db,'SELECT id,config,published_config FROM site FOR UPDATE')){
  const current=object(site.config),published=object(site.published_config);
  const complete=(config:Record<string,unknown>)=>config.siteConfigVersion===1&&config.productPages!=null?config:completeSiteConfiguration(config,products);
  const config=complete(current),live=complete(published);
  if(config===current&&live===published)continue;
  await exec(db,'UPDATE site SET config=?,published_config=? WHERE id=?',[JSON.stringify(config),JSON.stringify(live),site.id]);updated++;
 }
 return updated;
}
