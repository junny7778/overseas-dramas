import {parseDevelopmentSite,type DevelopmentSite} from './development-site-config';
export {parseDevelopmentSite,type DevelopmentSite} from './development-site-config';
let initialized=false,selected:DevelopmentSite|null=null;
export function developmentSite():DevelopmentSite|null{
 // #ifdef H5
 if(typeof window!=='undefined'&&import.meta.env?.DEV===true){
  if(initialized)return selected;
  initialized=true;
  const params=new URLSearchParams(window.location.search);
  const explicit=params.has('devSite')||params.has('devAppId');
  if(explicit){selected=parseDevelopmentSite({domain:params.get('devSite'),appId:params.get('devAppId')});try{if(selected)window.sessionStorage.setItem('drama-development-site',JSON.stringify(selected));else window.sessionStorage.removeItem('drama-development-site');}catch{}return selected;}
  try{selected=parseDevelopmentSite(JSON.parse(window.sessionStorage.getItem('drama-development-site')||'null'));}catch{}
  return selected;
 }
 // #endif
 return null;
}
export function developmentStorageKey(key:string){
 // #ifdef MP-WEIXIN
 if(import.meta.env.DEV && import.meta.env.VITE_TOURIST_MODE==='true')return `${key}:tourist:${import.meta.env.VITE_TOURIST_NAMESPACE}`;
 // #endif
 const site=developmentSite();return site?`${key}:development:${site.domain}:${site.appId}`:key;}
export function developmentSiteHeaders():Record<string,string>{const site=developmentSite();return site?{'X-Development-Site':site.domain,'X-Development-AppId':site.appId}:{};}
