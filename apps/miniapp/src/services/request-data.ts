import type {TransportRequest} from '@drama/contracts';

export function serializeRequestData({method,body}:Pick<TransportRequest,'method'|'body'>):string|undefined {
  if(method==='GET')return undefined;
  return JSON.stringify(body===undefined?{}:body);
}
