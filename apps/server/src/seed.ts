import {AdminPasswordSchema,ADMIN_PASSWORD_RULE} from '@drama/contracts';
import {completeSiteConfiguration} from '@drama/contracts';
import {initializeRbac} from './modules/admin/rbac.js';
import { agreementDrafts } from './agreement-drafts.js';
import { configuration, resources, closeResources, exec, passwordHash } from './core.js';
const ctx=resources(configuration());if(ctx.config.NODE_ENV==='production'||ctx.config.DEV_ADAPTERS!=='true')throw new Error('开发seed只允许DEV_ADAPTERS=true且非production');
try {
 const config=completeSiteConfiguration({productIds:['2001','2002'],requirePhone:true,shareQualifies:false,payChannel:'thirdparty_embed'},[{id:'2001',kind:'coin'},{id:'2002',kind:'member'}]);
 await exec(ctx.db,"INSERT IGNORE INTO agent(id,name) VALUES(1,'开发代理商')");
 for(const [sid,domain,appid] of [['1','localhost','wx-development-site-a'],['2','site-b.localhost','wx-development-site-b']])await exec(ctx.db,'INSERT IGNORE INTO site(id,agent_id,domain,appid,brand_name,logo_url,config,published_config) VALUES(?,1,?,?,?,\'\',?,?)',[sid,domain,appid,`短剧测试站${sid}`,JSON.stringify(config),JSON.stringify(config)]);
 await exec(ctx.db,"INSERT IGNORE INTO drama(id,title,cover_url,intro,tags,actors,status,total_episodes,free_episodes,unit_price_coin,member_allowed,license_until,filing_no) VALUES(1001,'重逢时刻','https://images.example.invalid/drama1001.webp','开发测试剧，非正式版权媒资','[\"都市\",\"情感\"]','[\"测试演员\"]','published',3,1,10,1,'2099-12-31','DEVELOPMENT-ONLY')");
 for(let n=1;n<=3;n++){await exec(ctx.db,"INSERT IGNORE INTO media_asset(id,vod_file_id,h264_url_path,cover_path,duration_sec,status) VALUES(?,?,?,'',120,'ready')",[1200+n,`dev-file-${n}`,`https://cdn.example.invalid/dev/1001/${n}.mp4`]);await exec(ctx.db,"INSERT IGNORE INTO episode(id,drama_id,episode_no,media_asset_id,duration_sec,status) VALUES(?,1001,?,?,120,'published')",[1100+n,n,1200+n]);}
 await exec(ctx.db,"UPDATE drama SET published_at=COALESCE(published_at,created_at) WHERE id=1001 AND status='published'");
 for(const siteId of ['1','2']){await exec(ctx.db,"INSERT IGNORE INTO site_drama(id,site_id,drama_id,weight,status) VALUES(?,?,1001,100,'active')",[1300+Number(siteId),siteId]);for(const [i,kind]of ['banner','must','hot','new'].entries())await exec(ctx.db,"INSERT IGNORE INTO home_config(id,site_id,kind,drama_id,image_url,weight) VALUES(?,?,?,1001,'https://images.example.invalid/drama1001.webp',100)",[1400+Number(siteId)*10+i,siteId,kind]);}
 await exec(ctx.db,"INSERT IGNORE INTO product(id,title,kind,price_fen,coin_base,coin_bonus,tag) VALUES(2001,'60元K币包','coin',6000,600,60,'推荐')");
 await exec(ctx.db,"INSERT IGNORE INTO product(id,title,kind,price_fen,member_days,tag) VALUES(2002,'30天会员','member',3000,30,'畅看')");
 await exec(ctx.db,'INSERT IGNORE INTO pay_merchant(id,agent_id,name,provider,config) VALUES(3001,1,\'开发支付供应商\',\'development\',?)',[JSON.stringify({notifySecret:'development-notify-secret-at-least-32-characters'})]);
 await exec(ctx.db,"UPDATE pay_merchant SET daily_limit_fen=10000000 WHERE provider='development' AND daily_limit_fen IS NULL");
 await exec(ctx.db,"INSERT IGNORE INTO channel(id,site_id,name) VALUES(4101,1,'测试投放')");await exec(ctx.db,'INSERT IGNORE INTO promo_link(id,site_id,channel_id,drama_id,episode_id) VALUES(4001,1,4101,1001,1101)');
 const password=ctx.config.ADMIN_SEED_PASSWORD;if(!password||!AdminPasswordSchema.safeParse(password).success)throw new Error('ADMIN_PASSWORD：'+ADMIN_PASSWORD_RULE);
 for(const [i,role]of ['admin','operations','support','finance'].entries())await exec(ctx.db,'INSERT IGNORE INTO admin_user(id,username,password_hash,role,site_ids) VALUES(?,?,?,?,?)',[5001+i,role,passwordHash(password),role,'["1","2"]']);
 await initializeRbac(ctx);
 for(const [i,kind,title]of [[6001,'user','用户协议'],[6002,'privacy','隐私政策'],[6003,'payment','付费协议'],[6004,'member','会员协议']])await exec(ctx.db,"INSERT IGNORE INTO agreement(id,title,kind,version_name,content,operator) VALUES(?,?,?,'current',?,'运营主体待确认')",[i,title,kind,agreementDrafts[String(kind)]]);
 await exec(ctx.db,"INSERT IGNORE INTO faq(id,question,answer) VALUES(6101,'付款后没有到账怎么办？','请在交易记录点击订单核对，仍有问题可提交工单并保留订单号。')");process.stdout.write('Seed ready: localhost/site-b.localhost, drama 1001, episodes 1101–1103, products 2001/2002, promo 4001\n');
}finally {await closeResources(ctx);}
