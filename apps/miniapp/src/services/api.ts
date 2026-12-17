import {serializeRequestData} from './request-data';
import {entryQuery} from './entry-query';
import {isSitePreview,previewTransport} from './site-preview';
import {developmentStorageKey,developmentSiteHeaders} from './development-site';
import {EntrySchema,createMiniappClient,ApiErrorBodySchema,ApiError,type Transport,type TransportRequest,type Entry,type OperationRequest} from '@drama/contracts';
import {installationId} from './installation';
import {loginCode} from './platform';
let token=isSitePreview()?'':String(uni.getStorageSync(developmentStorageKey('session-token')) || '');
let loginPromise:Promise<void>|null=null;
let sessionRevision=0;
let visitToken='',entryRevision=0,entryIntentRevision=0,currentEntry:Entry|null=null;
export function entryIntentGeneration(){return entryIntentRevision;}
let entryFlight:Promise<unknown>|null=null,visitPreparation:Promise<void>|null=null;
let entryFailure:unknown=null;
let visitRequest:TransportRequest|null=null;
async function waitForVisit(){while(visitPreparation||entryFlight){const preparing=visitPreparation,resolving=entryFlight;await preparing;await resolving;}if(entryFailure)throw entryFailure;}
const base=import.meta.env.VITE_API_BASE_URL || '';
function send({method,path,body,headers}:TransportRequest,authenticated=true):Promise<unknown>{if(isSitePreview())return previewTransport({method,path,body,headers});return new Promise((resolve,reject)=> {
  uni.request({url:`${base}${path}`,method:method==='PATCH'?'POST':method,data:serializeRequestData({method,body}),header:{...headers,...developmentSiteHeaders(),...(method==='PATCH'?{'X-HTTP-Method-Override':'PATCH'}:{}),'Content-Type':'application/json','X-Device-Id':installationId(),...(authenticated&&token?{Authorization:`Bearer ${token}`} : {}),...(authenticated&&visitToken?{'X-Visit-Token':visitToken}:{})},success:r=>{
    if(r.statusCode>=200 && r.statusCode<300) resolve(r.data);
    else {const parsed=ApiErrorBodySchema.safeParse(r.data);reject(new ApiError(parsed.success?parsed.data.code:'HTTP_ERROR',parsed.success?parsed.data.message:`请求失败 (${r.statusCode})`,r.statusCode,parsed.success?parsed.data.requestId:undefined));}
  },fail:()=>reject(new Error('网络连接失败，请检查网络后重试'))});
});}
export async function ensureSession(force=false):Promise<void>{
 if(isSitePreview())return;
 if(loginPromise)return loginPromise;
 if(token&&!force)return;
 if(!force&&!token&&entryFailure)throw entryFailure;
 loginPromise=(async()=>{let last:unknown;for(let attempt=0;attempt<3;attempt++){try{const result=await createMiniappClient(request=>send(request,false)).call('login',{body:{code:await loginCode()}});replaceSession(result.token);return;}catch(error){last=error;}}throw last instanceof Error?last:new Error('微信登录失败，请点击重试');})();
 try{await loginPromise}finally{loginPromise=null}
}
const transport:Transport=async request=>{
 const entry=request.path==='/api/v1/entry/resolve';
 const offers=request.path==='/api/v1/products'||request.path==='/api/v1/orders';if(offers)await waitForVisit();
 const previousEntry=visitRequest;
 const revision=entry?++entryRevision:entryRevision;if(entry){visitToken='';currentEntry=null;visitRequest=null;entryFailure=null;}
 const originalToken=token;
 const run=async()=>{const sentToken=token;const response=await send(request);if(entry){if(revision!==entryRevision||sentToken!==token)throw new ApiError('ENTRY_SUPERSEDED','访问入口已更新，请重试',409);const parsed=EntrySchema.parse(response);if(parsed.token)replaceSession(parsed.token);visitToken=parsed.visitToken??'';currentEntry=parsed;visitRequest=request;entryFailure=null;}return response;};
 const flight=(async()=>{try{return await run()}catch(e){if(e instanceof ApiError&&e.status===401&&request.path!=='/api/v1/auth/login'&&(originalToken||request.path!=='/api/v1/ingest/events')){if(token===originalToken)await ensureSession(Boolean(originalToken));if(offers){await waitForVisit();if(!visitToken&&previousEntry){if(entryFlight||visitPreparation)await waitForVisit();else await transport(previousEntry);}}return run()}throw e}})();
 if(entry)entryFlight=flight;
 try{return await flight}catch(error){if(entry&&revision===entryRevision)entryFailure=error;throw error;}finally{if(entry&&entryFlight===flight)entryFlight=null;}
};
export const client=createMiniappClient(transport);
export const anonymousClient=createMiniappClient(request=>send(request,false));
export function sessionGeneration(){return sessionRevision;}
export function replaceSession(value:string){if(isSitePreview())return;if(token!==value){sessionRevision++;visitToken='';currentEntry=null;visitRequest=null;entryFailure=null;}token=value;uni.setStorageSync(developmentStorageKey('session-token'),value)}

export async function resolvePageEntry(body:OperationRequest<'resolveEntry'>['body']):Promise<Entry>{
 const intent=entryIntentRevision;
 try{await waitForVisit();}catch{/* A user retry must be able to resolve a failed entry again. */}
 if(intent!==entryIntentRevision)throw new ApiError('ENTRY_SUPERSEDED','访问入口已更新',409);
 if(currentEntry&&!body?.query?.cq&&!body?.query?.promotionContext&&!body?.promoLinkId&&!body?.jumpToken&&!body?.query?.pl&&!body?.query?.jt&&body?.query?.from!=='share'&&body?.query?.devPreview!=='1'){const {token:session,associationStatus,...entry}=currentEntry;return entry;}
 return client.call('resolveEntry',{body});
}
export function prepareVisitOnShow(options:unknown){
 ++entryIntentRevision;
 const value=options&&typeof options==='object'?options:{};
 const query='query' in value&&value.query&&typeof value.query==='object'?entryQuery(value.query):{};
 const scene='scene' in value&&typeof value.scene==='number'?value.scene:undefined;
 const revision=++entryRevision;visitToken='';currentEntry=null;visitRequest=null;entryFailure=null;
 const flight=(async()=>{await ensureSession();if(revision!==entryRevision)return;await client.call('resolveEntry',{body:{query,...(scene===undefined?{}:{scene}),...(query.promoLinkId?{promoLinkId:query.promoLinkId}:{}),...(query.jumpToken?{jumpToken:query.jumpToken}:{})}});})();
 visitPreparation=flight;
 void flight.catch(error=>{if(revision===entryRevision)entryFailure=error;});
 // The caller reports errors; clear only this preparation, never a newer visit.
 void flight.finally(()=>{if(visitPreparation===flight)visitPreparation=null;}).catch(()=>undefined);
 return flight;
}
