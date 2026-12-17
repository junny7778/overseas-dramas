export const permissionGroups = {
 catalog:['read','edit','publish','archive'], media:['upload','manage','preheat'],
 site:['read','create','update','delete'], 'site.config':['read','edit','preview','publish','rollback','copy'],
 'site.drama':['read','write','price.write'], promotion:['read','write'], channel:['read','write'],
 report:['read'],finance:['read','spend.write'],
 order:['read','check','export','refund.request'], person:['read','assets.read','adjust.request','coin-grant.request','member-grant.request','qualification.write'],
 ticket:['read','write'],audit:['read'],approval:['read','refund.decide','adjust.decide','coin_grant.decide','member_grant.decide'],
 product:['read','write'],faq:['read','write'],agreement:['read','write'],agent:['read','write'],merchant:['read','write'],
 rbac:['accounts.read','accounts.write','roles.read','roles.write','assign','sessions.revoke','password.reset'],
} as const;
const platformOnly = ['catalog.','media.','agent.','merchant.','rbac.'];
const groupLabels:Record<string,string>={catalog:'短剧主库',media:'媒资',site:'站点','site.config':'站点配置','site.drama':'本站短剧',promotion:'推广链接',channel:'渠道',report:'报表',finance:'财务',order:'订单',person:'用户',ticket:'工单',audit:'审计',approval:'审批',product:'商品',faq:'常见问题',agreement:'协议',agent:'代理商',merchant:'支付商户',rbac:'权限管理'};
const actionLabels:Record<string,string>={'refund.decide':'退款审批','adjust.decide':'余额扣减审批','coin_grant.decide':'K币补偿审批','member_grant.decide':'会员补偿审批',read:'查看',write:'管理',edit:'编辑',publish:'发布',archive:'下架',upload:'上传',manage:'管理',preheat:'预热',create:'创建',update:'编辑',delete:'停用',preview:'预览',rollback:'回滚',copy:'复制','price.write':'价格覆盖管理','spend.write':'投放消耗维护',check:'主动查单',export:'导出','refund.request':'退款申请','assets.read':'全局资产查看','adjust.request':'余额扣减申请','coin-grant.request':'K币补偿申请','member-grant.request':'会员补偿申请','qualification.write':'资格变更',request:'申请','accounts.read':'账号查看','accounts.write':'账号管理','roles.read':'角色查看','roles.write':'角色管理',assign:'授权管理','sessions.revoke':'强制退出所有设备','password.reset':'重置密码'};
export type GrantScope='platform'|'all_sites'|'sites';
export interface AdminGrant {bindingId:string;roleId:string;roleName:string;scope:GrantScope;siteIds:string[];permissions:string[]}
export interface AdminActor {id:string;username:string;role:string;siteIds:string[];permissions:string[];grants:AdminGrant[];authVersion:number;mustChangePassword:boolean}
export const permissionCatalog=Object.entries(permissionGroups).flatMap(([group,actions])=>actions.map(action=>{
 const key=`${group}.${action}`;
 const platform=platformOnly.some(prefix=>key.startsWith(prefix))||key==='site.create'||key==='person.assets.read'||key==='product.write';
 const supportsPlatform=key==='finance.read'||['product','faq','agreement','audit'].includes(group)||key==='person.read'||key==='approval.read';
 return {key,group,label:`${groupLabels[group]} · ${actionLabels[action]??action.replace('.decide','审批')}`,scopes:(platform?['platform']:supportsPlatform?['platform','all_sites','sites']:['all_sites','sites']) as GrantScope[]};
}));
export const permissionDependencies:Record<string,string[]>={
 'catalog.edit':['catalog.read'],'catalog.publish':['catalog.read'],'catalog.archive':['catalog.read'],
 'media.upload':['catalog.read'],'media.manage':['catalog.read'],'media.preheat':['catalog.read'],
 'site.update':['site.read'],'site.delete':['site.read'],
 'site.config.edit':['site.config.read'],'site.config.preview':['site.config.read'],'site.config.publish':['site.config.read'],'site.config.rollback':['site.config.read'],'site.config.copy':['site.config.read','site.config.edit'],
 'site.drama.write':['site.drama.read'],'site.drama.price.write':['site.drama.read'],
 'channel.write':['channel.read'],'promotion.write':['promotion.read'],
 'product.write':['product.read'],'faq.write':['faq.read'],'agreement.write':['agreement.read'],'agent.write':['agent.read'],'merchant.write':['merchant.read'],
 'order.check':['order.read'],'order.export':['order.read'],'order.refund.request':['order.read'],
 'person.coin-grant.request':['person.read'],'person.member-grant.request':['person.read'],'person.adjust.request':['person.read'],'person.qualification.write':['person.read'],'person.assets.read':['person.read'],
 'ticket.write':['ticket.read'],
 'finance.spend.write':['finance.read'],
 ...Object.fromEntries(['refund','adjust','coin_grant','member_grant'].map(kind=>[`approval.${kind}.decide`,['approval.read']])),
};
