import {reactive} from 'vue';
import {z} from 'zod';
import type {AdminActor,AdminGrant} from '@drama/contracts';

export const GrantSchema:z.ZodType<AdminGrant>=z.object({bindingId:z.string(),roleId:z.string(),roleName:z.string(),scope:z.enum(['platform','all_sites','sites']),siteIds:z.array(z.string()),permissions:z.array(z.string())});
export const IdentitySchema:z.ZodType<AdminActor>=z.object({id:z.string(),username:z.string(),role:z.string(),permissions:z.array(z.string()),siteIds:z.array(z.string()),grants:z.array(GrantSchema),mustChangePassword:z.boolean().default(false),authVersion:z.number()});
export const identity=reactive<z.infer<typeof IdentitySchema>>({id:'',username:'',role:'',permissions:[],siteIds:[],grants:[],mustChangePassword:false,authVersion:0});
export function can(permission:string,siteId?:string){return !identity.mustChangePassword&&identity.grants.some(grant=>grant.permissions.includes(permission)&&(siteId?grant.scope!=='platform'&&grant.siteIds.includes(siteId):true));}
export const modulePermissions:Record<string,string[]>={
 'drama-studio':['catalog.read'],sites:['site.read'],agents:['agent.read'],products:['product.read'],channels:['channel.read'],'promo-links':['promotion.read'],merchants:['merchant.read'],orders:['order.read'],ledger:['finance.read'],people:['person.read'],approvals:['approval.read'],tickets:['ticket.read'],faqs:['faq.read'],agreements:['agreement.read'],reports:['report.read'],'finance-workbench':['report.read','finance.read'],'entry-logs':['report.read'],'audit-logs':['audit.read'],admins:['rbac.accounts.read'],roles:['rbac.roles.read','rbac.accounts.read'],'site-dramas':['site.drama.read'],'home-config':['site.config.read'],'media-upload':['media.upload']
};
export function canOpen(module:string){if(module==='approvals'&&identity.grants.some(grant=>grant.permissions.some(permission=>['order.refund.request','person.adjust.request','person.coin-grant.request','person.member-grant.request'].includes(permission))))return true;return (modulePermissions[module]||[]).some(permission=>can(permission));}
export const resourceWritePermissions:Record<string,string>={sites:'site.update',agents:'agent.write',products:'product.write',channels:'channel.write','promo-links':'promotion.write',merchants:'merchant.write',faqs:'faq.write',agreements:'agreement.write','site-dramas':'site.drama.write','home-config':'site.config.edit'};
