import {developmentSite,developmentStorageKey} from './development-site';
import{z}from'zod';
import{BootstrapSchema,type Bootstrap}from'@drama/contracts';
const AppearanceSchema=BootstrapSchema.pick({brandName:true,logoUrl:true,theme:true,tabIcons:true,copy:true,homeSections:true,myEntries:true});
const EnvelopeSchema=z.object({namespace:z.string(),savedAt:z.number().finite(),appearance:AppearanceSchema});
export type Appearance=z.infer<typeof AppearanceSchema>;
export function appearanceNamespace():string {
 // #ifdef H5
 const site=developmentSite();return `development-h5:${location.origin}:${import.meta.env.VITE_API_BASE_URL||''}${site?`:${site.domain}:${site.appId}`:''}`;
 // #endif
 // #ifndef H5
 if(import.meta.env.DEV && import.meta.env.VITE_TOURIST_MODE==='true')return developmentStorageKey('appearance');
 const appId=uni.getAccountInfoSync().miniProgram.appId;if(!appId)throw new Error('无法识别当前小程序站点');return `weixin:${appId}`;
 // #endif
}
const key=(namespace:string)=>`site-appearance:${namespace}`;
export function readAppearance(namespace:string,now=Date.now()):Appearance|null {
 try{const value=EnvelopeSchema.safeParse(uni.getStorageSync(key(namespace)));if(!value.success||value.data.namespace!==namespace||value.data.savedAt>now+60000||now-value.data.savedAt>86400000){uni.removeStorageSync(key(namespace));return null;}return value.data.appearance;}catch{return null;}
}
export function saveAppearance(namespace:string,bootstrap:Bootstrap,now=Date.now()):Appearance {
 const appearance=AppearanceSchema.parse(bootstrap);try{uni.setStorageSync(key(namespace),{namespace,savedAt:now,appearance})}catch{}return appearance;
}
