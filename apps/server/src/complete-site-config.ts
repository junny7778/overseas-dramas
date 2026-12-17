import {createPool} from './core.js';
import {backfillSiteConfigurations} from './site-configuration-backfill.js';
const url=process.env.MYSQL_MAINTENANCE_URL??process.env.MYSQL_URL??process.env.DATABASE_URL;
if(!url)throw new Error('请设置具备 site 写权限及 product 读权限的 MYSQL_MAINTENANCE_URL');
const pool=createPool(url),db=await pool.getConnection();
try{
 await db.beginTransaction();
 const updated=await backfillSiteConfigurations(db);
 await db.commit();console.log(`已补齐 ${updated} 个站点配置`);
}catch(error){await db.rollback();throw error;}finally{db.release();await pool.end();}
