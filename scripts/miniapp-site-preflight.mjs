import{request}from'node:https';
import{BootstrapSchema}from'../packages/contracts/dist/index.js';
export async function verifyReleaseSite({apiBase,appId},{lookup}={}){
 const url=new URL(`${apiBase}/api/v1/site/bootstrap`);if(url.protocol!=='https:'||url.username||url.password||url.hash||url.search||!/^wx[0-9a-f]{16}$/.test(appId))throw Error('Valid HTTPS release site and AppID required');
 const body=await new Promise((ok,no)=>{const req=request(url,{method:'GET',lookup,headers:{Referer:`https://servicewechat.com/${appId}/dev/page-frame.html`,Accept:'application/json'}},res=>{if(res.statusCode!==200){res.resume();no(Error(`Release site/AppID preflight failed (${res.statusCode}); preview/upload cancelled`));return;}res.once('error',no);res.once('aborted',()=>no(Error('Release bootstrap response aborted')));let raw='';res.on('data',chunk=>{raw+=chunk;if(Buffer.byteLength(raw)>1048576)req.destroy(Error('Release site bootstrap too large'))});res.on('end',()=>{try{ok(JSON.parse(raw))}catch{no(Error('Release bootstrap is not JSON'))}});});const timer=setTimeout(()=>req.destroy(Error('Release site preflight timed out')),10000);req.once('close',()=>clearTimeout(timer));req.on('error',no);req.end();});
 BootstrapSchema.parse(body);return {status:'site_appid_contract_validated',checkedAt:new Date().toISOString(),apiOrigin:url.origin,wechatUploadPermission:'not_verified'};
}
