import assert from 'node:assert/strict';
import {readFile,mkdtemp} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import mysql from 'mysql2/promise';
import {createHash,randomBytes} from 'node:crypto';
const base='http://localhost:3300',admin=(await readFile('/tmp/drama-promotion-qa/admin-token','utf8')).trim();
const db=await mysql.createConnection({host:'127.0.0.1',port:23306,user:'root',password:'drama_local_root',database:'promotion_flow_qa'});
async function request(path,body,token=admin,method=body===undefined?'GET':'POST'){
 const response=await fetch(base+path,{method,headers:{'content-type':'application/json',...(token?{authorization:`Bearer ${token}`}:{})},body:body===undefined?undefined:JSON.stringify(body)});
 return{status:response.status,data:await response.json()};
}
try{
 const created=await request('/admin/v1/resources/promo-links',{site_id:'1',channel_id:'4101',name:'qa-generation-failure-'+Date.now(),type:'miniapp',drama_id:null,status:'active',expires_at:null});assert.equal(created.status,200,JSON.stringify(created));const id=created.data.id;
 const material=await request(`/admin/v1/promo-links/${id}/material`);assert.equal(material.status,200);assert.equal(material.data.materialStatus,'failed');assert.ok(material.data.error);assert.equal(material.data.ready,true,'Missing WeChat secret must not block AppID/path');
 const [[saved]]=await db.execute('SELECT status,drama_id FROM promo_link WHERE id=?',[id]);assert.equal(saved.status,'active');assert.equal(saved.drama_id,null);
 const login=await request('/api/v1/auth/login',{code:'dev:promotion-ops-'+Date.now()},'');assert.equal(login.status,200,JSON.stringify(login));
 const entry=await request('/api/v1/entry/resolve',{promoLinkId:id},login.data.token);assert.equal(entry.status,200,JSON.stringify(entry));assert.equal(entry.data.face,'B');assert.equal(entry.data.landing.dramaId,undefined);
 const ordinary=await request('/api/v1/entry/resolve',{},login.data.token);assert.equal(ordinary.data.face,'B');
 console.log('PASS active direct config survives official generation failure, default target and persistent qualification');
 const mutation=await request(`/admin/v1/resources/promo-links/${id}`,{type:'h5'},admin,'PATCH');assert.equal(mutation.status,400,'Existing link type immutable');
 const noAuth=await request('/admin/v1/promotion-media?siteId=1',undefined,'');assert.equal(noAuth.status,401);
 const financeToken=randomBytes(32).toString('hex');await db.execute('INSERT INTO admin_session(token_hash,admin_id,expires_at) VALUES(?,5004,DATE_ADD(NOW(),INTERVAL 1 HOUR))',[createHash('sha256').update(financeToken).digest('hex')]);
 assert.equal((await request('/admin/v1/promotion-media?siteId=1',undefined,financeToken)).status,403);
 assert.equal((await request('/admin/v1/promotion-media',{siteId:'1',contentType:'image/png',content:'AAAA'},financeToken)).status,403);
 assert.equal((await request('/admin/v1/promotion-media',{siteId:'1',contentType:'image/png',content:'AAAA'})).status,400);
 const dir=await mkdtemp(join(tmpdir(),'promotion-media-'));const file=join(dir,'test.png');execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c=blue:s=64x64','-frames:v','1',file]);
 const upload=await request('/admin/v1/promotion-media',{siteId:'1',contentType:'image/png',content:(await readFile(file)).toString('base64')});assert.equal(upload.status,200,JSON.stringify(upload));
 const library=await request('/admin/v1/promotion-media?siteId=1');assert.equal(library.status,200,JSON.stringify(library));assert.ok(library.data.items.some(item=>item.fileUrl===upload.data.fileUrl));
 const other=await request('/admin/v1/promotion-media?siteId=2');assert.ok(!other.data.items.some(item=>item.fileUrl===upload.data.fileUrl));
 const range=await fetch(upload.data.fileUrl,{headers:{Range:'bytes=0-7'}});assert.equal(range.status,206);assert.equal((await range.arrayBuffer()).byteLength,8);
 console.log('PASS immutable type, real media upload/library/site isolation, forbidden roles, corrupted data and HTTP Range');
 const stats=await request(`/admin/v1/promo-links/${id}/stats`);assert.equal(stats.status,200);assert.ok(stats.data.items.some(item=>item.arrivals===1));
 console.log('PASS direct arrival counts deduplicated users');
}finally{await db.end();}
