import {domain} from '../../platform/domain-db.js';
import {selectionSchema} from '../../platform/product-selection.js';
import {type Context,rows,one,required,object,str,json} from '../../core.js';
export async function siteSalesOptions(input:Context,siteId:string){const ctx=domain(input,'identity');const site=required(await one(ctx.db,'SELECT config FROM site WHERE id=?',[siteId]));const config=selectionSchema.parse(object(site.config));return {productPages:config.productPages??null,productIds:config.productIds,recommendedProductId:config.recommendedProductId??null,channels:(await rows(ctx.db,'SELECT id,name,product_ids FROM channel WHERE site_id=?',[siteId])).map(row=>({id:str(row.id),name:str(row.name),productIds:row.product_ids===null?null:json(row.product_ids)}))};}
export async function productUsage(input:Context,productId:string){
 const ctx=domain(input,'identity');
 const sites=await rows(ctx.db,"SELECT id,brand_name FROM site WHERE status='active' AND JSON_CONTAINS(COALESCE(JSON_EXTRACT(config,'$.productIds'),JSON_ARRAY()),JSON_QUOTE(?)) ORDER BY id",[productId]);
 return {sites:await Promise.all(sites.map(async site=>({id:str(site.id),name:str(site.brand_name),channels:(await rows(ctx.db,"SELECT id,name,product_ids FROM channel WHERE site_id=? AND status='active' AND (product_ids IS NULL OR JSON_CONTAINS(product_ids,JSON_QUOTE(?))) ORDER BY id",[site.id,productId])).map(row=>({id:str(row.id),name:str(row.name),configuration:row.product_ids===null?'inherited':'custom'}))})))};
}
