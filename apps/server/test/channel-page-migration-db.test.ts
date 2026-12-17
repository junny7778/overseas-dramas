import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {isolatedRbacDatabase} from '../../../qa/rbac-harness.js';import {exec,one,object} from '../src/core.js';
test('legacy channel recommendation migrates into page settings without overriding explicit pages',{skip:process.env.STUDIO_DB_TEST!=='true'},async()=>{
 const {db,cleanup}=await isolatedRbacDatabase();try{
 await exec(db,"INSERT INTO agent(id,name) VALUES(1,'migration')");await exec(db,"INSERT INTO site(id,agent_id,domain,appid,brand_name,logo_url,config,published_config) VALUES(1,1,'m.local','m','m','','{}','{}')");
 await exec(db,"INSERT INTO product(id,title,kind,price_fen) VALUES(101,'coin','coin',1),(102,'member','member',2),(103,'member2','member',3)");
 const explicit={all:{order:['102','101'],defaultProductId:'101'},member:{order:['102'],defaultProductId:null}};
 for(const [id,ids,recommend,pages]of [[1,['103','101','102'],'102',null],[2,['101','102'],'101',null],[3,['101','102'],'102',explicit],[4,null,'101',null]] as const)await exec(db,'INSERT INTO channel(id,site_id,name,product_ids,recommended_product_id,paywall_title,product_pages) VALUES(?,1,?,?,?,?,?)',[id,'c'+id,ids?JSON.stringify(ids):null,recommend,'old',pages?JSON.stringify(pages):null]);
 await exec(db,'INSERT INTO published_channel SELECT * FROM channel');
 const migration=await readFile(new URL('../migrations/059_channel_product_pages.sql',import.meta.url),'utf8');for(let i=0;i<2;i++)for(const statement of migration.split(';').map(x=>x.trim()).filter(Boolean))await exec(db,statement);
 for(const table of ['channel','published_channel']){
 const first=await one(db,`SELECT * FROM ${table} WHERE id=1`);assert.deepEqual(object(first?.product_pages),{all:{order:['103','101','102'],defaultProductId:'102'},member:{order:['103','102'],defaultProductId:'102'}});assert.equal(first?.paywall_title,null);assert.equal(first?.recommended_product_id,null);
 assert.equal(object(object((await one(db,`SELECT product_pages FROM ${table} WHERE id=2`))?.product_pages).member).defaultProductId,null);
 assert.deepEqual(object((await one(db,`SELECT product_pages FROM ${table} WHERE id=3`))?.product_pages),explicit);
 assert.equal((await one(db,`SELECT product_pages FROM ${table} WHERE id=4`))?.product_pages,null);
 }
 }finally{await cleanup();}
});
