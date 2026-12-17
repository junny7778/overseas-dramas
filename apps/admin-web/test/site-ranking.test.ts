import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeSiteRanking,type RankedDrama} from '../src/services/site-ranking';
import {workspaceChanges,type SiteRow,type Workspace} from '../src/services/site-workspace';
const entry=(id:string,status='active',weight=100):SiteRow=>({id:'config-'+id,drama_id:id,drama_name:'Drama '+id,kind:'hot',status,weight,version:1,image_url:''});
const ranked=(id:string,source:RankedDrama['source']):RankedDrama=>({drama:{id,title:'Drama '+id},source});

test('one list preserves actual ranks and merges manual and rule sources without duplicating dramas',()=>{
 const a=entry('1');const result=mergeSiteRanking([a],[ranked('1','manual'),ranked('2','automatic'),ranked('1','automatic')]);
 assert.deepEqual(result.map(row=>[row.dramaId,row.rank,row.source,row.kind]),[['1',1,'manual','configured'],['2',2,'automatic','rule']]);
 const manual=result[0];assert.ok(manual?.kind==='configured');assert.equal(manual.record,a);assert.ok(result[1]?.kind==='rule');assert.equal('record'in result[1],false);
});
test('inactive and ineligible manual entries remain editable after ranked results with no invented status',()=>{
 const inactive=entry('3','inactive',300),ineligible=entry('4','active',200);
 const result=mergeSiteRanking([ineligible,inactive],[ranked('2','automatic')]);
 assert.deepEqual(result.map(row=>[row.dramaId,row.rank]),[['2',1],['3',null],['4',null]]);
 assert.ok(result[1]?.kind==='configured');assert.equal(result[1].record.status,'inactive');assert.equal('display_status'in result[1],false);
});
test('disabled manual rule can enter automatically, keeping its true source and existing manual configuration in one row',()=>{
 const inactive=entry('1','inactive');const result=mergeSiteRanking([inactive],[ranked('1','automatic')]);
 assert.equal(result.length,1);assert.equal(result[0]?.source,'automatic');assert.ok(result[0]?.kind==='configured');assert.equal(result[0].record,inactive);
});
test('staged removal hides stale manual ranking and new local entries remain configurable',()=>{
 const local=entry('3');local.id='local:3';const result=mergeSiteRanking([local],[ranked('1','manual'),ranked('2','automatic')]);
 assert.deepEqual(result.map(row=>row.dramaId),['2','3']);assert.equal(result[1]?.rank,null);
});
test('editing merged manual rows updates original records and never serializes rule rows or presentation fields',()=>{
 const a=entry('1');const original:Workspace={site:{id:'1',version:1,config:{}},current:{config:{},site_drama:[],home_config:[{...a}],channel:[],promo_link:[]},revisions:[]};
 const list=mergeSiteRanking([a],[ranked('1','manual'),ranked('2','automatic')]);const manual=list[0];assert.ok(manual?.kind==='configured');manual.record.weight=200;manual.record.status='inactive';
 const changes=workspaceChanges(original,original.site,[],[a]);assert.deepEqual(changes.changes,[{action:'update',resource:'home-config',id:a.id,version:1,values:{weight:200,status:'inactive'}}]);
});
test('empty rankings still retain saved manual configuration and do not mutate input order',()=>{
 const low=entry('1','active',1),high=entry('2','active',2);const configs=[low,high];assert.deepEqual(mergeSiteRanking(configs,[]).map(row=>row.dramaId),['2','1']);assert.equal(configs[0],low);assert.deepEqual(mergeSiteRanking([],[]),[]);
});
