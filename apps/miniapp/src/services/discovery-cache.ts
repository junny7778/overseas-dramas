import{z}from'zod';
import{HomeResponseSchema,type HomeResponse}from'@drama/contracts';
const Schema=z.object({namespace:z.string(),publishedVersion:z.number().int(),savedAt:z.number().finite(),home:HomeResponseSchema});
const key=(namespace:string,version:number)=>`home-discovery:${namespace}:${version}`;
export function readDiscovery(namespace:string,publishedVersion:number,now=Date.now()):HomeResponse|null {
 const cacheKey=key(namespace,publishedVersion);try{const value=Schema.safeParse(uni.getStorageSync(cacheKey));if(!value.success||value.data.namespace!==namespace||value.data.publishedVersion!==publishedVersion||value.data.savedAt>now+60000||now-value.data.savedAt>300000){uni.removeStorageSync(cacheKey);return null;}return value.data.home;}catch{return null;}
}
export function saveDiscovery(namespace:string,publishedVersion:number,home:HomeResponse,now=Date.now()):void {
 const payload=HomeResponseSchema.parse(home);try{const current=key(namespace,publishedVersion);uni.setStorageSync(current,{namespace,publishedVersion,savedAt:now,home:payload});for(const entry of uni.getStorageInfoSync().keys)if(entry.startsWith(`home-discovery:${namespace}:`)&&entry!==current)uni.removeStorageSync(entry);uni.removeStorageSync('home-cache');}catch{}
}
