import {z} from 'zod';
import {resolveCheckinRewards} from './checkin.js';

export const themeDefaults = {
 primary:'#ff5a4e',secondary:'#fff1ec',page:'#f6f6f6',card:'#ffffff',popup:'#ffffff',input:'#ffffff',
 text:'#1a1a1a',textSecondary:'#777777',textMuted:'#888888',inverse:'#ffffff',border:'#eeeeee',
 selected:'#fff0ec',disabled:'#cccccc',pressed:'#fde4de',success:'#208050',warning:'#a8794a',error:'#c2382e',info:'#246bce',
 nav:'#ffffff',navText:'#888888',playerBackground:'#111111',playerText:'#ffffff',memberBackground:'#1b1b1b',memberText:'#e9c58e',
 toolsPrimary:'#3a7bff',toolsBackground:'#e8f0ff',
} as const;
export const themeLabels:Record<keyof typeof themeDefaults,string>={primary:'品牌主色',secondary:'品牌辅助色',page:'页面背景',card:'卡片背景',popup:'弹层背景',input:'输入框背景',text:'主要文字',textSecondary:'次要文字',textMuted:'弱提示文字',inverse:'反色文字',border:'边框与分隔线',selected:'选中背景',disabled:'禁用色',pressed:'按下背景',success:'成功',warning:'警告',error:'错误',info:'信息',nav:'导航背景',navText:'未选中导航',playerBackground:'播放器背景',playerText:'播放器文字',memberBackground:'会员背景',memberText:'会员文字',toolsPrimary:'工具页主色',toolsBackground:'工具页背景'};
const hex=z.string().regex(/^#[0-9a-fA-F]{6}$/);
export const ThemeSchema=z.object({primary:hex.optional(),secondary:hex.optional(),gradientStart:hex.optional(),gradientEnd:hex.optional(),...Object.fromEntries(Object.keys(themeDefaults).filter(key=>key!=='primary'&&key!=='secondary').map(key=>[key,hex.optional()]))}).catchall(hex);
export type Theme=Record<string,string|undefined>;
export const ModuleInstanceSchema=z.object({id:z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/),type:z.string().min(1).max(80),region:z.enum(['content','floating']),enabled:z.boolean(),settings:z.object({title:z.string().max(60).optional()}).strict()}).strict();
export type ModuleInstance=z.infer<typeof ModuleInstanceSchema>;
export const AppearanceSchema=z.object({templateId:z.string().min(1).max(80),schemaVersion:z.number().int().positive(),layouts:z.object({home:z.array(ModuleInstanceSchema).max(20),my:z.array(ModuleInstanceSchema).max(30)}).strict()}).strict();
export type SiteAppearance=z.infer<typeof AppearanceSchema>;
export type LayoutPage=keyof SiteAppearance['layouts'];
export type ModuleDefinition={type:string;label:string;pages:LayoutPage[];regions:ModuleInstance['region'][];max:number;removable:boolean;hideable:boolean;empty:'hide'|'placeholder';fields:readonly string[]};
const module=(type:string,label:string,pages:LayoutPage[],regions:ModuleInstance['region'][]=['content']):ModuleDefinition=>({type,label,pages,regions,max:1,removable:true,hideable:true,empty:'hide',fields:['banner','rank'].includes(type)?[]:['title']});
export const classicModules:ModuleDefinition[]=[module('banner','横幅轮播',['home']),module('collect','添加到我的小程序引导',['home','my']),module('rank','组合榜单（并排展示）',['home']),module('must','必看榜',['home']),module('hot','热播榜',['home']),module('new','新剧榜',['home']),module('all','全部剧目',['home']),module('welfare','福利入口',['home','my'],['floating']),...Object.entries({member:'会员卡',recharge:'钱包与充值',follow:'我的追剧',history:'我的观看',support:'联系客服',transactions:'交易明细',agreements:'用户协议',auto:'自动解锁',settings:'设置','order-check':'我的订单'}).map(([type,label])=>module(type,label,['my']))];
export function instance(type:string,index=0,region:ModuleInstance['region']=type==='welfare'?'floating':'content'):ModuleInstance{return{id:`${type}-${index}`,type,region,enabled:true,settings:{}};}
export const defaultLayouts:SiteAppearance['layouts']={home:['banner','collect','rank','all','welfare'].map((type,index)=>instance(type,index,type==='welfare'?'floating':'content')),my:['member','recharge','follow','history','order-check','transactions','agreements','support','auto','collect','settings','welfare'].map((type,index)=>instance(type,index,type==='welfare'?'floating':'content'))};
export const siteTemplates=[{id:'classic',name:'经典短剧',description:'当前短剧、工具与账户页面的完整模板',version:'1.0.0',schemaVersion:1,capability:'classic:1',modules:classicModules,defaultLayouts,defaultTheme:themeDefaults,pages:[{id:'home',name:'短剧首页',editable:true},{id:'my',name:'我的',editable:true},...['启动与品牌','工具与收藏','推荐','搜索与榜单','播放器与选集','福利','账户与设置','充值与会员','支付结果与弹层','客服与协议'].map(id=>({id,name:id,editable:false}))]}];
export function templateDefinition(id:string){const result=siteTemplates.find(template=>template.id===id);if(!result)throw new Error(`模板 ${id} 未安装，请恢复可用模板或安装对应客户端代码`);return result;}
const homeAliases:Record<string,string>={addhint:'collect',collecttip:'collect',favoritetip:'collect',addbanner:'collect',collection:'collect',dramas:'all',alldramas:'all',ranks:'rank',floatingwelfare:'welfare'};
const myAliases:Record<string,string>={vip:'member',balance:'recharge',follows:'follow',favorite:'collect',ledger:'transactions',agreement:'agreements',autounlock:'auto',orders:'order-check'};
export function upgradeMyOrders(appearance:SiteAppearance):SiteAppearance{
 const items=appearance.layouts.my;
 const old=['member','recharge','follow','history','support','collect','transactions','agreements','auto','settings','welfare'];
 if(items.map(i=>i.type).join(',')===old.join(',')&&items.every(i=>i.enabled&&!i.settings.title))appearance.layouts.my=structuredClone(defaultLayouts.my);
 else if(items.length>0&&!items.some(i=>i.type==='order-check')&&items.length<30){const after=items.findIndex(i=>i.type==='history');let suffix=0;let added=instance('order-check',items.length);while(items.some(i=>i.id===added.id))added={...added,id:`orders-default-${++suffix}`};items.splice(after>=0?after+1:Math.min(4,items.length),0,added);}
 for(const item of appearance.layouts.my)if(item.type==='order-check'&&item.settings.title==='订单核对')item.settings.title='我的订单';
 return appearance;
}
export function resolveAppearance(config:Record<string,unknown>):SiteAppearance{
 if(config.appearance!==undefined){const value=validateAppearance(config.appearance);return config.myOrdersLayoutVersion===1?value:upgradeMyOrders(value);}
 const layouts=structuredClone(defaultLayouts);
 for(const [page,key]of [['home','homeSections'],['my','myEntries']] as const){const source=z.array(z.string()).safeParse(config[key]);if(!source.success)continue;const seen=new Set<string>();layouts[page]=source.data.flatMap((value,index)=>{const key=value.toLowerCase().replace(/[_]/g,'');let type=(page==='home'?homeAliases:myAliases)[key]??key;if(page==='home'&&['must','hot','new'].includes(type))type='rank';if(seen.has(type)||!classicModules.some(item=>item.type===type&&item.pages.includes(page)))return [];seen.add(type);return[instance(type,index,type==='welfare'?'floating':'content')];});}
 const value:SiteAppearance={templateId:'classic',schemaVersion:1,layouts};return config.myOrdersLayoutVersion===1?value:upgradeMyOrders(value);
}
export function validateAppearance(value:unknown):SiteAppearance{
 const appearance=AppearanceSchema.parse(value),definition=templateDefinition(appearance.templateId);
 if(appearance.schemaVersion!==definition.schemaVersion)throw new Error('模板配置版本不兼容');
 for(const page of ['home','my'] as const){appearance.layouts[page]=appearance.layouts[page].filter(item=>item.type!=='subscribe');const ids=new Set<string>(),counts=new Map<string,number>();for(const item of appearance.layouts[page]){const rule=definition.modules.find(rule=>rule.type===item.type&&rule.pages.includes(page));if(!rule)throw new Error(`${page} 不支持模块 ${item.type}`);if(item.type==='welfare')item.region='floating';if(!rule.fields.includes('title'))delete item.settings.title;if(!rule.regions.includes(item.region))throw new Error(`${rule.label} 不允许放入 ${item.region} 区域`);if(ids.has(item.id))throw new Error('模块实例 ID 不能重复');ids.add(item.id);const count=(counts.get(item.type)??0)+1;counts.set(item.type,count);if(count>rule.max)throw new Error(`${rule.label} 最多允许 ${rule.max} 个`);if(!rule.hideable&&!item.enabled)throw new Error(`${rule.label} 不能隐藏`);}for(const rule of definition.modules.filter(rule=>rule.pages.includes(page)&&!rule.removable))if(!counts.has(rule.type))throw new Error(`${rule.label} 必须保留`);}
 return appearance;
}
export function visibleModules(config:Record<string,unknown>,page:LayoutPage){return resolveAppearance(config).layouts[page].filter(item=>item.enabled);}
export function switchTemplate(config:Record<string,unknown>,targetId:string){const current=resolveAppearance(config),target=templateDefinition(targetId);const saved=z.record(z.string(),AppearanceSchema).catch({}).parse(config.templateConfigurations);const incompatible=Object.entries(current.layouts).flatMap(([page,items])=>items.filter(item=>!target.modules.some(rule=>rule.type===item.type&&rule.pages.includes(page as LayoutPage)&&rule.regions.includes(item.region))).map(item=>item.type));const appearance=saved[targetId]??{templateId:target.id,schemaVersion:target.schemaVersion,layouts:structuredClone(target.defaultLayouts)};return{incompatible,config:{...config,appearance:validateAppearance(appearance),templateConfigurations:{...saved,[current.templateId]:current}}};}
export function themeContrast(a:string,b:string){const lum=(hex:string)=>{const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(n=>n<=0.04045?n/12.92:((n+0.055)/1.055)**2.4);return rgb[0]!*0.2126+rgb[1]!*0.7152+rgb[2]!*0.0722;};const x=lum(a),y=lum(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
export function themeWarnings(theme:Theme){const t={...themeDefaults,...theme};return [['text','card'],['text','page'],['text','popup'],['memberText','memberBackground'],['playerText','playerBackground']].flatMap(([a,b])=>themeContrast(t[a as keyof typeof t]!,t[b as keyof typeof t]!)<3?[`${themeLabels[a as keyof typeof themeLabels]}与${themeLabels[b as keyof typeof themeLabels]}对比度不足 3:1`]:[]);}

export function activeSiteConfig(source:Record<string,unknown>):Record<string,unknown>{
 const config={...source};
 if(config.myOrdersLayoutVersion!==1){config.appearance=resolveAppearance(config);config.myOrdersLayoutVersion=1;if(config.templateConfigurations!==undefined){const saved=z.record(z.string(),AppearanceSchema).safeParse(config.templateConfigurations);if(saved.success)config.templateConfigurations=Object.fromEntries(Object.entries(saved.data).map(([key,value])=>[key,upgradeMyOrders(value)]));}}
 for(const key of ['requirePaymentConfirmation','requireGuardianConfirmation','dailySpendLimitFen','monthlySpendLimitFen','attributionWindowDays','subscriptionTemplates','notificationTemplates','subscriptionReward','collectionReward','collectReward','favoriteReward'])delete config[key];
 if(Array.isArray(config.myEntries))config.myEntries=config.myEntries.filter(item=>item!=='subscribe');
 if(config.appearance!==undefined)config.appearance=validateAppearance(config.appearance);
 if(config.templateConfigurations!==undefined){const saved=z.record(z.string(),AppearanceSchema).safeParse(config.templateConfigurations);if(saved.success)config.templateConfigurations=Object.fromEntries(Object.entries(saved.data).map(([key,value])=>[key,{...value,layouts:{home:value.layouts.home.filter(item=>item.type!=='subscribe'),my:value.layouts.my.filter(item=>item.type!=='subscribe')}}]));}
 if(config.copy&&typeof config.copy==='object'&&!Array.isArray(config.copy)){
  const copy=z.record(z.string(),z.unknown()).parse(config.copy);
  if(typeof copy.welfareRules==='string'&&/订阅|收藏.*奖励/.test(copy.welfareRules))delete copy.welfareRules;
  config.copy=copy;
 }
 if(config.appearance===undefined)config.appearance=resolveAppearance(config);
 const record=(value:unknown)=>z.record(z.string(),z.unknown()).parse(value??{});
 const theme=record(config.theme);
 return {...config,siteConfigVersion:1,requirePhone:config.requirePhone??true,shareQualifies:config.shareQualifies??false,autoUnlockDefault:config.autoUnlockDefault??true,payChannel:config.payChannel??'thirdparty_embed',defaultBTab:config.defaultBTab??'home',productIds:config.productIds??[],recommendedProductId:config.recommendedProductId??null,checkinRewards:resolveCheckinRewards(config),theme:{...themeDefaults,...theme,primary:config.themeColor??theme.primary??themeDefaults.primary},support:{hours:'09:00–21:00',enterpriseQrUrl:null,...record(config.support)},copy:{balanceTitle:'K币余额',welfareTitle:'每日签到 领免费K币',welfareFloat:'',paymentNotice:'',welfareRules:'',...record(config.copy)},tabIcons:config.tabIcons??{},homeSections:config.homeSections??['banner','addHint','must','hot','new','dramas','welfare'],myEntries:config.myEntries??['member','recharge','follow','history','order-check','transactions','agreements','support','auto','collect','settings','welfare']};
}
