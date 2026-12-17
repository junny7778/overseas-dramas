import {z} from 'zod';
import {identity} from './services/authorization';
let refreshScheduled=false;
function refreshAuthorization(){if(refreshScheduled)return;refreshScheduled=true;queueMicrotask(()=>{refreshScheduled=false;window.dispatchEvent(new Event('authorization-changed'));});}
import {ApiError,createAdminClient,type AdminTransportRequest} from '@drama/contracts';
export const RowSchema=z.record(z.string(),z.unknown());
export type Row=z.infer<typeof RowSchema>;
export const ListSchema=z.object({items:z.array(RowSchema),nextCursor:z.string().nullable().optional()});
export const LoginSchema=z.object({token:z.string(),role:z.string(),permissions:z.array(z.string()),siteIds:z.array(z.string())});
export const FieldSchema=z.object({key:z.string(),label:z.string(),type:z.string(),required:z.boolean().optional(),nullable:z.boolean().optional(),defaultValue:z.unknown().optional(),options:z.array(z.union([z.string(),z.object({label:z.string(),value:z.union([z.string(),z.number()])})])).optional()});
export const ResourceSchema=z.object({fields:z.array(FieldSchema),permissions:z.object({create:z.boolean(),update:z.boolean(),delete:z.boolean()})});
export type Field=z.infer<typeof FieldSchema>;
const ErrorSchema=z.object({code:z.string(),message:z.string(),requestId:z.string().optional()});
const client=createAdminClient(async({method,path,body,responseFormat}:AdminTransportRequest)=>{
 const token=sessionStorage.getItem('drama-admin-token');
 let res:Response;try{res=await fetch(`${import.meta.env.VITE_API_BASE||''}${path}`,{method,headers:{...(token?{Authorization:`Bearer ${token}`} : {}),...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});}catch{throw new ApiError('NETWORK_ERROR','网络连接失败，请检查网络后重试',0);}
 const authVersion=res.headers.get('X-Admin-Auth-Version');if(identity.id&&authVersion!==null&&Number(authVersion)!==identity.authVersion&&!path.endsWith('/me')&&!path.endsWith('/auth/login'))refreshAuthorization();
 if(res.ok&&responseFormat==='text')return res.text();
 let raw:unknown;try{raw=await res.json();}catch{throw new ApiError('SERVICE_UNAVAILABLE','服务暂时不可用，请稍后重试',res.status);}
 if(!res.ok){const error=ErrorSchema.safeParse(raw);if(error.success&&error.data.code==='PASSWORD_CHANGE_REQUIRED')refreshAuthorization();if(res.status===401){sessionStorage.removeItem('drama-admin-token');window.dispatchEvent(new Event('session-expired'));}throw new ApiError(error.success?error.data.code:'HTTP_ERROR',error.success?error.data.message:`请求失败 (${res.status})`,res.status,error.success?error.data.requestId:undefined);}
 return raw;
});
export async function request<T>(method:string,path:string,schema:z.ZodType<T>,body?:unknown):Promise<T>{return schema.parse(await client.dispatch(method,`/admin/v1${path}`,body));}
export async function exportOrders(params:URLSearchParams){
 const csv=await client.call('exportOrders',{query:Object.fromEntries(params)});
 const blob=new Blob(['\uFEFF',csv.replace(/^\uFEFF+/, '')],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download='商品与退款订单.csv';link.click();URL.revokeObjectURL(url);
}
export {client as adminClient};
