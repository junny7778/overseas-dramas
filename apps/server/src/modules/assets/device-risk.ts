import { createHmac } from 'node:crypto';
import { type Context, type Sql, exec, one, num, fail } from '../../core.js';

export function rewardDevice(ctx:Context,value:unknown):string|undefined {
 if(value===undefined){if(ctx.config.NODE_ENV==='production')fail(400,'DEVICE_ID_REQUIRED','请更新客户端后领取奖励');return;}
 if(typeof value!=='string'||!/^[A-Za-z0-9_-]{16,128}$/.test(value))fail(400,'INVALID_DEVICE_ID','客户端标识无效');
 return createHmac('sha256',ctx.config.PHONE_HASH_KEY).update('reward-device:'+value).digest('hex');
}
export async function recordRewardDevice(db:Sql,deviceHash:string,personId:string,siteId:string){
 const day=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
 await exec(db,'INSERT IGNORE INTO reward_device_guard(device_hash) VALUES(?)',[deviceHash]);
 await one(db,'SELECT device_hash FROM reward_device_guard WHERE device_hash=? FOR UPDATE',[deviceHash]);
 await exec(db,'INSERT IGNORE INTO reward_device_claim(device_hash,day,person_id,site_id) VALUES(?,?,?,?)',[deviceHash,day,personId,siteId]);
 const count=num((await one(db,'SELECT COUNT(*) amount FROM reward_device_claim WHERE device_hash=? AND day=?',[deviceHash,day]))?.amount??0);
 if(count>=3)await exec(db,"INSERT INTO reward_risk_flag(device_hash,day,site_id,observed_accounts,status) VALUES(?,?,?,?,'open') ON DUPLICATE KEY UPDATE observed_accounts=GREATEST(observed_accounts,VALUES(observed_accounts))",[deviceHash,day,siteId,count]);
}
