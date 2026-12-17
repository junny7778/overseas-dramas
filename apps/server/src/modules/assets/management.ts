import {z} from 'zod';
import type {Context,Row} from '../../core.js';
import {domain} from '../../platform/domain-db.js';
import {resourceStore,type ResourceLookup} from '../../platform/resource-store.js';
export function assetsManagement(ctx:Context,lookup:ResourceLookup){return resourceStore(domain(ctx,'assets'),['products'],lookup,'assets_management_receipt');}

import {adminQuery,readCursor} from '../../platform/admin-query.js';
import {rows,str} from '../../core.js';
export async function assetsAdminRead(input:Context,kind:'orders'|'ledger'|'order'|'entitlement'|'entitlements',args:Record<string,unknown>):Promise<Row[]>{
 args=adminQuery(args);const ctx=domain(input,'assets');
 if(kind==='order'){const orders=await rows(ctx.db,'SELECT * FROM commerce_order WHERE id=?',[args.id]);if(orders[0])orders[0].refunds=await rows(ctx.db,'SELECT status,reason,provider_refund_no,created_at,completed_at FROM refund WHERE order_id=? ORDER BY created_at DESC',[args.id]);return orders;}
 if(kind==='entitlement')return rows(ctx.db,'SELECT * FROM episode_entitlement WHERE person_id=? AND episode_id=?',[args.personId,args.episodeId]);
 if(kind==='entitlements')return rows(ctx.db,'SELECT * FROM episode_entitlement WHERE person_id=? ORDER BY created_at DESC LIMIT 200',[args.personId]);
 const table={orders:'commerce_order',ledger:'coin_ledger'}[kind];const sites=Array.isArray(args.siteIds)?args.siteIds.map(str):[];const values:unknown[]=[...(args.siteId?[args.siteId]:sites)];let clause=args.siteId?'site_id=?':`site_id IN (${sites.map(()=>'?').join(',')||'NULL'})`;
 if(args.id){clause+=' AND id=?';values.push(args.id);}
 if(args.personId){clause+=' AND person_id=?';values.push(args.personId);}
 if(args.merchantId&&kind==='orders'){clause+=' AND merchant_id=?';values.push(z.string().regex(/^\d{1,20}$/).parse(args.merchantId));}
 if(args.agentId){clause+=' AND agent_id=?';values.push(args.agentId);}
 if(args.from){clause+=' AND created_at>=?';values.push(args.from);}
 if(args.to){clause+=' AND created_at<?';values.push(args.to);}
 if(args.status&&kind!=='ledger'){clause+=' AND status=?';values.push(args.status);}
 if(args.type&&kind==='ledger'){clause+=' AND type=?';values.push(args.type);}
 if(args.direction&&kind==='ledger'){const direction=z.enum(['in','out']).parse(args.direction);clause+=direction==='in'?' AND delta>0':' AND delta<0';}
 if(args.refType&&kind==='ledger'){clause+=' AND ref_type=?';values.push(z.string().min(1).max(40).parse(args.refType));}
 if(args.cursor){const c=readCursor(args.cursor)!;clause+=' AND (created_at,id)<(?,?)';values.push(new Date(c.time),c.id);}
 if(args.q){const columns=kind==='orders'?['id','order_no','person_id']:['id','person_id','ref_id','ref_type'];const people=Array.isArray(args.queryPersonIds)?args.queryPersonIds:[];clause+=' AND ('+columns.map(c=>`CAST(${c} AS CHAR) LIKE ?`).join(' OR ')+(people.length?` OR person_id IN (${people.map(()=>'?').join(',')})`:'')+')';values.push(...columns.map(()=>'%'+str(args.q).slice(0,100)+'%'),...people);}
 const result=await rows(ctx.db,`SELECT * FROM ${table} WHERE ${clause} ORDER BY created_at DESC,id DESC LIMIT ${args.export?10001:101}`,values);
 if(kind==='ledger'&&args.id){for(const row of result){if(row.ref_type==='refund'){const refund=await one(ctx.db,'SELECT r.order_id FROM refund r JOIN commerce_order o ON o.id=r.order_id WHERE r.id=? AND o.person_id=? AND o.site_id=?',[row.ref_id,row.person_id,row.site_id]);if(refund)row.related_order_id=str(refund.order_id);}}}
 if(args.export&&result.length>10000)fail(400,'EXPORT_LIMIT','结果超过10000条，请缩小日期范围后分批导出');return result;
}

import {fail,one} from '../../core.js';
