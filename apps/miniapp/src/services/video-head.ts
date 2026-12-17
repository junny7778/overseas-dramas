import type{Access}from'@drama/contracts';
export type VideoHeadResult={status:'prefetched'|'skipped'|'rejected'|'cancelled',bytes:number};
export type Playback=NonNullable<Access['playback']>;
export function videoHeadBudget(playback:Playback):number|null{
 if(!['720p','540p'].includes(playback.quality||''))return null;
 return (playback.codec==='h265'?300000:450000)+36000+65536;
}
export function videoHeadLength(status:number,header:(key:string)=>string|null,budget:number):number|null{
 if(status!==206)return null;
 const range=/^bytes 0-(\d+)\/(\d+)$/.exec(header('content-range')||'');const length=header('content-length');
 if(!range||!length||!/^\d+$/.test(length))return null;const end=Number(range[1]),total=Number(range[2]),count=Number(length);
 return Number.isSafeInteger(end)&&Number.isSafeInteger(total)&&Number.isSafeInteger(count)&&end>=0&&end+1===count&&count<=budget&&total>count?count:null;
}
export async function fetchVideoHead(url:string,budget:number,signal:AbortSignal):Promise<VideoHeadResult>{
 let bytes=0;if(!Number.isSafeInteger(budget)||budget<1||budget>551536)return {status:'skipped',bytes:0};try{const response=await fetch(url,{method:'GET',headers:{Range:`bytes=0-${budget-1}`},credentials:'omit',redirect:'error',signal});const length=videoHeadLength(response.status,key=>response.headers.get(key),budget);
 if(length===null){await response.body?.cancel();return {status:'rejected',bytes:0};}const reader=response.body?.getReader();if(!reader)return {status:'skipped',bytes:0};
 try{while(true){const next=await reader.read();if(next.done)break;bytes+=next.value.byteLength;if(bytes>length||bytes>budget){await reader.cancel();return {status:'rejected',bytes};}}}finally{reader.releaseLock();}
 return {status:bytes===length?'prefetched':'rejected',bytes};
 }catch{return {status:signal.aborted?'cancelled':'rejected',bytes};}
}
