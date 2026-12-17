import {activeSiteConfig,resolveCheckinRewards} from '@drama/contracts';
import {z} from 'zod';
import {shallowRef} from 'vue';
import {BootstrapSchema,resolveAppearance,miniappOperations,type TransportRequest} from '@drama/contracts';
export function isSitePreview(){
 // #ifdef H5
 return new URLSearchParams(location.search).get('sitePreview')==='1';
 // #endif
 // #ifndef H5
 return false;
 // #endif
}
const record=z.record(z.string(),z.unknown());
export const liveSitePreview=shallowRef<{config:Record<string,unknown>;bootstrap:ReturnType<typeof previewBootstrap>;page?:'home'|'my'}>();
function previewBootstrap(config:Record<string,unknown>){
 const brand=record.catch({}).parse(config.brand),theme=record.catch({}).parse(config.theme);
 return BootstrapSchema.parse({version:0,brandName:brand.name??'站点预览',logoUrl:brand.logoUrl??'',appearance:resolveAppearance(activeSiteConfig(config)),theme:{primary:config.themeColor??'#ff5a4e',secondary:'#fff1ec',...theme},homeSections:config.homeSections??['banner','must','hot','new','dramas','welfare'],myEntries:config.myEntries??[],flags:{requirePhone:false,adUnlock:false,shareQualifies:false},defaultBTab:config.defaultBTab??'home',support:{hours:'09:00–21:00',enterpriseQrUrl:null,...record.catch({}).parse(config.support)},tabIcons:config.tabIcons,copy:activeSiteConfig(config).copy});
}
let payload:Promise<void>|undefined;
function previewConfig(){
 if(!payload)payload=new Promise<void>((resolve,reject)=>{
 // #ifdef H5
 const origin=import.meta.env.VITE_ADMIN_PREVIEW_ORIGIN||(import.meta.env.DEV?'http://127.0.0.1:5174':'');
 if(!origin||window.parent===window){reject(new Error('请从管理后台打开页面预览'));return;}
 const timer=setTimeout(()=>{reject(new Error('页面预览连接超时，请重新打开'));},10000);
 function receive(event:MessageEvent){
  if(event.source!==window.parent||event.origin!==origin||event.data?.type!=='site-preview-config')return;
  try{
   const config=record.parse(event.data.config),bootstrap=previewBootstrap(config);
   const page=z.enum(['home','my']).optional().parse(event.data.page);
   liveSitePreview.value={config,bootstrap,...(page?{page}:{})};clearTimeout(timer);resolve();
   window.parent.postMessage({type:'site-preview-applied',revision:event.data.revision},origin);
  }catch{window.parent.postMessage({type:'site-preview-error',revision:event.data.revision},origin);}
 }
 window.addEventListener('message',receive);
 window.addEventListener('pagehide',()=>{clearTimeout(timer);window.removeEventListener('message',receive);},{once:true});
 window.parent.postMessage({type:'site-preview-ready'},origin);
 // #endif
 });return payload.then(()=>liveSitePreview.value!.config);
}
export async function previewTransport(request:TransportRequest):Promise<unknown>{
 const config=await previewConfig(),path=request.path.split('?')[0]??'';
 const operation=Object.entries(miniappOperations).find(([,definition])=>definition.method===request.method&&new RegExp('^'+definition.path.replace(/\{[^}]+\}/g,'[^/]+')+'$').test(path))?.[0];
 if(operation==='resolveEntry')return{face:'B',landing:{route:'home'},reason:'PREVIEW'};
 if(request.method!=='GET')throw new Error('草稿预览不能执行支付、登录或数据修改');
 if(operation==='bootstrap')return previewBootstrap(config);
 const dramas=Array.from({length:6},(_,index)=>({id:`preview-${index}`,title:['示例短剧 · 遇见','示例短剧 · 归来','示例短剧 · 时光'][index%3],coverUrl:`/static/h5/photos/preview/poster${index%2+1}.png`,intro:'预览示例内容，不代表线上分发和观看权限。',totalEpisodes:80,availableEpisodes:80,completed:true,freeEpisodes:5,unitPriceCoin:50,memberAllowed:true,tags:['示例'],actors:[],status:'published'}));
 if(operation==='home')return{banners:[{id:'preview',dramaId:dramas[0]!.id,imageUrl:'/static/h5/photos/preview/hero.png',title:dramas[0]!.title}],ranks:{must:dramas,hot:[...dramas].reverse(),new:dramas},dramas:{items:dramas,nextCursor:null},welfare:{enabled:true}};
 if(operation==='homeMe')return{continueWatching:null,welfareDot:true};
 if(operation==='me')return{personId:'preview',publicId:10001,nickname:'预览用户',avatarUrl:'',phoneMasked:'138****0000',balance:1000,bonusBalance:100,memberUntil:null,autoUnlock:true,autoExplained:true,autoPlay:true,frozen:false,debt:0};
 if(operation==='welfare')return{signedToday:false,streak:2,rewards:resolveCheckinRewards(config)};
 if(operation==='products')return{items:[{id:'preview-coin',title:'示例币包',kind:'coin',priceFen:600,coinBase:600,coinBonus:60,memberDays:0,firstCharge:false,tag:'推荐'},{id:'preview-member',title:'示例月卡',kind:'member',priceFen:3000,coinBase:0,coinBonus:0,memberDays:30,firstCharge:false,tag:null}]};
 if(operation==='toolFavorites')return{items:[]};
 if(operation==='dramas'||operation==='feed'||operation==='rank')return{items:dramas,nextCursor:null};
 if(operation==='episodes')return{items:[{id:'preview-episode',dramaId:'preview-0',episodeNo:1,durationSec:60,status:'published',access:'locked',price:50,watched:false}],nextCursor:null};
 if(operation==='episodeAccess')return{access:'locked',price:50,balance:1000,autoUnlock:false,phoneBound:true,unlockMethods:['coin'],playback:null};
 if(operation==='agreementStatus')return{items:[]};
 if(operation==='drama')return dramas[0];
 if(operation==='interactions')return{liked:false,followed:false,likes:0};
 if(operation==='agreements'||operation==='faqs'||operation==='history'||operation==='follows'||operation==='ledger')return{items:[],nextCursor:null};
 throw new Error('此业务功能在草稿预览中不可操作');
}
