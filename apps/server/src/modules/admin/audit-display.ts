import {object,str,type Row} from '../../core.js';
export function auditSiteLabel(row:Row,siteName?:string){
 if(row.site_id)return siteName||'站点资料不可用';
 const action=str(row.action);
 if(action==='person.view360')return '跨站点';
 if(action==='admin.login'||action.startsWith('rbac.'))return '平台操作';
 return '未记录';
}
export function auditTargetLabel(row:Row,resolved?:string){
 const action=str(row.action),prefix=action.split('.')[0]||'';
 const labels:Record<string,string>={admin:'后台账号',person:'用户',orders:'订单',order:'订单',ticket:'客服工单',tickets:'客服工单',approval:'审批申请',sites:'站点',site:'站点',dramas:'短剧',studio:'短剧',products:'商品',channels:'渠道',channel:'渠道','promo-links':'推广链接',merchants:'支付商户',agents:'代理商',agreements:'协议',faqs:'常见问题',episodes:'剧集',media:'媒资'};
 const kind=action.startsWith('rbac.role.')?'角色':action.startsWith('rbac.')?'后台账号':labels[prefix]||'操作对象';
 const details=object(row.details??{}),before=object(details.before??{}),after=object(details.after??{});
 const name=resolved||str(details.name||details.title||details.username||before.name||before.title||before.username||after.name||after.title||'');
 return kind+' · '+(name||'名称未记录（编号见详情）');
}
