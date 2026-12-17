// The H5 video context discards play()'s promise; keep cancellation local to this media element.
const attempts=new WeakMap<HTMLVideoElement,number>();
export function playVideo(elementId:string,context:()=>UniApp.VideoContext,canContinue:()=>boolean,onFailure:()=>void):void{
 // #ifdef H5
 const container=document.getElementById(elementId);
 const media=container instanceof HTMLVideoElement?container:container?.querySelector('video');
 if(!media||!canContinue())return;
 const revision=(attempts.get(media)||0)+1;attempts.set(media,revision);
 const current=()=>attempts.get(media)===revision&&media.isConnected&&canContinue();
 const start=(retry:boolean)=>{
  if(!current())return;
  void media.play().catch((error:unknown)=>{
   if(!current())return;
   const name=error instanceof Error?error.name:'';
   if(name==='NotAllowedError')return;
   if(name==='AbortError'){
    if(retry){if(media.readyState>=2)queueMicrotask(()=>start(false));else media.addEventListener('loadeddata',()=>start(false),{once:true});}
    return;
   }
   onFailure();
  });
 };
 start(true);return;
 // #endif
 // #ifndef H5
 if(canContinue())context().play();
 // #endif
}
