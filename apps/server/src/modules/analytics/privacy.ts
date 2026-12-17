import {z} from 'zod';
import {type Context,type Sql,one,tx,exec} from '../../core.js';
import {domain} from '../../platform/domain-db.js';
export async function withAnalyticsPerson<T>(ctx:Context,personId:string,work:(db:Sql)=>Promise<T>){
 if(!/^\d+$/.test(personId))return work(ctx.db);
 return tx(ctx.db,async db=>{await exec(db,'INSERT INTO analytics_person_guard(person_id) VALUES(?) ON DUPLICATE KEY UPDATE person_id=VALUES(person_id)',[personId]);const guard=await one(db,'SELECT erased FROM analytics_person_guard WHERE person_id=? FOR UPDATE',[personId]);if(guard?.erased)return;await work(db);});
}
export async function eraseAnalyticsPerson(input:Context,personId:string){
 const ctx=domain(input,'analytics');z.string().regex(/^\d+$/).parse(personId);
 await tx(ctx.db,async db=>{await exec(db,'INSERT INTO analytics_person_guard(person_id) VALUES(?) ON DUPLICATE KEY UPDATE person_id=VALUES(person_id)',[personId]);await one(db,'SELECT person_id FROM analytics_person_guard WHERE person_id=? FOR UPDATE',[personId]);await exec(db,'UPDATE analytics_person_guard SET erased=TRUE WHERE person_id=?',[personId]);
 for(const table of ['events','entry_logs'])await ctx.clickhouse.command({query:`ALTER TABLE ${table} DELETE WHERE person_id={person:String}`,query_params:{person:personId},clickhouse_settings:{mutations_sync:'2'}});
 await exec(db,'DELETE FROM acquisition_cohort WHERE person_id=?',[personId]);
 await exec(db,"UPDATE conversion_event SET person_id=0,payload=JSON_SET(payload,'$.personId','0','$.clickId',NULL),status=IF(status='delivered',status,'not_required') WHERE person_id=?",[personId]);});
}
