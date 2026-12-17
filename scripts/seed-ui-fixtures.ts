import mysql from 'mysql2/promise';
import {z} from 'zod';
if(process.env.NODE_ENV==='production'||process.env.DEV_ADAPTERS!=='true')throw new Error('UI fixture只允许显式开发模式');
const db=await mysql.createConnection(z.string().parse(process.env.DATABASE_URL));
try{
 const photos='http://127.0.0.1:8785/photos';
 await db.beginTransaction();
 await db.execute('UPDATE drama SET cover_url=? WHERE id=1001',[`${photos}/poster1.png`]);
 await db.execute('UPDATE home_config SET image_url=? WHERE drama_id=1001',[`${photos}/hero.png`]);
 await db.execute('UPDATE media_asset SET h264_url_path=? WHERE id IN (1201,1202,1203)',['http://127.0.0.1:8785/playback-test.mp4']);
 const titles=['引朱砂','半生烟火半生局','旧庭不渡春','故乡无月明','谁念西风独自凉','如果情深不负','逆光而来','春色寄情人','春日来信','曾逢君时花照眼'];
 const totals=[62,37,62,50,71,56,48,60,48,62];
 for(const [index,title]of titles.entries()){
  const id=String(8001+index);const count=totals[index]||30;
  await db.execute("INSERT INTO drama(id,title,cover_url,intro,tags,actors,status,total_episodes,free_episodes,unit_price_coin,member_allowed,license_until,filing_no,completed) VALUES(?,?,?,?,?,?,'published',?,5,100,?,'2099-12-31','LOCAL-UI-FIXTURE',?) ON DUPLICATE KEY UPDATE title=VALUES(title),cover_url=VALUES(cover_url)",[id,title,`${photos}/poster${index+1}.png`,'命运让我们相遇，一场关于爱与勇气的故事。仅供本地界面与播放验收，非正式上线剧目。',JSON.stringify(['剧情','情感']),JSON.stringify(['示例演员']),count,index===4?0:1,[1,3,5,6,8,10].includes(index+1)?1:0]);
  for(let n=1;n<=count;n++){
   const mediaId=String(100000+index*100+n),episodeId=String(200000+index*100+n);
   await db.execute("INSERT IGNORE INTO media_asset(id,vod_file_id,h264_url_path,cover_path,duration_sec,status) VALUES(?,?,?,'',12,'ready')",[mediaId,`ui-${id}-${n}`,'http://127.0.0.1:8785/playback-test.mp4']);
   await db.execute("INSERT IGNORE INTO episode(id,drama_id,episode_no,media_asset_id,duration_sec,status) VALUES(?,?,?,?,12,'published')",[episodeId,id,n,mediaId]);
  }
  for(const siteId of ['1','2']){
   await db.execute("INSERT INTO site_drama(id,site_id,drama_id,weight,status) VALUES(?,?,?,?,'active') ON DUPLICATE KEY UPDATE weight=VALUES(weight)",[String(300000+Number(siteId)*100+index),siteId,id,1000-index]);
   for(const [rank,kind] of ['must','hot','new'].entries())await db.execute("INSERT IGNORE INTO home_config(id,site_id,kind,drama_id,image_url,weight) VALUES(?,?,?,?,?,?)",[String(400000+Number(siteId)*1000+rank*100+index),siteId,kind,id,`${photos}/poster${index+1}.png`,1000-index]);
  }
 }
 await db.execute('UPDATE site SET brand_name=? WHERE id=1',['墨柒短剧']);
 const productFixtures=[
 ['8201','首充1500K币','coin',990,990,510,0,'首充专享',1],
 ['8202','充值3290K币','coin',2990,2990,300,0,'',0],
 ['8203','充值5990K币','coin',4990,4990,1000,0,'热卖',0],
 ['8204','充值12990K币','coin',9990,9990,3000,0,'超值',0],
 ['8205','周卡会员','member',1990,0,0,7,'',0],
 ['8206','月卡会员','member',3990,0,0,30,'推荐',0],
 ['8207','年卡会员','member',19900,0,0,365,'最划算',0]
 ];
 for(const[index,p]of productFixtures.entries())await db.execute('INSERT INTO product(id,site_id,title,kind,price_fen,coin_base,coin_bonus,member_days,tag,is_first_charge,sort) VALUES(?,1,?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE title=VALUES(title),sort=VALUES(sort)',[p[0],...p.slice(1),-100+index]);
 await db.execute("INSERT IGNORE INTO promo_link(id,site_id,channel_id,drama_id,episode_id) VALUES(8401,1,4101,8001,200001)");
 await db.execute("UPDATE drama SET published_at=COALESCE(published_at,created_at) WHERE filing_no='LOCAL-UI-FIXTURE'");
 await db.commit();
 console.log('UI fixtures seeded: 10 dramas, 556 episodes, signed local test video. QA base IDs unchanged.');
}catch(error){await db.rollback();throw error;}finally{await db.end();}
