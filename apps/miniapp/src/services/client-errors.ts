export type ClientFailure={type:string;message:string;page:string;dramaId?:string;episodeId?:string;orderNo?:string};
export function createClientErrorReporter(track:(name:string,properties:Record<string,string>)=>void,flush:()=>Promise<void>,clock=Date.now){
 const lastErrors=new Map<string,number>();
 return async(error:ClientFailure)=>{
  const key=`${error.type}:${error.message}:${error.page}`,now=clock(),previous=lastErrors.get(key);
  if(previous!==undefined&&now-previous<60000)return;
  lastErrors.set(key,now);for(const [key,time]of lastErrors)if(now-time>=60000)lastErrors.delete(key);
  const properties:Record<string,string>={type:error.type,message:error.message.slice(0,2000),page:error.page.slice(0,200)};
  for(const key of ['dramaId','episodeId','orderNo'] as const)if(error[key]!==undefined)properties[key]=error[key];
  track('client_error',properties);
  await flush();
 };
}
