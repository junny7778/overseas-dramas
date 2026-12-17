import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {execFileSync} from 'node:child_process';import {randomUUID} from 'node:crypto';
const token=(await readFile('/tmp/drama-promotion-qa/admin-token','utf8')).trim(),base='http://localhost:3300';
async function call(path,body,method=body?'POST':'GET',auth=token){const r=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(auth?{authorization:'Bearer '+auth}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json()};}
execFileSync('ffmpeg',['-y','-v','error','-f','lavfi','-i','color=c=blue:s=64x64','-frames:v','1','/tmp/promotion-audit.png']);
const upload=await call('/admin/v1/promotion-media',{siteId:'1',contentType:'image/png',content:(await readFile('/tmp/promotion-audit.png')).toString('base64')});assert.equal(upload.status,200,JSON.stringify(upload));
assert.equal((await call('/admin/v1/promotion-media',{siteId:'1',contentType:'image/png',content:'AAAA'})).status,400);assert.equal((await call('/admin/v1/promotion-media?siteId=1',null,'GET','')).status,401);
const face={title:'Audit A',backgroundType:'image',backgroundUrl:upload.data.fileUrl,posterUrl:'',buttonText:'继续',targetType:'url',targetUrl:'https://example.com/a',dramaId:null};
const payload={site_id:'1',channel_id:'4101',name:'audit-'+Date.now(),type:'h5',status:'active',expires_at:null,current_face:'A',h5_config:{A:face,B:{...face,title:'Audit B',targetUrl:'https://example.com/b'}},idempotencyKey:randomUUID()};
const created=await call('/admin/v1/resources/promo-links',payload);assert.equal(created.status,200,JSON.stringify(created));const id=created.data.id;
assert.equal((await call('/admin/v1/resources/promo-links',payload)).data.id,id);
const material=await call('/admin/v1/promo-links/'+id+'/material');assert.equal(material.status,200);assert.equal(material.data.opensMiniapp,false);assert.ok(material.data.landingUrl);console.log('PASS real image upload, invalid media, unauthenticated access, H5 URL create, idempotency and landing URL');
const path=new URL(material.data.landingUrl).pathname;
async function open(expected){const r=await fetch(base+path);assert.equal(r.status,200);const html=await r.text();const state=JSON.parse(html.match(/const state=(.*);/)[1]);const click=await call(path+'/open',{revision:state.revision,face:state.face,visitId:state.visitId});assert.equal(click.status,200,JSON.stringify(click));assert.equal(click.data.url,expected);return state;}
const stale=await open('https://example.com/a');let row=created.data;
const changed=await call('/admin/v1/resources/promo-links/'+id,{current_face:'B',version:row.version},'PATCH');assert.equal(changed.status,200,JSON.stringify(changed));row=(await call('/admin/v1/resources/promo-links?q='+payload.name)).data.items.find(item=>item.id===id);
await open('https://example.com/b');assert.notEqual((await call(path+'/open',{revision:stale.revision,face:stale.face,visitId:stale.visitId})).status,200);
const immutable=await call('/admin/v1/resources/promo-links/'+id,{type:'miniapp',version:row.version},'PATCH');assert.ok([400,409].includes(immutable.status),JSON.stringify(immutable));console.log('IMMUTABLE:',JSON.stringify(immutable));
const expired=await call('/admin/v1/resources/promo-links/'+id,{expires_at:'2020-01-01T00:00:00.000Z',version:row.version},'PATCH');assert.equal(expired.status,200,JSON.stringify(expired));assert.notEqual((await fetch(base+path)).status,200);
console.log('PASS live A/B page and button URLs, stale visitor rejection, immutable type, expired link blocked');
const direct=await call('/admin/v1/resources/promo-links',{site_id:'1',channel_id:'4101',name:'audit-direct',type:'miniapp',status:'active',expires_at:null,idempotencyKey:randomUUID()});console.log('REAL WECHAT CONFIG CHECK:',direct.status,JSON.stringify(direct.data));assert.equal(direct.status,503);
