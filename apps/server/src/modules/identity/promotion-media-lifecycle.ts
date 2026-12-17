import {type Context,type Sql,rows,one,exec,tx,str,json,object} from '../../core.js';
import {domain} from '../../platform/domain-db.js';
import {deleteSiteLogo} from '../../platform/storage.js';
import {unlink} from 'node:fs/promises';

export function promotionMediaKeys(config:unknown){const value=object(json(config)??{});const keys=new Set<string>();for(const face of ['A','B'])for(const field of ['backgroundUrl','posterUrl','buttonImageUrl']){const url=object(value[face]??{})[field];if(typeof url!=='string')continue;try{const path=new URL(url,'https://local.invalid').pathname;const match=path.match(/^\/media\/promotion-assets\/(promotion-[0-9a-f]{64}\.(?:png|jpg|webp|mp4))$/);if(match)keys.add(match[1]!);}catch{}}return [...keys].sort();}
export async function promotionMediaReferenced(db:Sql,key:string){
 for(const table of ['promo_link','published_promo_link'])if(await one(db,`SELECT id FROM ${table} WHERE JSON_SEARCH(h5_config,'one',?,NULL,'$.A.backgroundUrl','$.A.posterUrl','$.B.backgroundUrl','$.B.posterUrl','$.A.buttonImageUrl','$.B.buttonImageUrl') IS NOT NULL LIMIT 1 FOR SHARE`,['%/media/promotion-assets/'+key+'%']))return true;
 return false;
}
export async function refreshPromotionMediaReferences(db:Sql,config:unknown){for(const key of promotionMediaKeys(config)){const asset=await one(db,'SELECT object_key FROM site_logo WHERE object_key=? AND deleting_at IS NULL FOR UPDATE',[key]);if(!asset)continue;const used=await promotionMediaReferenced(db,key);await exec(db,used?'UPDATE site_logo SET unused_since=NULL WHERE object_key=?':'UPDATE site_logo SET unused_since=COALESCE(unused_since,UTC_TIMESTAMP(3)) WHERE object_key=?',[key]);}}
async function removeFile(key:string){if(process.env.COS_BASE_URL)return deleteSiteLogo(key);try{await unlink(new URL('../../../var/site-logos/'+key,import.meta.url));}catch(error){if(!(error instanceof Error&&'code'in error&&error.code==='ENOENT'))throw error;}}
export async function prunePromotionMedia(input:Context,at=new Date(),remove:(key:string)=>Promise<void>=removeFile){
 const db=domain(input,'identity').db,cutoff=new Date(at.getTime()-30*86400000);let cursor='',removed=0;const failures:unknown[]=[];
 while(true){const batch=await rows(db,"SELECT object_key FROM site_logo WHERE object_key LIKE 'promotion-%' AND object_key>? ORDER BY object_key LIMIT 100",[cursor]);if(!batch.length)break;
 for(const item of batch){const key=str(item.object_key);cursor=key;
 try{const claimed=await tx(db,async connection=>{const asset=await one(connection,'SELECT * FROM site_logo WHERE object_key=? FOR UPDATE',[key]);if(!asset)return false;if(asset.deleting_at)return true;
 if(await promotionMediaReferenced(connection,key)){await exec(connection,'UPDATE site_logo SET unused_since=NULL WHERE object_key=?',[key]);return false;}
 if(!asset.unused_since){await exec(connection,'UPDATE site_logo SET unused_since=? WHERE object_key=?',[at,key]);return false;}
 if(new Date(str(asset.unused_since)).getTime()>cutoff.getTime())return false;
 await exec(connection,'UPDATE site_logo SET deleting_at=? WHERE object_key=?',[at,key]);return true;});
 if(claimed){await remove(key);await exec(db,'DELETE FROM site_logo WHERE object_key=? AND deleting_at IS NOT NULL',[key]);removed++;}
 }catch(error){failures.push(error);}}
 }
 if(failures.length)throw new AggregateError(failures,'部分推广素材清理失败，等待重试');return {removed};
}
