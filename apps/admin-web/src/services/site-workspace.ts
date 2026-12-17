import {z} from 'zod';
const row=z.record(z.string(),z.unknown());
export const siteWorkspaceResponse=z.object({site:row,current:z.object({config:row,site_drama:z.array(row),home_config:z.array(row),channel:z.array(row),promo_link:z.array(row)}),revisions:z.array(z.object({id:z.string(),version:z.number(),createdBy:z.string().nullable(),createdByUsername:z.string().nullable(),createdAt:z.string()}))});
export type Workspace=z.infer<typeof siteWorkspaceResponse>;
export type SiteRow=z.infer<typeof row>;
export type Section='detail'|'dramas'|'home'|'config'|'history';
export const siteSections=[{key:'detail',label:'基本信息',read:'site.read',write:'site.update'},{key:'dramas',label:'本站短剧',read:'site.drama.read',write:'site.drama.write'},{key:'home',label:'首页与榜单',read:'site.config.read',write:'site.config.edit'},{key:'config',label:'站点配置',read:'site.config.read',write:'site.config.edit'},{key:'history',label:'历史发布记录',read:'site.config.read',write:''}] satisfies {key:Section;label:string;read:string;write:string}[];
export function objectConfig(value:unknown):SiteRow{if(typeof value==='string'){try{return row.parse(JSON.parse(value));}catch{return {};}}return row.safeParse(value).data??{};}
export function copy<T>(value:T):T{return JSON.parse(JSON.stringify(value));}
function canonical(value:unknown):unknown{if(Array.isArray(value))return value.map(canonical);if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([key,item])=>[key,canonical(item)]));return value;}
export function equal(a:unknown,b:unknown){return JSON.stringify(canonical(a))===JSON.stringify(canonical(b));}
type Change={action:'archive';resource:'site-dramas'|'home-config';id:string;version:number}|{action:'create';resource:'site-dramas'|'home-config';values:SiteRow}|{action:'update';resource:'site-dramas'|'home-config';id:string;version:number;values:SiteRow};
const siteKeys=['agent_id','domain','appid','brand_name','logo_url','config'];
const poolKeys=['drama_id','status','recommend_enabled','weight','starts_at','ends_at','price_override'];
const homeKeys=['kind','drama_id','image_url','weight','status'];
export function workspaceChanges(original:Workspace,site:SiteRow,dramas:SiteRow[],home:SiteRow[]){
 const changed=(base:SiteRow,next:SiteRow,keys:string[])=>Object.fromEntries(keys.filter(key=>!equal(base[key],next[key])).map(key=>[key,next[key]]));
 function changes(resource:'site-dramas'|'home-config',before:SiteRow[],after:SiteRow[],keys:string[]){return [...before.filter(item=>!after.some(row=>row.id===item.id)).map(item=>({action:'archive' as const,resource,id:String(item.id),version:Number(item.version)})),...after.flatMap<Change>(item=>{
  const base=before.find(row=>row.id===item.id);
  if(!base)return [{action:'create' as const,resource,values:Object.fromEntries(keys.map(key=>[key,item[key]]))}];
  const values=changed(base,item,keys);return Object.keys(values).length?[{action:'update' as const,resource,id:String(item.id),version:Number(base.version),values}]:[];
 })];}
 return {version:Number(original.site.version),site:changed({...original.site,config:objectConfig(original.site.config)},site,siteKeys),changes:[...changes('site-dramas',original.current.site_drama,dramas,poolKeys),...changes('home-config',original.current.home_config,home,homeKeys)]};
}

export function siteDramaPrice(row:SiteRow){const overridden=row.price_override!==null&&row.price_override!==undefined;const value=overridden?row.price_override:row.global_unit_price_coin;return {text:typeof value==='number'&&Number.isFinite(value)?`${value} K币／集`:'全局价格暂不可用',source:overridden?'本站设置':'沿用全局'};}
