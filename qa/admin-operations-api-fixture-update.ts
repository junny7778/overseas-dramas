import {readFile} from 'node:fs/promises';
import {createPool,exec} from '../apps/server/src/core.js';
const fixture=JSON.parse(await readFile(new URL('./admin-operations-api-fixture.json',import.meta.url),'utf8'));
if(!/^rbac_qa_\d+_[a-f0-9]+$/.test(fixture.database))throw new Error('Only the isolated QA database may be updated');
const url=new URL(process.env.RBAC_QA_ADMIN_URL??'mysql://root:drama_local_root@127.0.0.1:23306/mysql');url.pathname='/'+fixture.database;const db=createPool(url.toString());
try{
 await exec(db,'UPDATE commerce_order SET merchant_snapshot=?,product_snapshot=?,context=?',[JSON.stringify({provider:'development',config:{}}),JSON.stringify({id:'1',title:'60元充值',kind:'coin',priceFen:6000,coinBase:600,coinBonus:60,memberDays:0,firstCharge:false,tag:null}),JSON.stringify({source:'qa'})]);
 await exec(db,"UPDATE episode SET status='published'");
 const metrics={definitionVersion:2,lifetime:{netRevenueFen:120000,payingPeople:20,roi:6},legacySourceUsers:0,spendFen:20000,grossRevenueFen:120000,currentRevenueFen:120000,refundedFen:0,paidOrders:20,payingPeople:20,memberOrders:2,cohortUsers:60,cohortRevenue:{'1':{revenueFen:60000,roi:3,mature:true},'7':{revenueFen:120000,roi:6,mature:false},'30':{revenueFen:120000,roi:6,mature:false}},day1Returning:30,day7Returning:null,day1Retention:0.5,day7Retention:null,funnel:[],generatedAt:new Date().toISOString()};
 await exec(db,'UPDATE channel_report SET metrics=?',[JSON.stringify(metrics)]);
}finally{await db.end();}
