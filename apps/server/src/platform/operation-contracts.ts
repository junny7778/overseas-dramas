import type {FastifyInstance,FastifyRequest,preValidationAsyncHookHandler,preSerializationAsyncHookHandler} from 'fastify';
import {miniappOperations,type MiniappOperationName,type OperationRequest,type OperationResponse} from '@drama/contracts';
import {Fault} from '../core.js';
export function parseOperationRequest<K extends MiniappOperationName>(name:K,request:Pick<FastifyRequest,'body'|'params'|'query'|'headers'>):OperationRequest<K>{
 const operation=miniappOperations[name];
 try{
  const noBody=operation.body.safeParse(undefined).success;
  const body=noBody&&request.body!==undefined&&typeof request.body==='object'&&request.body!==null&&Object.keys(request.body).length===0?undefined:operation.body.parse(request.body);
  const params=operation.params?.parse(request.params??{}),query=operation.query?.parse(request.query??{});
  if('headers'in operation){const headers=Object.fromEntries(Object.keys(operation.headers.shape).map(key=>[key,request.headers[key.toLowerCase()]]));if(!operation.headers.safeParse(headers).success){if('X-HTTP-Method-Override' in operation.headers.shape)throw new Fault(405,'METHOD_OVERRIDE_REQUIRED','此请求需要指定PATCH方法');throw new Fault(400,'VALIDATION_ERROR','访问上下文格式无效');}}
  return{...(body===undefined?{}:{body}),...(params?{params}:{}),...(query?{query}:{})} as OperationRequest<K>;
 }catch(error){if(error instanceof Fault)throw error;throw new Fault(400,'VALIDATION_ERROR','请求参数不符合接口约定');}
}
export function parseOperationResponse<K extends MiniappOperationName>(name:K,payload:unknown):OperationResponse<K>{
 const result=miniappOperations[name].response.safeParse(payload);if(!result.success)throw new Fault(500,'CONTRACT_RESPONSE_INVALID',`服务响应不符合接口约定：${name}`);return result.data as OperationResponse<K>;
}
export function registerMiniappContractValidation(app:FastifyInstance){
 const expected=new Map(Object.entries(miniappOperations).map(([name,operation])=>[`${operation.method} ${operation.path.replace(/\{(\w+)\}/g,':$1')}`,name as MiniappOperationName]));
 const registered=new Set<MiniappOperationName>();
 app.addHook('onRoute',route=>{
  const methods=Array.isArray(route.method)?route.method:[route.method];const name=methods.map(method=>expected.get(`${method} ${route.url}`)).find(value=>value!==undefined);if(!name)return;registered.add(name);
  const validate:preValidationAsyncHookHandler=async request=>{parseOperationRequest(name,request);};
  const serialize:preSerializationAsyncHookHandler=async(_request,reply,payload)=>{if(reply.statusCode>=200&&reply.statusCode<300)parseOperationResponse(name,payload);return payload;};
  route.preValidation=[validate,...(Array.isArray(route.preValidation)?route.preValidation:route.preValidation?[route.preValidation]:[])];
  route.preSerialization=[...(Array.isArray(route.preSerialization)?route.preSerialization:route.preSerialization?[route.preSerialization]:[]),serialize];
 });
 return{registered,expected:new Set(Object.keys(miniappOperations) as MiniappOperationName[])};
}
