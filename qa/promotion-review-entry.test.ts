import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import vm from 'node:vm';import ts from 'typescript';import {createRequire} from 'node:module';
const requireActual=createRequire(import.meta.url);
const {canRecoverPayment}=requireActual('../apps/miniapp/src/services/payment-return.ts');
test('trusted payment return with original promotion query resumes; new ad does not',()=>{const context={source:'player',dramaId:'1001',episodeId:'1101',episodeNo:1};const pending={orderNo:'o',requestId:'r',source:'player',context,expiresAt:Date.now()+10000,payMethod:'thirdparty_embed',expectedAppId:'wx-pay'};assert.equal(canRecoverPayment(pending,context,{scene:1038,query:{promoLinkId:'old'},referrerInfo:{appId:'wx-pay',extraData:{requestId:'r',source:'player',orderNo:'o'}}}),true);assert.equal(canRecoverPayment(pending,context,{query:{promoLinkId:'new'}}),false);});
test('new launch invalidates old page waiting for entry; only new source remains',async()=>{
 const pending:any[]=[];const exports:any={};class ApiError extends Error{status:number;constructor(public code:string,message:string,status:number){super(message);this.status=status;}}
 const contracts={EntrySchema:{parse:(x:any)=>x},ApiErrorBodySchema:{safeParse:()=>({success:false})},ApiError,createMiniappClient:(transport:any)=>({call:(_operation:string,input:any)=>transport({method:'POST',path:'/api/v1/entry/resolve',body:input?.body})})};
 const sandbox={exports,require:(name:string)=>name==='@drama/contracts'?contracts:name.includes('site-preview')?{isSitePreview:()=>false}:name.includes('development-site')?{developmentStorageKey:(x:string)=>x,developmentSiteHeaders:()=>({})}:name.includes('installation')?{installationId:()=> 'device'}:name.includes('entry-query')?{entryQuery:(x:any)=>x}:{loginCode:()=> 'code'},uni:{getStorageSync:()=> 'existing-token',setStorageSync:()=>{},request:(options:any)=>pending.push(options)},console,Promise};
 const source=readFileSync('apps/miniapp/src/services/api.ts','utf8').replaceAll('import.meta.env','({})');vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,sandbox);
 const tick=()=>new Promise(r=>setImmediate(r));
 const oldPreparation=exports.prepareVisitOnShow({query:{promoLinkId:'old'}}).catch((e:any)=>e);await tick();assert.equal(pending.length,1);
 const oldPage=exports.resolvePageEntry({promoLinkId:'old'}).catch((e:any)=>e);
 const freshPreparation=exports.prepareVisitOnShow({query:{promoLinkId:'new'}});await tick();assert.equal(pending.length,2);
 pending[0].success({statusCode:200,data:{face:'B',reason:'VALID_PROMOTION',landing:{dramaId:'old'}}});await tick();
 pending[1].success({statusCode:200,data:{face:'B',reason:'VALID_PROMOTION',landing:{dramaId:'new'},visitToken:'new-token'}});
 await freshPreparation;await oldPreparation;assert.equal((await oldPage).code,'ENTRY_SUPERSEDED');assert.equal(pending.length,2,'stale page must not issue another resolver request');
 const active=await exports.resolvePageEntry({query:{}});assert.equal(active.landing.dramaId,'new');
});
