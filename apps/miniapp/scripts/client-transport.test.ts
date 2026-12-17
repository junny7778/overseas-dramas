import assert from 'node:assert/strict';
import {after,before,test} from 'node:test';
import {request} from 'node:http';
import Fastify from '../../server/node_modules/fastify/fastify.js';
import {createMiniappClient,type TransportRequest} from '@drama/contracts';
import {Fault} from '../../server/src/core';
import {parseOperationRequest} from '../../server/src/platform/operation-contracts';
import {serializeRequestData} from '../src/services/request-data';

// Exercise the production serializer over an actual socket and Fastify's JSON
// parser. Business handlers are fixtures; request contract validation is real.
const app=Fastify({logger:false});
let base='';
app.setErrorHandler((error,_req,reply)=>{
 if(error instanceof Fault)return reply.code(error.status).send({code:error.code});
 return reply.send(error);
});
const order={orderNo:'transport-order',status:'CREDITED',product:{id:'coin',title:'coin',kind:'coin',priceFen:100,coinBase:10,coinBonus:0,memberDays:0,firstCharge:false,tag:null},amountFen:100,createdAt:'2026-10-28',expiresAt:'2026-10-29',creditedAt:'2026-10-28',context:{source:'wallet'},payment:null};
app.post('/api/v1/orders/:orderNo/check',async req=>{parseOperationRequest('checkOrder',req);return order;});
app.post('/api/v1/welfare/checkin',async req=>{parseOperationRequest('checkin',req);return {reward:10,balance:20,streak:1};});
app.delete('/api/v1/history/:dramaId',async req=>{parseOperationRequest('removeHistory',req);return {ok:true};});
app.route({method:['GET','POST','PUT','PATCH','DELETE'],url:'/echo',handler:async req=>({method:req.method,body:req.body??null,query:req.query})});
before(async()=>{base=await app.listen({port:0,host:'127.0.0.1'});});
after(async()=>{await app.close();});

function wire(method:TransportRequest['method'],path:string,data:string|undefined):Promise<{status:number;body:unknown}>{
 return new Promise((resolve,reject)=>{
  const req=request(`${base}${path}`,{method,headers:{'Content-Type':'application/json',...(data===undefined?{}:{'Content-Length':Buffer.byteLength(data)})}},res=>{
   let text='';res.setEncoding('utf8');res.on('data',chunk=>{text+=chunk;});res.on('end',()=>{try{resolve({status:res.statusCode??0,body:JSON.parse(text)});}catch(error){reject(error);}});
  });req.on('error',reject);req.end(data);
 });
}
async function transport(input:TransportRequest){
 const result=await wire(input.method,input.path,serializeRequestData(input));
 assert.equal(result.status,200,JSON.stringify(result.body));
 return result.body;
}
const client=createMiniappClient(transport);

test('order confirmation without a body survives HTTP JSON parsing and contract validation',async()=>{
 const result=await client.call('checkOrder',{params:{orderNo:order.orderNo}});assert.equal(result.status,'CREDITED');
});
test('checkin without a body returns the reward through the generated client',async()=>{
 assert.deepEqual(await client.call('checkin'),{reward:10,balance:20,streak:1});
});
test('DELETE history without a body survives HTTP JSON parsing and contract validation',async()=>{
 assert.deepEqual(await client.call('removeHistory',{params:{dramaId:'drama-1'}}),{ok:true});
});
test('write methods retain explicit JSON values and supply an empty object for absent bodies',async()=>{
 for(const method of ['POST','PUT','PATCH','DELETE'] as const){
  for(const body of [undefined,{title:'中文',enabled:false,count:0},null,[],false,0,'']){
   assert.deepEqual(await transport({method,path:'/echo',body}),{method,body:body===undefined?{}:body,query:{}});
  }
 }
});
test('GET stays bodyless, preserves query, and ignores accidental transport body',async()=>{
 for(const body of [undefined,{accidental:true}]){
  assert.equal(serializeRequestData({method:'GET',body}),undefined);
  assert.deepEqual(await transport({method:'GET',path:'/echo?page=2',body}),{method:'GET',body:null,query:{page:'2'}});
 }
});
test('malformed JSON remains rejected by the HTTP parser',async()=>{
 assert.equal((await wire('POST','/api/v1/welfare/checkin','{broken')).status,400);
});
test('nonempty unexpected input remains rejected by the production noBody contract',async()=>{
 const result=await wire('POST','/api/v1/welfare/checkin','{"unexpected":true}');
 assert.equal(result.status,400);
 assert.deepEqual(result.body,{code:'VALIDATION_ERROR'});
});
