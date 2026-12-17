import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import mysql from 'mysql2/promise';
import {createHash} from 'node:crypto';
const base='http://localhost:3300',admin=(await readFile('/tmp/drama-promotion-qa/admin-token','utf8')).trim();
const db=await mysql.createConnection({host:'127.0.0.1',port:23306,user:'root',password:'drama_local_root',database:'promotion_flow_qa'});
async function call(path,body,auth=admin){const r=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{Host:'localhost','X-Development-Site':'localhost','X-Development-AppId':'wx-development-site-a','content-type':'application/json',...(auth?{authorization:'Bearer '+auth}:{})},body:body===undefined?undefined:JSON.stringify(body)});const data=await r.json();assert.ok(r.ok,`${r.status} ${JSON.stringify(data)}`);return data;}
const page={title:'Review page',backgroundType:'image',backgroundUrl:'https://example.com/bg.jpg',posterUrl:'',buttonText:'Open',targetType:'miniapp',targetUrl:null,dramaId:null};
try{
 const record=await call('/admin/v1/resources/promo-links',{site_id:'1',channel_id:'4101',name:'independent-review',type:'h5',drama_id:null,episode_id:null,current_face:'A',h5_config:{A:page,B:{...page,dramaId:'1001'}},status:'active',expires_at:null});
 const id=record.id;assert.ok(id,JSON.stringify(record));
 const [[link]]=await db.query('SELECT * FROM promo_link WHERE id=?',[id]);
 const signature=createHash('sha256').update(JSON.stringify(['wx-development-site-a',id,'h5'])).digest('hex');
 await db.execute('INSERT INTO promotion_material(promo_link_id,parameters_hash,url_link,expires_at) VALUES(?,?,?,DATE_ADD(NOW(),INTERVAL 1 DAY))',[id,signature,'https://wxaurl.cn/review-mock']);
 async function open(){const r=await fetch(base+'/p/'+link.public_code,{headers:{Host:'localhost','X-Development-Site':'localhost','X-Development-AppId':'wx-development-site-a'}});const html=await r.text();assert.equal(r.status,200,html);const state=JSON.parse(html.match(/const state=(.*);/)[1]);return call('/p/'+link.public_code+'/open',{revision:state.revision,face:state.face,visitId:state.visitId},'');}
 async function login(suffix){return (await call('/api/v1/auth/login',{code:'dev:review-'+Date.now()+suffix},'')).token;}
 const t=await login('a');const opened=await open();const context=new URLSearchParams(new URL(opened.url).searchParams.get('cq')).get('promotionContext');assert.ok(context);
 const a=await call('/api/v1/entry/resolve',{query:{promotionContext:context}},t);assert.equal(a.face,'A');
 const again=await call('/api/v1/entry/resolve',{query:{promotionContext:context}},t);assert.equal(again.face,'A');
 const t2=await login('b');const replay=await fetch(base+'/api/v1/entry/resolve',{method:'POST',headers:{Host:'localhost','X-Development-Site':'localhost','X-Development-AppId':'wx-development-site-a','content-type':'application/json',authorization:'Bearer '+t2},body:JSON.stringify({query:{promotionContext:context}})});assert.equal(replay.status,403);
 console.log('PASS H5 A does not grant, same-person retry, other-person replay rejected');
 await db.execute("UPDATE promo_link SET current_face='B',version=version+1 WHERE id=?",[id]);await db.execute("UPDATE published_promo_link SET current_face='B',version=version+1 WHERE id=?",[id]);
 const openedB=await open();const contextB=new URLSearchParams(new URL(openedB.url).searchParams.get('cq')).get('promotionContext');
 const b=await call('/api/v1/entry/resolve',{query:{promotionContext:contextB}},t);assert.equal(b.face,'B');assert.equal(b.landing.dramaId,'1001');assert.equal(b.landing.episodeNo,1);
 const ordinary=await call('/api/v1/entry/resolve',{query:{}},t);assert.equal(ordinary.face,'B');
 console.log('PASS B grants permanent qualification, first episode, ordinary reentry');
 await db.execute("UPDATE published_promo_link SET status='inactive' WHERE id=?",[id]);
 const stopped=await fetch(base+'/p/'+link.public_code,{headers:{Host:'localhost','X-Development-Site':'localhost','X-Development-AppId':'wx-development-site-a'}});assert.equal(stopped.status,404);
 const ordinaryAfterStop=await call('/api/v1/entry/resolve',{query:{}},t);assert.equal(ordinaryAfterStop.face,'B');
 console.log('PASS stop blocks landing without revoking qualification');
}finally{await db.end();}
