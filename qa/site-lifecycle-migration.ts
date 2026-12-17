import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {configuration,resources,rows,closeResources} from '../apps/server/src/core.ts';
const ctx=resources(configuration());
try{
 const before=JSON.parse(await readFile('apps/server/var/site-lifecycle-before.json','utf8'));
 const current=await rows(ctx.db,'SELECT * FROM site');const byId=new Map(current.map(row=>[String(row.id),row]));
 let checked=0;
 for(const old of before.site){const now=byId.get(String(old.id));assert.ok(now);for(const key of ['config','brand_name','logo_url','domain','appid','agent_id'])assert.deepEqual(now[key],old[key],`site ${old.id} ${key}`);assert.equal(now.status,Number(old.published_version)===0?'draft':old.status);checked++;}
 const mismatches=[];
 for(const table of ['home_config','channel','promo_link','site_drama']){const a=await rows(ctx.db,`SELECT * FROM ${table} ORDER BY site_id,id`),b=await rows(ctx.db,`SELECT * FROM published_${table} ORDER BY site_id,id`);assert.deepEqual(a,b,table+' current/projection mismatch');}
 const history=await rows(ctx.db,'SELECT COUNT(*) total FROM site_revision');
 await writeFile('qa/evidence/site-lifecycle/migration.json',JSON.stringify({checkedExistingSites:checked,currentFieldsPreserved:true,statesConverted:true,projectionsMatch:true,historicalRevisions:Number(history[0]?.total)},null,2));console.log(`PASS migration: ${checked} existing sites preserved, lifecycle converted, all four projections match`);
}finally{await closeResources(ctx);}
