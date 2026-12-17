import type{Access,Bootstrap,Drama,Episode}from'@drama/contracts';
import{client,anonymousClient,sessionGeneration}from'./api';
import{entryQuery}from'./entry-query';
import{isSitePreview}from'./site-preview';
import{readPendingPayment}from'./payment-return';
import{appearanceNamespace}from'./appearance-cache';
import{preferredVideoCodec,preferredVideoQuality}from'./platform';
export type PublicPlayback={drama:Drama,episodes:Episode[],episodeId:string};
export type PlaybackPrefetch=PublicPlayback&{site:Bootstrap,access:Access};
type Pending={namespace:string,identity:number,dramaId:string,episodeId:string,createdAt:number,result:Promise<PlaybackPrefetch|null>};
let pending:Pending|null=null;
export function primePlaybackPrefetch(preview:Promise<PublicPlayback|null>,site:Bootstrap,dramaId:string,episodeId:string):void {
 const namespace=appearanceNamespace(),identity=sessionGeneration(),createdAt=Date.now();
 const result=(async()=>{const info=await preview;if(!info||info.drama.id!==dramaId)return null;const id=episodeId||info.episodeId;if(!info.episodes.some(item=>item.id===id))return null;const codec=await preferredVideoCodec();const access=await client.call('episodeAccess',{params:{id},query:{codec,quality:await preferredVideoQuality()}});if(sessionGeneration()!==identity||Date.now()-createdAt>=30000)return null;return {...info,episodeId:id,site,access};})().catch(()=>null);
 pending={namespace,identity,dramaId,episodeId,createdAt,result};
}
export async function consumePlaybackPrefetch(dramaId:string,episodeId:string):Promise<PlaybackPrefetch|null>{
 const entry=pending;pending=null;
 if(!entry||entry.namespace!==appearanceNamespace()||entry.identity!==sessionGeneration()||entry.dramaId!==dramaId||(entry.episodeId&&entry.episodeId!==episodeId)||Date.now()-entry.createdAt>=30000)return null;
 const value=await entry.result;if(!value||(episodeId&&value.episodeId!==episodeId)||entry.identity!==sessionGeneration()||Date.now()-entry.createdAt>=30000)return null;return value;
}

// Keep the anonymous landing request alive while the root loads its template.
let landingPreview:{key:string;createdAt:number;result:Promise<PublicPlayback|null>}|null=null;
function landingQuery(options:Record<string,unknown>){
 const query=entryQuery(options);
 return {promoLinkId:query.promoLinkId,dramaId:(query.from==='share'||import.meta.env.DEV&&query.devPreview==='1')?query.dramaId:undefined,episodeId:query.episodeId};
}
function publicPreview(query:ReturnType<typeof landingQuery>):Promise<PublicPlayback|null>{
 if(isSitePreview()||readPendingPayment()||!query.promoLinkId&&!query.dramaId)return Promise.resolve(null);
 return anonymousClient.call('entryPreview',{query}).catch(()=>null);
}
export function prepareLandingPreview(options:Record<string,unknown>):void{
 const query=landingQuery(options);landingPreview={key:JSON.stringify([appearanceNamespace(),query]),createdAt:Date.now(),result:publicPreview(query)};
}
export function consumeLandingPreview(options:Record<string,unknown>):Promise<PublicPlayback|null>{
 const query=landingQuery(options),cached=landingPreview;landingPreview=null;
 return cached&&cached.key===JSON.stringify([appearanceNamespace(),query])&&Date.now()-cached.createdAt<30000?cached.result:publicPreview(query);
}
