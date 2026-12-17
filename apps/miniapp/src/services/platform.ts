import {probeHevcDecoder} from './video-codec';
import {videoHeadBudget,fetchVideoHead} from './video-head';
import {requestVideoHead} from './video-head-mp';
import {isSitePreview} from './site-preview';
import {savePendingPayment,readPendingPayment} from './payment-return';
import {track} from './telemetry-buffer';
import {paymentFailure,PaymentPlatformError} from './payment-outcome';
import{selectVideoQuality,type VideoQuality}from'./video-quality';
import type { Order } from '@drama/contracts';
export const isBrowser = () => {
  // #ifdef H5
  return true;
  // #endif
  // #ifndef H5
  return false;
  // #endif
};
export async function loginCode(): Promise<string> {
  // #ifdef MP-WEIXIN
  if (import.meta.env.DEV && import.meta.env.VITE_TOURIST_MODE === 'true' && import.meta.env.VITE_DEV_IDENTITY) return `dev:${import.meta.env.VITE_DEV_IDENTITY}`;
  // #endif
  if (isBrowser()) {
    if (import.meta.env.DEV && import.meta.env.VITE_DEV_IDENTITY) return `dev:${import.meta.env.VITE_DEV_IDENTITY}`;
    throw new Error('微信登录仅能在小程序内完成；开发验收请配置 VITE_DEV_IDENTITY');
  }
  return new Promise((resolve, reject) => uni.login({ provider:'weixin', success:r => r.code ? resolve(r.code) : reject(new Error('未取得微信登录凭证')), fail:reject }));
}
export const toast = (title:string) => uni.showToast({ title, icon:'none', duration:2400 });
export const clipboard = (data:string) => new Promise<void>((resolve,reject) => uni.setClipboardData({data,success:()=>resolve(),fail:reject}));
export const paste = () => new Promise<string>((resolve,reject) => uni.getClipboardData({success:r=>resolve(r.data),fail:reject}));
export const pay = (order:Order) => {const started=Date.now();return new Promise<void>((resolve,reject) => {
  if(!['CREATED','PAYING'].includes(order.status)||Date.parse(order.expiresAt)<=Date.now())return reject(new Error('支付已截止，请核对订单结果'));
  if(isSitePreview())return reject(new Error('预览不能支付'));
  if (!order.payment) return reject(new PaymentPlatformError('failed'));
  const previous=readPendingPayment();const pending=previous?.orderNo===order.orderNo?previous:savePendingPayment(order);
  if (isBrowser()) return reject(new PaymentPlatformError('unknown'));
  if (order.payment.method==='thirdparty_embed') uni.openEmbeddedMiniProgram({appId:order.payment.appId,path:order.payment.path,extraData:{...order.payment.extraData,requestId:pending.requestId,source:pending.source},success:()=>resolve(),fail:reject});
  else uni.requestPayment({...order.payment,provider:'wxpay',orderInfo:'',success:()=>resolve(),fail:reject});
}).then(()=>{track('pay_callback_client',{...order.context,orderNo:order.orderNo,platform:platformName(),elapsedMs:Date.now()-started,result:'unknown',platformReturned:true});},(error:unknown)=>{const failure=paymentFailure(error);track('pay_callback_client',{...order.context,orderNo:order.orderNo,platform:platformName(),elapsedMs:Date.now()-started,result:failure.outcome});throw failure;});};
export function platformName():'ios'|'android'|'pc' {
  const name=uni.getSystemInfoSync().platform;
  return name==='ios'?'ios':name==='android'?'android':'pc';
}
export function protectCapture() {
  // #ifdef MP-WEIXIN
  if(typeof uni.setVisualEffectOnCapture==='function')uni.setVisualEffectOnCapture({visualEffect:'hidden',fail:()=>{}});
  // #endif
}
export function browserEntryQuery():Record<string,string>{
 // #ifdef H5
 return Object.fromEntries(new URLSearchParams(window.location.search));
 // #endif
 // #ifndef H5
 return {};
 // #endif
}

