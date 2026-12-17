import {validateDramaCover} from './cover-validation.js';
import { invalidateCatalog } from './cache.js';
import type {Context} from '../../core.js';
import {domain} from '../../platform/domain-db.js';
import {resourceStore,type ResourceLookup} from '../../platform/resource-store.js';
export function catalogManagement(ctx:Context,lookup:ResourceLookup){return resourceStore(domain(ctx,'catalog'),['dramas', 'episodes', 'media'],lookup,'catalog_management_receipt',invalidateCatalog,async(db,name,row)=>{if(name==='dramas')await validateDramaCover(db,row.cover_url,ctx.config.PUBLIC_API_URL);});}

import {rows,one,required} from '../../core.js';
export async function listDramaResources(input:Context,dramaId:string,resource:'episodes'|'media'){
 const db=domain(input,'catalog').db;
 required(await one(db,'SELECT id FROM drama WHERE id=?',[dramaId]));
 if(resource==='episodes')return rows(db,'SELECT * FROM episode WHERE drama_id=? ORDER BY episode_no,id',[dramaId]);
 return rows(db,'SELECT m.* FROM media_asset m WHERE EXISTS(SELECT 1 FROM episode e WHERE e.drama_id=? AND e.media_asset_id=m.id) ORDER BY m.id',[dramaId]);
}
