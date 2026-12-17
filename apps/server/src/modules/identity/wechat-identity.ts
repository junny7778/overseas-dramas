import {insertWithGeneratedIds,retryGeneratedIds} from '../../platform/generated-identifiers.js';
import {type Context,type Site,exec,fail,hash,id,one,required,rows,str,tx} from '../../core.js';
import {assertPersonAgent} from './ownership.js';
import {domain} from '../../platform/domain-db.js';

type WechatIdentity={openid:string;unionid?:string|undefined};
type Resolution={personId:string;result:'existing'|'created'|'unionid_linked'|'unionid_backfilled'|'independent'};

// Claims must come from the server-side WeChat code exchange, never from a request payload.
export async function resolveWechatIdentity(input:Context,site:Site,wx:WechatIdentity):Promise<Resolution>{
 const ctx=domain(input,'identity');
 return retryGeneratedIds(()=>tx(ctx.db,async db=>{
  const guards=[['openid',site.id,wx.openid],...(wx.unionid?[['agent-union',site.agentId,wx.unionid]]:[])].map(value=>hash(JSON.stringify(value))).sort();
  for(const key of guards)await exec(db,'INSERT INTO identity_anchor_guard(anchor_key) VALUES(?) ON DUPLICATE KEY UPDATE anchor_key=VALUES(anchor_key)',[key]);
  const live=required(await one(db,'SELECT agent_id,appid,status,published_version FROM site WHERE id=? FOR UPDATE',[site.id]));
  if(str(live.agent_id)!==site.agentId||live.appid!==site.appId||live.status!=='active'||Number(live.published_version)<=0)fail(409,'SITE_IDENTITY_CHANGED','站点身份配置已变更，请重新登录');
  const anchor=await one(db,'SELECT * FROM site_user WHERE site_id=? AND openid=? FOR UPDATE',[site.id,wx.openid]);
  if(anchor?.unionid&&wx.unionid&&anchor.unionid!==wx.unionid)fail(409,'WECHAT_IDENTITY_CHANGED','微信身份与历史记录不一致，请联系管理员核实小程序开放平台绑定');
  const candidates=wx.unionid?await rows(db,'SELECT DISTINCT u.person_id,p.status FROM site_user u JOIN site s ON s.id=u.site_id JOIN person p ON p.id=u.person_id WHERE s.agent_id=? AND u.unionid=? ORDER BY u.person_id',[site.agentId,wx.unionid]):[];
  if(anchor){
   const pid=str(anchor.person_id);await assertPersonAgent(db,pid,site.agentId);
   if(required(await one(db,'SELECT status FROM person WHERE id=? FOR UPDATE',[pid])).status!=='active')fail(409,'IDENTITY_FROZEN','身份正在处理或已停用');
   if(wx.unionid&&!anchor.unionid)await exec(db,'UPDATE site_user SET unionid=? WHERE id=?',[wx.unionid,anchor.id]);
   const conflicts=candidates.filter(row=>str(row.person_id)!==pid);
   return {personId:pid,result:conflicts.length?'independent':wx.unionid&&!anchor.unionid?'unionid_backfilled':'existing'};
  }
  const candidate=candidates.length===1?candidates[0]:undefined;if(candidate)await assertPersonAgent(db,str(candidate.person_id),site.agentId);
  const candidateActive=candidate&&required(await one(db,'SELECT status FROM person WHERE id=? FOR UPDATE',[candidate.person_id])).status==='active';
  const sameSite=candidate?await one(db,'SELECT id FROM site_user WHERE site_id=? AND person_id=? AND openid<>? LIMIT 1',[site.id,candidate.person_id,wx.openid]):undefined;
  const conflictingUnion=candidate&&wx.unionid?await one(db,'SELECT id FROM site_user WHERE person_id=? AND unionid IS NOT NULL AND unionid<>? LIMIT 1',[candidate.person_id,wx.unionid]):undefined;
  const linked=candidate&&candidateActive&&!sameSite&&!conflictingUnion;
  const pid=linked?str(candidate.person_id):id();
  if(!linked){
   await exec(db,"UPDATE identity_sequence SET next_value=LAST_INSERT_ID(next_value+1) WHERE name='public_id'");
   const allocated=required(await one(db,'SELECT LAST_INSERT_ID() public_id'));
   await insertWithGeneratedIds(db,'INSERT INTO person(id,public_id,auto_unlock,agent_id) VALUES(?,?,?,?)',[pid,allocated.public_id,site.config.autoUnlockDefault!==false,site.agentId],['PRIMARY']);
  }
  await insertWithGeneratedIds(db,'INSERT INTO site_user(id,site_id,person_id,openid,unionid) VALUES(?,?,?,?,?)',[id(),site.id,pid,wx.openid,wx.unionid??null],['PRIMARY']);
  await exec(db,"INSERT IGNORE INTO site_acquisition(person_id,site_id,source_kind,acquired_at) VALUES(?,?,'pending',UTC_TIMESTAMP(3))",[pid,site.id]);
  return {personId:pid,result:linked?'unionid_linked':candidates.length?'independent':'created'};
 }));
}
