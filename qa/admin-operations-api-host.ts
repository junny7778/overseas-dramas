import {writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {Fault,exec,hash,passwordHash} from '../apps/server/src/core.js';
import {permissionCatalog} from '../packages/contracts/src/rbac.js';
import {buildApp} from '../apps/server/src/app.js';
import {isolatedRbacDatabase,seedRbacAccount} from './rbac-harness.js';
const {ctx,db,cleanup,name}=await isolatedRbacDatabase();
try{
 await exec(db,"INSERT INTO agent(id,name) VALUES(1,'验收代理商')");
 for(const sid of [1,2])await exec(db,"INSERT INTO site(id,agent_id,domain,appid,brand_name,logo_url,config,published_config) VALUES(?,1,?,?,?,'','{}','{}')",[sid,`ops-${sid}.local`,`ops-${sid}`,`验收站点${sid}`]);
 await seedRbacAccount(db,{id:'100',username:'ops-admin',permissions:permissionCatalog.map(p=>p.key),allSites:true,protected:true});
 await seedRbacAccount(db,{id:'101',username:'ops-site-one',permissions:['person.read','order.read','finance.read','ticket.read','ticket.write','report.read','approval.read'],siteIds:['1']});
 await exec(db,"DELETE FROM admin_role_binding WHERE admin_id=101 AND scope='platform'");
 for(const [id,token]of [[100,'root'],[101,'scoped']] as const){await exec(db,'UPDATE admin_user SET password_hash=? WHERE id=?',[passwordHash('OpsAcceptance!123456'),id]);await exec(db,'INSERT INTO admin_session(token_hash,admin_id,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 8 HOUR))',[hash(token),id]);}
 await exec(db,"INSERT INTO person(id,public_id,nickname) VALUES(1001,9001,'甲用户'),(1002,9002,'乙用户')");
 for(const [id,pid,sid]of [[1,1001,1],[2,1002,2]])await exec(db,"INSERT INTO site_user(id,person_id,site_id,openid) VALUES(?,?,?,?)",[id,pid,sid,`openid-${id}`]);
 for(let i=1;i<=105;i++){
 await exec(db,"INSERT INTO commerce_order(id,order_no,idempotency_key,person_id,site_id,agent_id,merchant_id,product_id,product_snapshot,merchant_snapshot,amount_fen,platform,pay_method,status,context,expires_at,created_at) VALUES(?,?,?,1001,1,1,1,1,'{\"title\":\"测试充值\"}','{}',6000,'android','thirdparty_embed',?,'{}','2026-10-23','2026-10-21 16:00:00')",[i,`ORDER-${i}`,`key-${i}`,i===1?'REFUNDED':'CREDITED']);
 await exec(db,"INSERT INTO ticket(id,ticket_no,person_id,site_id,type,description,image_urls,agreement_version) VALUES(?,?,1001,1,'payment','支付问题','[]','v1')",[i,`T-${i}`]);
 await exec(db,"INSERT INTO coin_ledger(id,person_id,delta,balance_after,type,ref_type,ref_id,site_id,agent_id) VALUES(?,1001,10,10,'base','order',?,1,1)",[i,String(i)]);
 await exec(db,"INSERT INTO approval(id,site_id,kind,target_id,payload,requester_id,reason) VALUES(?,1,'refund',?,'{}',101,'退款验收')",[i,String(i)]);
 }
 await exec(db,"INSERT INTO commerce_order(id,order_no,idempotency_key,person_id,site_id,agent_id,merchant_id,product_id,product_snapshot,merchant_snapshot,amount_fen,platform,pay_method,status,context,expires_at,created_at) VALUES(200,'OTHER','other',1002,2,1,1,1,'{}','{}',6000,'android','thirdparty_embed','CREDITED','{}','2026-10-23','2026-10-22 16:00:00')");


 await seedRbacAccount(db,{id:'102',username:'ops-reviewer',permissions:permissionCatalog.map(p=>p.key),allSites:true});
 await exec(db,'UPDATE admin_user SET password_hash=? WHERE id=102',[passwordHash('OpsAcceptance!123456')]);
 await exec(db,"INSERT INTO wallet(person_id,balance) VALUES(1001,500),(1002,20)");
 await exec(db,"INSERT INTO product(id,title,kind,price_fen,coin_base,coin_bonus,member_days) VALUES(1,'60元充值','coin',6000,600,60,0),(2,'30天会员','member',3000,0,0,30)");
 await exec(db,"INSERT INTO channel(id,site_id,name) VALUES(1,1,'搜索投放'),(2,2,'社交投放')");
 await exec(db,"INSERT INTO pay_merchant(id,agent_id,name,provider,config) VALUES(1,1,'验收商户','development','{}')");
 await exec(db,"INSERT INTO faq(id,question,answer) VALUES(1,'付款后没有到账怎么办？','请提供订单号，我们会核查支付状态。')");
 await exec(db,"INSERT INTO agreement(id,title,kind,version_name,content,operator) VALUES(1,'会员服务协议','member','2026-10','会员权益及退款说明','验收运营方')");
 await exec(db,"INSERT INTO report_daily(id,site_id,agent_id,day,metrics) VALUES(1,1,1,'2026-10-21','{\"paidOrders\":20,\"revenueFen\":120000,\"newUsers\":60}')");
 await exec(db,"INSERT INTO channel_report(id,site_id,agent_id,channel_id,day,metrics) VALUES(1,1,1,1,'2026-10-21','{\"spendFen\":20000,\"revenueFen\":120000}')");
 await exec(db,"INSERT INTO channel_spend(id,site_id,agent_id,channel_id,day,amount_fen,source,updated_by) VALUES(1,1,1,1,'2026-10-21',20000,'验收消耗',100)");
 await exec(db,"INSERT INTO media_asset(id,vod_file_id,h264_url_path,cover_path,duration_sec) VALUES(1,'ops-video','/ops.mp4','/ops.jpg',60)");
 await exec(db,"INSERT INTO drama(id,title,cover_url,intro,tags,actors,status,total_episodes,free_episodes,unit_price_coin,license_until,filing_no) VALUES(1,'验收短剧','https://example.test/cover.jpg','用于后台验收','[]','[]','published',1,1,10,'2028-01-01','QA-1')");
 await exec(db,"INSERT INTO episode(id,drama_id,episode_no,media_asset_id,duration_sec,status) VALUES(1,1,1,1,60,'published')");
 await exec(db,"INSERT INTO site_drama(id,site_id,drama_id,status) VALUES(1,1,1,'active')");
 await exec(db,"INSERT INTO promo_link(id,site_id,channel_id,drama_id,episode_id) VALUES(1,1,1,1,1)");
 const {createClient}=createRequire(new URL('../apps/server/package.json',import.meta.url))('@clickhouse/client');
 const maintenance=createClient({url:'http://127.0.0.1:18123',username:ctx.config.CLICKHOUSE_USERNAME,password:ctx.config.CLICKHOUSE_PASSWORD});
 await maintenance.command({query:`CREATE DATABASE ${name}`});
 const ch=createClient({url:'http://127.0.0.1:18123',username:ctx.config.CLICKHOUSE_USERNAME,password:ctx.config.CLICKHOUSE_PASSWORD,database:name});
 await ch.command({query:"CREATE TABLE entry_logs (id String,person_id String,site_id String,agent_id String,at DateTime64(3,'UTC'),face String,reason String,raw String) ENGINE=MergeTree ORDER BY (site_id,at,id)"});
 await ch.insert({table:'entry_logs',format:'JSONEachRow',values:[{id:'1',person_id:'1001',site_id:'1',agent_id:'1',at:'2026-10-22 01:00:00.000',face:'B',reason:'EXISTING_QUALIFICATION',raw:'{}'}]});
 await ctx.clickhouse.close();ctx.clickhouse=ch;
 ctx.config.ADMIN_ORIGINS='http://127.0.0.1:5174,http://localhost:5174,http://127.0.0.1:5176,http://localhost:5176';
 await exec(db,'UPDATE commerce_order SET merchant_snapshot=?,product_snapshot=?,context=?',[JSON.stringify({provider:'development',config:{}}),JSON.stringify({id:'1',title:'60元充值',kind:'coin',priceFen:6000,coinBase:600,coinBonus:60,memberDays:0,firstCharge:false,tag:null}),JSON.stringify({source:'qa'})]);
 const app=await buildApp(ctx);await app.listen({host:'127.0.0.1',port:3305});
 await writeFile(new URL('./admin-operations-api-fixture.json',import.meta.url),JSON.stringify({api:'http://127.0.0.1:3305',database:name,username:'ops-admin',reviewer:'ops-reviewer',scoped:'ops-site-one',password:'OpsAcceptance!123456'}),{mode:0o600});
 console.log('Isolated operations API ready on 3305; credentials in qa/admin-operations-api-fixture.json');
 await new Promise<void>(resolve=>{process.once('SIGINT',resolve);process.once('SIGTERM',resolve);});await app.close();await maintenance.command({query:`DROP DATABASE ${name}`});await maintenance.close();
}finally{await cleanup();}
