declare module 'vod-js-sdk-v6' {
 export default class TcVod {
  constructor(options:{getSignature:()=>Promise<string>});
  upload(options:{mediaFile:File}):{
   on(event:'media_progress',callback:(info:unknown)=>void):void;
   done():Promise<unknown>;
   cancel():void;
  };
 }
}
