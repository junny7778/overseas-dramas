// Generated from openapi/core.json. Run pnpm contracts:generate.
import type {operations} from './openapi.js';
import type {Transport,TransportRequest} from '../model.js';
import {miniappOperations} from '../operations.js';
export const operationMetadata = {
  "login": {
    "method": "POST",
    "path": "/api/v1/auth/login"
  },
  "bootstrap": {
    "method": "GET",
    "path": "/api/v1/site/bootstrap"
  },
  "entryPreview": {
    "method": "GET",
    "path": "/api/v1/entry/preview"
  },
  "resolveEntry": {
    "method": "POST",
    "path": "/api/v1/entry/resolve"
  },
  "createJumpToken": {
    "method": "POST",
    "path": "/api/v1/identity/jump-tokens"
  },
  "bindPhone": {
    "method": "POST",
    "path": "/api/v1/phone/bind"
  },
  "reauthenticate": {
    "method": "POST",
    "path": "/api/v1/identity/reauth"
  },
  "requestDeletion": {
    "method": "POST",
    "path": "/api/v1/me/deletion-request"
  },
  "agreementStatus": {
    "method": "GET",
    "path": "/api/v1/agreements/status"
  },
  "acceptAgreements": {
    "method": "POST",
    "path": "/api/v1/agreements/accept"
  },
  "confirmPayment": {
    "method": "POST",
    "path": "/api/v1/payment/confirm"
  },
  "home": {
    "method": "GET",
    "path": "/api/v1/home"
  },
  "dramas": {
    "method": "GET",
    "path": "/api/v1/dramas"
  },
  "drama": {
    "method": "GET",
    "path": "/api/v1/dramas/{id}"
  },
  "episodes": {
    "method": "GET",
    "path": "/api/v1/dramas/{id}/episodes"
  },
  "rank": {
    "method": "GET",
    "path": "/api/v1/ranks/{kind}"
  },
  "feed": {
    "method": "GET",
    "path": "/api/v1/feed"
  },
  "episodeAccess": {
    "method": "GET",
    "path": "/api/v1/episodes/{id}/access"
  },
  "unlockEpisode": {
    "method": "POST",
    "path": "/api/v1/episodes/{id}/unlock"
  },
  "compensationHistory": {
    "method": "GET",
    "path": "/api/v1/compensations"
  },
  "me": {
    "method": "GET",
    "path": "/api/v1/me"
  },
  "updateMe": {
    "method": "PATCH",
    "path": "/api/v1/me"
  },
  "updateMeNative": {
    "method": "POST",
    "path": "/api/v1/me",
    "headers": {
      "X-HTTP-Method-Override": "PATCH"
    }
  },
  "products": {
    "method": "GET",
    "path": "/api/v1/products"
  },
  "createOrder": {
    "method": "POST",
    "path": "/api/v1/orders"
  },
  "orders": {
    "method": "GET",
    "path": "/api/v1/orders"
  },
  "order": {
    "method": "GET",
    "path": "/api/v1/orders/{orderNo}"
  },
  "checkOrder": {
    "method": "POST",
    "path": "/api/v1/orders/{orderNo}/check"
  },
  "ledger": {
    "method": "GET",
    "path": "/api/v1/wallet/ledger"
  },
  "interactions": {
    "method": "GET",
    "path": "/api/v1/interactions/{dramaId}"
  },
  "history": {
    "method": "GET",
    "path": "/api/v1/history"
  },
  "removeHistory": {
    "method": "DELETE",
    "path": "/api/v1/history/{dramaId}"
  },
  "follows": {
    "method": "GET",
    "path": "/api/v1/follows"
  },
  "follow": {
    "method": "PUT",
    "path": "/api/v1/follows/{dramaId}"
  },
  "like": {
    "method": "PUT",
    "path": "/api/v1/likes/{dramaId}"
  },
  "homeMe": {
    "method": "GET",
    "path": "/api/v1/home/me"
  },
  "welfare": {
    "method": "GET",
    "path": "/api/v1/welfare"
  },
  "checkin": {
    "method": "POST",
    "path": "/api/v1/welfare/checkin"
  },
  "toolFavorites": {
    "method": "GET",
    "path": "/api/v1/tools/favorites"
  },
  "saveToolFavorites": {
    "method": "PUT",
    "path": "/api/v1/tools/favorites"
  },
  "faqs": {
    "method": "GET",
    "path": "/api/v1/support/faqs"
  },
  "agreements": {
    "method": "GET",
    "path": "/api/v1/agreements"
  },
  "agreement": {
    "method": "GET",
    "path": "/api/v1/agreements/{id}"
  },
  "listTickets": {
    "method": "GET",
    "path": "/api/v1/tickets"
  },
  "createTicket": {
    "method": "POST",
    "path": "/api/v1/tickets"
  },
  "getTicket": {
    "method": "GET",
    "path": "/api/v1/tickets/{id}"
  },
  "supplementTicket": {
    "method": "POST",
    "path": "/api/v1/tickets/{id}/messages"
  },
  "markTicketRead": {
    "method": "POST",
    "path": "/api/v1/tickets/{id}/read"
  },
  "prepareUpload": {
    "method": "POST",
    "path": "/api/v1/uploads/prepare"
  },
  "progress": {
    "method": "POST",
    "path": "/api/v1/ingest/progress"
  },
  "events": {
    "method": "POST",
    "path": "/api/v1/ingest/events"
  },
  "clientErrors": {
    "method": "POST",
    "path": "/api/v1/client/errors"
  }
} as const;
export type OperationName=keyof operations;
type Body<K extends OperationName>=operations[K] extends {requestBody:{content:{'application/json':infer B}}}?{body:B}:{body?:never};
type Path<K extends OperationName>=operations[K]['parameters'] extends {path:infer P}?{params:P}:{params?:never};
type Query<K extends OperationName>=NonNullable<operations[K]['parameters']['query']>;
export type OperationRequest<K extends OperationName>=Body<K>&Path<K>&([Query<K>] extends [never]?{query?:never}:{query?:Query<K>});
export type OperationResponse<K extends OperationName>=operations[K]['responses'][200]['content']['application/json'];
type RuntimeInput={body?:unknown;params?:Record<string,string>;query?:Record<string,unknown>};
export function createMiniappClient(transport:Transport){
 return{async call<K extends OperationName>(name:K,...args:{} extends OperationRequest<K>?[input?:OperationRequest<K>]:[input:OperationRequest<K>]):Promise<OperationResponse<K>>{
  const input=(args[0]??{}) as RuntimeInput,descriptor=miniappOperations[name],metadata=operationMetadata[name];
  const params=descriptor.params?.parse(input.params??{}) as Record<string,string>|undefined;
  let path:string=metadata.path.replace(/\{(\w+)\}/g,(_match,key:string)=>{const value=params?.[key];if(value===undefined)throw new Error(`Missing path parameter ${key}`);return encodeURIComponent(value)});
  const query=descriptor.query?.parse(input.query??{}) as Record<string,unknown>|undefined;
  const pairs=Object.entries(query??{}).filter(([,value])=>value!==undefined).map(([key,value])=>`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);if(pairs.length)path+=`?${pairs.join('&')}`;
  const body=descriptor.body.parse(input.body);
  const headers='headers'in metadata?metadata.headers:undefined;
  const request:TransportRequest={method:metadata.method,path,...(body===undefined?{}:{body}),...(headers?{headers}:{})};
  const raw=await transport(request);
  return descriptor.response.parse(raw) as OperationResponse<K>;
 }};
}
