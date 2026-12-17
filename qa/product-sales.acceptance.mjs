import assert from 'node:assert/strict';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import http from 'node:http';
import mysql from 'mysql2/promise';
const defaults=Object.fromEntries(readFileSync('.env.example','utf8').split('\n').filter(l=>l&&!l.startsWith('#')).map(l=>{const i=l.indexOf('=');return [l.slice(0,i),l.slice(i+1)]}));
const db=await mysql.createConnection(process.env.MYSQL_MAINTENANCE_URL||defaults.DATABASE_URL.replace(':13306/',':23306/'));
const run=`qa-sales-${Date.now()}`,host=`${run}.localhost`,appid=`wx-${run}`,checks=[];let admin='',user='',visit='',site,channel,promo;
async function call(path,body,token=admin,method=body?'POST':'GET'){return new Promise((resolve,reject)=>{const payload=body===undefined?undefined:JSON.stringify(body);const r=http.request(`http://127.0.0.1:${process.env.QA_PORT||3000}${path}`,{method,headers:{Host:host,Referer:`https://servicewechat.com/${appid}/1/page-frame.html`,'X-QA-Secret':process.env.QA_SECRET||'local-development-qa-secret-2026',...(visit?{'X-Visit-Token':visit}:{}),...(token?{Authorization:`Bearer ${token}`} :{}),...(payload?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(payload)}:{})}},res=>{let raw='';res.on('data',c=>raw+=c);res.on('end',()=>resolve({status:res.statusCode,data:JSON.parse(raw)}))});r.on('error',reject);r.end(payload);});}
async function ok(path,body,token=admin,method=body?'POST':'GET'){const r=await call(path,body,token,method);assert.equal(r.status,200,JSON.stringify({path,...r}));return r.data;}
async function check(name,fn){await fn();checks.push(name);console.log('PASS',name);}
const create=(resource,body)=>ok(`/admin/v1/resources/${resource}`,body);
const update=(resource,row,body)=>ok(`/admin/v1/resources/${resource}/${row.id}`,{version:Number(row.version),...body},admin,'PATCH');
const order=(productId,key)=>({productId,idempotencyKey:run+':'+key,platform:'android',context:{source:'qa-sales'}});
const list=()=>ok('/api/v1/products',undefined,user);
try{
 admin=(await ok('/admin/v1/auth/login',{username:'admin',password:process.env.QA_ADMIN_PASSWORD||'ChangeMe-local-only-2026'},'')).token;
 const base={kind:'coin',price_fen:100,coin_base:10,coin_bonus:2,member_days:0,tag:null,is_first_charge:false,sort:0,status:'active'};
 const a=await create('products',{...base,title:run+' A'}),b=await create('products',{...base,title:run+' B'}),c=await create('products',{...base,title:run+' 首充',is_first_charge:true}),m=await create('products',{...base,title:run+' 会员',kind:'member',coin_base:0,coin_bonus:0,member_days:3});
 site=await create('sites',{agent_id:'1',domain:host,appid,brand_name:run,logo_url:'',config:{requirePhone:false,payChannel:'thirdparty_embed',productIds:[b.id,a.id,c.id,m.id],recommendedProductId:a.id}});
 const role=await ok('/admin/v1/rbac/roles',{name:run,permissions:['site.read','site.config.read','site.drama.read','channel.read','promotion.read','product.read','product.write','site.config.edit','site.config.publish','site.drama.write','channel.write','promotion.write']});
 await ok('/admin/v1/rbac/accounts',{username:run,password:run+'-initial-password',bindings:[{roleId:role.id,scope:'platform',siteIds:[]},{roleId:role.id,scope:'sites',siteIds:[site.id]}]});
 admin=(await ok('/admin/v1/auth/login',{username:run,password:run+'-initial-password'},'')).token;
 await ok('/admin/v1/auth/change-password',{currentPassword:run+'-initial-password',newPassword:run+'-changed-password'});
 admin=(await ok('/admin/v1/auth/login',{username:run,password:run+'-changed-password'},'')).token;
 channel=await create('channels',{site_id:site.id,name:run+'渠道',status:'active',product_ids:null,paywall_title:null});
 await create('site-dramas',{site_id:site.id,drama_id:'1001',status:'active',weight:0,starts_at:null,ends_at:null,price_override:null});
 promo=await create('promo-links',{site_id:site.id,channel_id:channel.id,drama_id:'1001',episode_id:'1101',status:'active',expires_at:null});
 async function reloadSite(){const [rows]=await db.execute('SELECT version,config FROM site WHERE id=?',[site.id]);site={...site,...rows[0]};if(typeof site.config==='string')site.config=JSON.parse(site.config);}
 await reloadSite();await ok(`/admin/v1/sites/${site.id}/publish`,{version:Number(site.version)});await reloadSite();
 user=(await ok('/api/v1/auth/login',{code:`dev:${run}`},'')).token;visit=(await ok('/api/v1/entry/resolve',{promoLinkId:promo.id},user)).visitToken;
 await check('商品库无站点归属字段；创建不会自动加入站点',async()=>{const fields=(await ok('/admin/v1/resources/products/schema')).fields;assert(!fields.some(f=>f.key==='site_id'));assert(!('site_id'in a));const filtered=await ok('/admin/v1/resources/products?q='+encodeURIComponent(run+' A')+'&status=active');assert.deepEqual(filtered.items.map(p=>p.id),[a.id]);const extra=await create('products',{...base,title:run+' 未选择'});assert(!(await list()).items.some(p=>p.id===extra.id));assert.equal((await call('/api/v1/orders',order(extra.id,'hidden'),user)).status,403);});
 await check('渠道默认继承站点商品、顺序与推荐',async()=>{const data=await list();assert.deepEqual(data.items.map(p=>p.id),[b.id,a.id,c.id,m.id]);assert.equal(data.items.find(p=>p.recommended).id,a.id);});
 await check('渠道自定义子集、顺序与推荐立即生效',async()=>{channel=await update('channels',channel,{product_ids:[m.id,b.id],recommended_product_id:b.id});const data=await list();assert.deepEqual(data.items.map(p=>p.id),[m.id,b.id]);assert.equal(data.items.find(p=>p.recommended).id,b.id);assert.equal((await call('/api/v1/orders',order(a.id,'hidden-by-channel'),user)).status,403);});
 await check('拒绝越界、重复商品及无效推荐',async()=>{const extra=await create('products',{...base,title:run+' 越界'});for(const change of [{product_ids:[extra.id]},{product_ids:[b.id,b.id]},{product_ids:[b.id],recommended_product_id:a.id}])assert.equal((await call(`/admin/v1/resources/channels/${channel.id}`,{version:Number(channel.version),...change},admin,'PATCH')).status,400);});
 let oldOrder;
 await check('商品修改影响提示包含站点及渠道，订单保留快照',async()=>{const usage=await ok(`/admin/v1/products/${b.id}/usage`);assert(usage.sites.some(s=>s.id===site.id&&s.channels.some(c=>c.id===channel.id)));oldOrder=await ok('/api/v1/orders',order(b.id,'old'),user);await update('products',b,{price_fen:900,coin_base:90});assert.equal((await ok(`/api/v1/orders/${oldOrder.orderNo}`,undefined,user)).amountFen,100);});
 await check('站点移除商品后渠道不可售；旧订单仍可支付且权益不变',async()=>{await reloadSite();site=await update('sites',site,{config:{...site.config,productIds:[a.id,c.id,m.id]}});assert.deepEqual((await list()).items.map(p=>p.id),[m.id]);assert.equal((await call('/api/v1/orders',order(b.id,'removed'),user)).status,403);await ok('/dev/qa/pay',{orderNo:oldOrder.orderNo,status:'PAID',notify:true},'');const paid=await ok(`/api/v1/orders/${oldOrder.orderNo}`,undefined,user);assert.equal(paid.status,'CREDITED');assert.equal(paid.product.coinBase,10);assert.equal((await ok('/api/v1/me',undefined,user)).balance,12);});
 await check('恢复继承后首充列表与直接下单口径一致',async()=>{channel=await update('channels',channel,{product_ids:null,recommended_product_id:null});assert(!(await list()).items.some(p=>p.id===c.id));const denied=await call('/api/v1/orders',order(c.id,'first-after-paid'),user);assert.equal(denied.status,409);assert.equal(denied.data.code,'FIRST_CHARGE_USED');});
 await check('停用商品后不展示且不能新下单',async()=>{await update('products',a,{status:'inactive'});assert(!(await list()).items.some(p=>p.id===a.id));assert.notEqual((await call('/api/v1/orders',order(a.id,'inactive'),user)).status,200);});
 await check('会员商品支付到账延长会员',async()=>{const member=await ok('/api/v1/orders',order(m.id,'member'),user);await ok('/dev/qa/pay',{orderNo:member.orderNo,status:'PAID',notify:true},'');const me=await ok('/api/v1/me',undefined,user);assert(new Date(me.memberUntil).getTime()>Date.now()+2.9*86400000);});
 await check('渠道自定义空列表不售卖，沿用与空列表不同',async()=>{channel=await update('channels',channel,{product_ids:[],recommended_product_id:null});assert.deepEqual((await list()).items,[]);assert.equal((await call('/api/v1/orders',order(m.id,'empty-channel'),user)).status,403);channel=await update('channels',channel,{product_ids:null,recommended_product_id:null});});
 await check('站点空列表与未配置均不售卖',async()=>{await reloadSite();site=await update('sites',site,{config:{requirePhone:false,productIds:[]}});assert.deepEqual((await list()).items,[]);await reloadSite();site=await update('sites',site,{config:{requirePhone:false}});assert.deepEqual((await list()).items,[]);assert.equal((await call('/api/v1/orders',order(m.id,'empty-site'),user)).status,403);});
 await reloadSite();site=await update('sites',site,{config:{requirePhone:false,payChannel:'thirdparty_embed',productIds:[m.id,b.id],recommendedProductId:m.id}});
 mkdirSync('qa/evidence/product-sales',{recursive:true});writeFileSync('qa/evidence/product-sales/api.json',JSON.stringify({run,siteId:site.id,channelId:channel.id,productId:b.id,checks},null,2));
}finally{await db.end();}
