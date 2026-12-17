import type { FastifyRequest } from 'fastify';
import { fail } from '../core.js';
export type AuthorizationTarget={kind:'platform'}|{kind:'site';siteId:string};
export function canPermission(req:FastifyRequest,permission:string,target?:AuthorizationTarget){
 const a=req.admin;if(!a||a.mustChangePassword)return false;
 return a.grants.some(g=>g.permissions.includes(permission)&&(!target||(target.kind==='platform'?g.scope==='platform':g.scope!=='platform'&&g.siteIds.includes(target.siteId))));
}
export function requirePermission(req:FastifyRequest,permission:string,target?:AuthorizationTarget){
 if(!req.admin)fail(401,'ADMIN_LOGIN_REQUIRED','请先登录');
 if(!canPermission(req,permission,target))fail(403,'FORBIDDEN','没有执行此操作的权限或目标不在授权范围');return req.admin;
}
export function authorizedSiteIds(req:FastifyRequest,permission:string){
 if(!req.admin||req.admin.mustChangePassword)return [];
 return [...new Set(req.admin.grants.filter(g=>g.scope!=='platform'&&g.permissions.includes(permission)).flatMap(g=>g.siteIds))];
}