// Capability is proved by decoding the bundled HEVC sample, never inferred from device model.
let codecPromise: Promise<import('./video-codec').VideoCodec> | undefined;
let codecDisabled = false;
export async function preferredVideoCodec(): Promise<import('./video-codec').VideoCodec> {
  if (isBrowser() || codecDisabled) return 'h264';
  // #ifdef MP-WEIXIN
  if (!codecPromise) {
    codecPromise = probeHevcDecoder(typeof wx !== 'undefined' && typeof wx.createVideoDecoder === 'function' ? () => wx.createVideoDecoder!() : undefined);
  }
  return codecPromise;
  // #endif
  // #ifndef MP-WEIXIN
  return 'h264';
  // #endif
}
export function disableHevcForSession() { codecDisabled = true; }
declare const wx: { createVideoDecoder?: () => import('./video-codec').CodecProbeDecoder };

let knownQuality:VideoQuality|undefined;
function browserQuality():VideoQuality{const connection:unknown=Reflect.get(navigator,'connection');const type=typeof connection==='object'&&connection!==null?Reflect.get(connection,'effectiveType'):undefined;return selectVideoQuality(typeof type==='string'?type:'unknown');}
export async function preferredVideoQuality():Promise<VideoQuality>{
 if(isBrowser())return browserQuality();
 const existing=knownQuality;if(existing)return existing;return new Promise(resolve=>uni.getNetworkType({success:value=>{const quality=selectVideoQuality(value.networkType);knownQuality=quality;resolve(quality)},fail:()=>resolve('720p')}));
}
export function observeNetwork(listener:(connected:boolean,quality:VideoQuality)=>void):()=>void {
 // #ifdef H5
 const changed=()=>listener(navigator.onLine,browserQuality());const connection:unknown=Reflect.get(navigator,'connection');const add=typeof connection==='object'&&connection!==null?Reflect.get(connection,'addEventListener'):undefined;const remove=typeof connection==='object'&&connection!==null?Reflect.get(connection,'removeEventListener'):undefined;window.addEventListener('online',changed);window.addEventListener('offline',changed);if(typeof add==='function'&&typeof remove==='function')add.call(connection,'change',changed);return ()=>{window.removeEventListener('online',changed);window.removeEventListener('offline',changed);if(typeof add==='function'&&typeof remove==='function')remove.call(connection,'change',changed)};
 // #endif
 // #ifndef H5
 const handler=(result:{isConnected:boolean,networkType?:string})=>{knownQuality=selectVideoQuality(result.networkType||'unknown');listener(result.isConnected,knownQuality)};uni.onNetworkStatusChange(handler);return ()=>uni.offNetworkStatusChange(handler);
 // #endif
}

// Header validation precedes buffering; failed capability checks never fall back to full download.
export function preloadVideoHead(playback:import('./video-head').Playback):{done:Promise<import('./video-head').VideoHeadResult>,cancel:()=>void}{
 let cancel=()=>{};let requestedCancel=false;
 const done=(async():Promise<import('./video-head').VideoHeadResult>=>{const budget=videoHeadBudget(playback);if(requestedCancel)return {status:'cancelled',bytes:0};if(budget===null)return {status:'skipped',bytes:0};
 if(isBrowser()){const controller=new AbortController();cancel=()=>controller.abort();const timer=setTimeout(cancel,5000);try{return await fetchVideoHead(playback.url,budget,controller.signal)}finally{clearTimeout(timer)}}
 if(!playback.url.startsWith('https://'))return {status:'skipped',bytes:0};
 if(requestedCancel)return {status:'cancelled',bytes:0};return requestVideoHead(playback.url,budget,value=>{cancel=value});
 })().catch(():import('./video-head').VideoHeadResult=>({status:'rejected',bytes:0}));const wrappedCancel=()=>{requestedCancel=true;cancel()};return {done:done.then(result=>requestedCancel?{...result,status:'cancelled'}:result),cancel:wrappedCancel};
}
