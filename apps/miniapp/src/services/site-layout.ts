import {navigationInsets} from './navigation-insets';
import {themeDefaults} from '@drama/contracts';
import type {Bootstrap,Product} from '@drama/contracts';
export type HomeSection='banner'|'collect'|'rank'|'all'|'welfare';
const homeAliases:Record<string,HomeSection>={banner:'banner',collect:'collect',collection:'collect',collecttip:'collect',favoritetip:'collect',addbanner:'collect',addhint:'collect',rank:'rank',ranks:'rank',must:'rank',hot:'rank',new:'rank',all:'all',dramas:'all',alldramas:'all',welfare:'welfare',floatingwelfare:'welfare'};
export function homeLayout(sections:readonly string[]):HomeSection[]{return [...new Set(sections.map(value=>homeAliases[value.toLowerCase().replace(/[_-]/g,'')]).filter((value):value is HomeSection=>value!==undefined))];}
export const myMenu=[{route:'follow',name:'我的追剧',icon:'menuHeart'},{route:'history',name:'我的观看',icon:'menuPlay'},{route:'support',name:'联系客服',icon:'menuHeadset'},{route:'collect',name:'添加到我的小程序',icon:'menuStar'},{route:'transactions',name:'交易明细',icon:'menuList'},{route:'agreements',name:'用户协议',icon:'menuDoc'},{route:'auto',name:'自动解锁',icon:'menuLock'},{route:'settings',name:'设置',icon:'menuSettings'},{route:'order-check',name:'我的订单',icon:'orderCheck'}] as const;
export type MyEntry=typeof myMenu[number]['route']|'member'|'recharge'|'welfare';
export function myLayout(entries:readonly string[]):MyEntry[]{const aliases:Record<string,MyEntry>={vip:'member',member:'member',balance:'recharge',recharge:'recharge',follow:'follow',follows:'follow',history:'history',support:'support',collect:'collect',favorite:'collect',transactions:'transactions',ledger:'transactions',agreements:'agreements',agreement:'agreements',auto:'auto',autounlock:'auto',settings:'settings',orders:'order-check','order-check':'order-check',welfare:'welfare'};return [...new Set(entries.map(value=>aliases[value.toLowerCase()]).filter((value):value is MyEntry=>value!==undefined))];}
export function recommendedProduct(products:readonly Product[]):string{return products.find(product=>product.recommended===true||(product.recommended===undefined&&/推荐|推薦/.test(product.tag||'')))?.id||products[0]?.id||'';}
export function siteTheme(theme:Bootstrap['theme']|undefined):Record<string,string>{
 const primary=theme?.primary||'#ff5a4e',secondary=theme?.secondary||'#fff1ec';const color=(value:string)=>/^#[\da-f]{6}$/i.test(value);
 if(!color(primary)||!color(secondary))return {};
 const start=theme?.gradientStart||primary,end=theme?.gradientEnd||primary,customGradient=!!(theme?.gradientStart||theme?.gradientEnd)&&color(start)&&color(end);
 const overrides=Object.fromEntries(Object.entries(theme??{}).filter(([key,value])=>typeof value==='string'&&color(value)&&!(key==='primary'&&value.toLowerCase()==='#ff5a4e')&&!(key==='secondary'&&value.toLowerCase()==='#fff1ec')).map(([key,value])=>['--skin-'+key.replace(/[A-Z]/g,c=>'-'+c.toLowerCase()),value]));
 return {...navigationInsets(),...overrides,...Object.fromEntries(Object.entries({...themeDefaults,...theme}).filter(([,value])=>typeof value==='string'&&color(value)).map(([key,value])=>['--'+key.replace(/[A-Z]/g,c=>'-'+c.toLowerCase()),value])),'--page-background':customGradient?`linear-gradient(${start},${end} 160px,${theme?.page||'#f6f6f6'} 340px)`:primary.toLowerCase()==='#ff5a4e'?`linear-gradient(#ffe5de,#fff4f0 160px,${theme?.page||'#f6f6f6'} 340px)`:`linear-gradient(${secondary},${theme?.page||'#f6f6f6'} 340px)`,'--primary':primary,'--secondary':secondary,'--gradient':customGradient?`linear-gradient(100deg,${start},${end})`:primary.toLowerCase()==='#ff5a4e'?'linear-gradient(100deg,#ff7a5c,#ff4a4a)':`linear-gradient(100deg,${primary},${primary})`};
}
export function tabIcon(config:Bootstrap|undefined,route:string,active:boolean):string{
 const value=(route==='home'||route==='feed'||route==='welfare'||route==='my')?config?.tabIcons?.[route]?.[active?'active':'inactive']:undefined;
 if(value&&(value.startsWith('/static/')||/^https:\/\//i.test(value)))return value;
 return '';
}

export function defaultBRoute(config:Bootstrap|undefined):'home'|'feed'|'welfare'|'my'{const tab=config&&'defaultBTab' in config?config.defaultBTab:undefined;return tab==='feed'||tab==='welfare'||tab==='my'?tab:'home';}

export const siteText=(value:string|null|undefined,fallback:string)=>value?.trim()||fallback;
