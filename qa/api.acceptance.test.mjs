import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import httpModule from 'node:http';
import httpsModule from 'node:https';

const fixturePath = process.env.QA_FIXTURE_FILE;
if (!fixturePath) throw new Error('BLOCKED: QA_FIXTURE_FILE is required; see qa/fixture-contract.md');
const fixture = JSON.parse(readFileSync(fixturePath, 'utf8'));
const base = process.env.QA_BASE_URL || fixture.baseUrl;
assert.ok(base && fixture.siteA?.host && fixture.siteA?.appId, 'BLOCKED: baseUrl/siteA are required');
const runId = `${Date.now()}-${randomUUID().slice(0,8)}`;

async function http(path, {method='GET', body, token, site=fixture.siteA, headers={}}={}) {
  const url=new URL(`${base}${path}`);
  const payload=body===undefined?undefined:JSON.stringify(body);
  return new Promise((resolve,reject)=>{
    const request=(url.protocol==='https:'?httpsModule:httpModule).request(url,{method,headers:{Host:site.host,Referer:`https://servicewechat.com/${site.appId}/1/page-frame.html`,...(token?{Authorization:`Bearer ${token}`}:{ } ),...(payload?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(payload)}:{}),...headers}},response=>{
      let raw='';response.setEncoding('utf8');response.on('data',chunk=>raw+=chunk);response.on('end',()=>{let data;try{data=JSON.parse(raw);}catch{data=raw;}resolve({status:response.statusCode,data});});
    });request.on('error',reject);request.setTimeout(15000,()=>request.destroy(new Error('HTTP timeout')));if(payload)request.write(payload);request.end();
  });
}
async function ok(path, options) { const result=await http(path,options);assert.ok(result.status>=200&&result.status<300, `${options?.method||'GET'} ${path}: ${result.status} ${JSON.stringify(result.data)}`);return result.data; }
async function login(label, site=fixture.siteA) {const user=await ok('/api/v1/auth/login',{method:'POST',body:{code:`dev:qa:${runId}:${label}`},site});assert.equal(typeof user.token,'string');assert.equal(typeof user.personId,'string');return user;}
function fixtureId(name) { assert.ok(fixture[name],`BLOCKED: fixture.${name} required`);return fixture[name]; }
const privacyVersion=(await ok('/api/v1/agreements')).items.find(item=>item.title.includes('隐私'))?.version;assert.ok(privacyVersion,'published privacy version required');

await test('SITE01 unknown host and mismatched AppID rejected', async()=>{
  for (const headers of [{Host:`unknown-${runId}.invalid`},{Referer:'https://servicewechat.com/wx-incorrect/1/page-frame.html'}]) {
    const r=await http('/api/v1/site/bootstrap',{headers});assert.equal(r.status,403,JSON.stringify(r));
  }
});
await test('ID01 production identity fields cannot substitute credential',async()=>{
  const r=await http('/api/v1/auth/login',{method:'POST',body:{openid:`forged-${runId}`,personId:'1'}});
  assert.ok([400,401,422].includes(r.status),JSON.stringify(r));
});
await test('ID02 protected API rejects missing and forged tokens',async()=>{
  for (const token of [undefined,`fake-${runId}`]) {const r=await http('/api/v1/me',{token});assert.equal(r.status,401,JSON.stringify(r));}
});
await test('ENT01 new identity defaults to A and client siteId cannot grant B',async()=>{
  const u=await login('entry');
  const e=await ok('/api/v1/entry/resolve',{method:'POST',token:u.token,body:{query:{siteId:'2',face:'B'}}});
  assert.equal(e.face,'A');assert.equal(typeof e.reason,'string');
});
await test('ACC01 repeated access is read-only, free has URL and locked has none',async()=>{
  const u=await login('access');
  const before=await ok('/api/v1/me',{token:u.token});
  const free=await ok(`/api/v1/episodes/${fixtureId('freeEpisodeId')}/access`,{token:u.token});
  assert.equal(free.access,'free');assert.ok(free.playback?.url);assert.ok(Date.parse(free.playback.expiresAt)>Date.now());
  for(let i=0;i<3;i++){const paid=await ok(`/api/v1/episodes/${fixtureId('paidEpisodeId')}/access`,{token:u.token});assert.equal(paid.access,'locked');assert.equal(paid.playback,null);assert.deepEqual(paid.unlockMethods,['coin']);}
  const after=await ok('/api/v1/me',{token:u.token});assert.equal(after.balance,before.balance);assert.equal(after.bonusBalance,before.bonusBalance);
  const ledger=await ok('/api/v1/wallet/ledger',{token:u.token});assert.equal(ledger.items.length,0);
});
await test('ACC04 ad and arbitrary methods rejected without changing balance',async()=>{
  const u=await login('method');const before=await ok('/api/v1/me',{token:u.token});
  for(const method of ['ad','arbitrary']){const r=await http(`/api/v1/episodes/${fixtureId('paidEpisodeId')}/unlock`,{method:'POST',token:u.token,body:{method}});assert.ok([400,403,422].includes(r.status),JSON.stringify(r));}
  const after=await ok('/api/v1/me',{token:u.token});assert.equal(after.balance,before.balance);
});
await test('ENG03 checkin duplicated across HTTP calls issues one reward',async()=>{
  const u=await login('checkin');const before=await ok('/api/v1/me',{token:u.token});
  const initial=await ok('/api/v1/welfare/checkin',{method:'POST',token:u.token,body:{}});assert.ok(initial.reward>0);
  const results=await Promise.all(Array.from({length:10},()=>http('/api/v1/welfare/checkin',{method:'POST',token:u.token,body:{}})));
  for(const r of results)assert.ok([200,201,400,409,429].includes(r.status),JSON.stringify(r));
  const after=await ok('/api/v1/me',{token:u.token});assert.equal(after.balance-before.balance,initial.reward);
});
await test('TOOL02 favorites stored per person and survive new login',async()=>{
  const u=await login('tools');await ok('/api/v1/tools/favorites',{method:'PUT',token:u.token,body:{items:['dedupe','uuid']}});
  const again=await login('tools');assert.equal(again.personId,u.personId);
  assert.deepEqual((await ok('/api/v1/tools/favorites',{token:again.token})).items,['dedupe','uuid']);
  const other=await login('tools-other');assert.deepEqual((await ok('/api/v1/tools/favorites',{token:other.token})).items,[]);
});
await test('ADM05 anonymous and frontend token cannot access admin resources',async()=>{
  const u=await login('admin-denial');
  for(const token of [undefined,u.token]){const r=await http('/admin/v1/resources/merchants',{token});assert.ok([401,403].includes(r.status),JSON.stringify(r));}
});
await test('ORD01 orders snapshot and idempotency, another person cannot read',async()=>{
  const u=await login('orders');await ok('/api/v1/phone/bind',{method:'POST',token:u.token,body:{code:`dev:138${String(Date.now()).slice(-8)}`,agreementVersion:privacyVersion,sharedConsent:true}});
  const body={productId:fixtureId('coinProductId'),idempotencyKey:`qa-${runId}`,platform:'android',context:{source:'qa',dramaId:fixtureId('dramaId'),episodeId:fixtureId('paidEpisodeId')}};
  const a=await ok('/api/v1/orders',{method:'POST',token:u.token,body});
  const b=await ok('/api/v1/orders',{method:'POST',token:u.token,body});assert.equal(a.orderNo,b.orderNo);assert.equal(a.amountFen,b.amountFen);
  const other=await login('order-other');const r=await http(`/api/v1/orders/${a.orderNo}`,{token:other.token});assert.ok([403,404].includes(r.status),JSON.stringify(r));
});
await test('ID02 token scoped to originating site',async()=>{
  assert.ok(fixture.siteB?.host&&fixture.siteB?.appId,'BLOCKED: siteB fixture required');
  const u=await login('site-token');const r=await http('/api/v1/me',{token:u.token,site:fixture.siteB});assert.equal(r.status,401,JSON.stringify(r));
});
await test('ENT04 jump token grants no new B qualification and is one-time',async()=>{
  const a=await login('jump-a');const b=await login('jump-b',fixture.siteB);
  const issued=await ok('/api/v1/identity/jump-tokens',{method:'POST',token:a.token,body:{targetAppId:fixture.siteB.appId}});
  assert.ok(issued.token.length>=32);assert.ok(Math.abs(Date.parse(issued.expiresAt)-Date.now()-600000)<10000);
  const first=await ok('/api/v1/entry/resolve',{method:'POST',token:b.token,site:fixture.siteB,body:{jumpToken:issued.token}});assert.equal(first.face,'A');
  const c=await login('jump-c',fixture.siteB);
  await ok('/api/v1/entry/resolve',{method:'POST',token:c.token,site:fixture.siteB,body:{jumpToken:issued.token}});
  const current=await ok('/api/v1/me',{token:c.token,site:fixture.siteB});assert.equal(current.personId,c.personId,'replayed token must not link a second identity');
});
await test('ID03 unbound user cannot unlock paid episode by direct HTTP',async()=>{
  const u=await login('phone-gate');const before=await ok('/api/v1/me',{token:u.token});assert.equal(before.phoneMasked,null);
  const r=await http(`/api/v1/episodes/${fixtureId('paidEpisodeId')}/unlock`,{method:'POST',token:u.token,body:{method:'coin'}});
  assert.ok([400,403,409,422].includes(r.status),JSON.stringify(r));assert.ok(/phone|手机|绑定/i.test(JSON.stringify(r.data)),'must hit phone gate before insufficient-funds result');
});
await test('SUP02 complaint length and agreement validated on server',async()=>{
  const u=await login('tickets');
  for(const body of [{type:'playback',description:'x'.repeat(201),agreementVersion:privacyVersion},{type:'playback',description:'无法播放'}]){
    const r=await http('/api/v1/tickets',{method:'POST',token:u.token,body});assert.ok([400,422].includes(r.status),JSON.stringify(r));
  }
});
await test('ENT01 valid promotion qualifies person permanently across fresh login',async()=>{
  const u=await login('promotion');
  const entry=await ok('/api/v1/entry/resolve',{method:'POST',token:u.token,body:{promoLinkId:fixtureId('promoLinkId')}});
  assert.equal(entry.face,'B');assert.equal(entry.landing.dramaId,fixtureId('dramaId'));assert.ok(entry.landing.episodeId);
  const again=await login('promotion');const normal=await ok('/api/v1/entry/resolve',{method:'POST',token:again.token,body:{}});assert.equal(normal.face,'B');
});
await test('ID04 same-agent account linking requires separate consent',async()=>{
  const u=await login('consent');const r=await http('/api/v1/phone/bind',{method:'POST',token:u.token,body:{code:'dev:13900001234',agreementVersion:privacyVersion,sharedConsent:false}});
  assert.ok([400,403,422].includes(r.status),JSON.stringify(r));assert.equal((await ok('/api/v1/me',{token:u.token})).phoneMasked,null);
});
async function bind(user, site=fixture.siteA) {
  const phone=`138${String(BigInt('0x'+randomUUID().replaceAll('-','').slice(0,12))%100000000n).padStart(8,'0')}`;
  const binding=await ok('/api/v1/phone/bind',{method:'POST',token:user.token,site,body:{code:`dev:${phone}`,agreementVersion:privacyVersion,sharedConsent:true}});
  return {...user,token:binding.token||user.token,personId:binding.personId,phone};
}
async function orderFor(user, suffix) {
  return ok('/api/v1/orders',{method:'POST',token:user.token,body:{productId:fixtureId('coinProductId'),idempotencyKey:`qa-${runId}-${suffix}`,platform:'android',context:{source:'qa',dramaId:fixtureId('dramaId'),episodeId:fixtureId('paidEpisodeId')}}});
}
async function qaPay(orderNo, notify) {
  assert.ok(process.env.QA_SECRET,'BLOCKED: QA_SECRET required for isolated payment adapter tests');
  return ok('/dev/qa/pay',{method:'POST',headers:{'X-QA-Secret':process.env.QA_SECRET},body:{orderNo,status:'PAID',notify}});
}
await test('ORD03 ten callbacks concurrent with check credit only one time',async()=>{
  const u=await bind(await login('payment-race'));const before=await ok('/api/v1/me',{token:u.token});const order=await orderFor(u,'payment-race');
  await qaPay(order.orderNo,false);
  await Promise.all([...Array.from({length:10},()=>qaPay(order.orderNo,true)),ok(`/api/v1/orders/${order.orderNo}/check`,{method:'POST',token:u.token,body:{}})]);
  const after=await ok('/api/v1/me',{token:u.token});assert.equal(after.balance-before.balance,order.product.coinBase+order.product.coinBonus);
  const final=await ok(`/api/v1/orders/${order.orderNo}`,{token:u.token});assert.equal(final.status,'CREDITED');
  const ledger=await ok('/api/v1/wallet/ledger',{token:u.token});assert.equal(ledger.items.reduce((n,row)=>n+row.delta,0),after.balance);
});
await test('ACC02 fifty concurrent unlocks charge exactly one price',async()=>{
  const u=await bind(await login('unlock-50'));const order=await orderFor(u,'unlock-50');await qaPay(order.orderNo,true);
  const before=await ok('/api/v1/me',{token:u.token});const access=await ok(`/api/v1/episodes/${fixtureId('paidEpisodeId')}/access`,{token:u.token});assert.equal(access.access,'locked');assert.ok(before.balance>=access.price);
  const results=await Promise.all(Array.from({length:50},()=>http(`/api/v1/episodes/${fixtureId('paidEpisodeId')}/unlock`,{method:'POST',token:u.token,headers:process.env.QA_SECRET?{'X-QA-Secret':process.env.QA_SECRET}:{},body:{method:'coin'}})));
  for(const r of results){assert.ok(r.status>=200&&r.status<300,JSON.stringify(r));assert.equal(r.data.access,'purchased');assert.ok(r.data.playback?.url);}
  const after=await ok('/api/v1/me',{token:u.token});assert.equal(before.balance-after.balance,access.price);
  const ledger=await ok('/api/v1/wallet/ledger',{token:u.token});const consume=ledger.items.filter(row=>row.delta<0);assert.equal(consume.length,1);assert.equal(consume[0].delta,-access.price);
});
await test('SITE03 paid entitlement and assets follow person onto second site',async()=>{
  const a=await bind(await login('cross-site-a'));const order=await orderFor(a,'cross-site');await qaPay(order.orderNo,true);
  await ok(`/api/v1/episodes/${fixtureId('paidEpisodeId')}/unlock`,{method:'POST',token:a.token,body:{method:'coin'}});
  const before=await ok('/api/v1/me',{token:a.token});const b=await login('cross-site-b',fixture.siteB);
  const binding=await ok('/api/v1/phone/bind',{method:'POST',site:fixture.siteB,token:b.token,body:{code:`dev:${a.phone}`,agreementVersion:privacyVersion,sharedConsent:true}});
  assert.equal(binding.mergeStatus,'merged','empty temporary identity should merge immediately');assert.equal(binding.personId,a.personId);assert.ok(binding.token,'merge must replace old session');
  const merged=await ok('/api/v1/me',{site:fixture.siteB,token:binding.token});assert.equal(merged.personId,a.personId);assert.equal(merged.balance,before.balance);
  const access=await ok(`/api/v1/episodes/${fixtureId('paidEpisodeId')}/access`,{site:fixture.siteB,token:binding.token});assert.equal(access.access,'purchased');assert.ok(access.playback?.url);
  const old=await http('/api/v1/me',{site:fixture.siteB,token:b.token});assert.equal(old.status,401,'old temporary identity session must be revoked');
});
async function snapshot(personId) {assert.ok(process.env.QA_SECRET,'BLOCKED: QA_SECRET required');const state=await ok(`/dev/qa/snapshot/${personId}`,{headers:{'X-QA-Secret':process.env.QA_SECRET}});mkdirSync('qa/evidence/db',{recursive:true});writeFileSync(`qa/evidence/db/${runId}-${personId}.json`,JSON.stringify(state,null,2));return state;}
await test('WAL01 expired bonus excluded and earliest-expiry bonus spent before paid coins',async()=>{
 const u=await bind(await login('lots'));const price=(await ok(`/api/v1/episodes/${fixtureId('paidEpisodeId')}/access`,{token:u.token})).price;assert.ok(price>=2);
 const near=Math.floor(price/2),far=price,paid=price,expired=price;
 await ok('/dev/qa/fixture',{method:'POST',headers:{'X-QA-Secret':process.env.QA_SECRET},body:{personId:u.personId,lots:[{kind:'paid',amount:paid},{kind:'bonus',amount:near,expiresAt:new Date(Date.now()+86400000).toISOString()},{kind:'bonus',amount:far,expiresAt:new Date(Date.now()+2*86400000).toISOString()},{kind:'bonus',amount:expired,expiresAt:new Date(Date.now()-86400000).toISOString()}]}});
 const before=await ok('/api/v1/me',{token:u.token});assert.equal(before.balance,paid+near+far);assert.equal(before.bonusBalance,near+far);
 await ok(`/api/v1/episodes/${fixtureId('paidEpisodeId')}/unlock`,{method:'POST',token:u.token,body:{method:'coin'}});
 const after=await snapshot(u.personId);assert.equal(Number(after.wallet.balance),paid+near+far-price);assert.equal(after.entitlements.length,1);
 const paidLot=after.lots.find(lot=>lot.kind==='paid');assert.equal(Number(paidLot.remaining),paid);
 const bonusLots=after.lots.filter(lot=>lot.kind==='bonus').sort((a,b)=>Date.parse(a.expires_at)-Date.parse(b.expires_at));
 assert.deepEqual(bonusLots.map(lot=>Number(lot.remaining)),[0,0,near]);
 assert.equal(after.ledger.reduce((n,row)=>n+Number(row.delta),0),Number(after.wallet.balance));
 assert.equal(after.lots.reduce((n,row)=>n+Number(row.remaining),0),Number(after.wallet.balance));
});
await test('MEM01 membership playback creates no permanent episode ownership',async()=>{
 const u=await login('member');await ok('/dev/qa/fixture',{method:'POST',headers:{'X-QA-Secret':process.env.QA_SECRET},body:{personId:u.personId,memberDays:7}});
 const access=await ok(`/api/v1/episodes/${fixtureId('paidEpisodeId')}/access`,{token:u.token});assert.equal(access.access,'member');assert.ok(access.playback?.url);
 await ok(`/api/v1/episodes/${fixtureId('paidEpisodeId')}/unlock`,{method:'POST',token:u.token,body:{method:'coin'}});
 const state=await snapshot(u.personId);assert.equal(state.entitlements.length,0);assert.equal(state.ledger.length,0);assert.equal(Number(state.wallet.balance),0);
});
await test('ORD03 invalid signature or mismatched signed amount cannot credit wallet',async()=>{
 const u=await bind(await login('notify-invalid'));const order=await orderFor(u,'notify-invalid');const generated=await qaPay(order.orderNo,false);
 const wrong=await http(generated.notifyPath,{method:'POST',headers:{'X-Pay-Signature':'invalid'},body:generated.body});assert.ok([400,401,403].includes(wrong.status),JSON.stringify(wrong));
 assert.equal((await ok('/api/v1/me',{token:u.token})).balance,0);
 const mismatch=await http('/dev/qa/pay',{method:'POST',headers:{'X-QA-Secret':process.env.QA_SECRET},body:{orderNo:order.orderNo,status:'PAID',notify:true,amountFen:order.amountFen+1}});assert.ok([400,409,422].includes(mismatch.status),JSON.stringify(mismatch));
 const state=await snapshot(u.personId);assert.equal(Number(state.wallet.balance),0);assert.equal(state.lots.length,0);assert.equal(state.ledger.length,0);assert.notEqual(state.orders[0].status,'CREDITED');
});
async function adminLogin(username='admin',password=process.env.QA_ADMIN_PASSWORD||'ChangeMe-local-only-2026') {return ok('/admin/v1/auth/login',{method:'POST',body:{username,password}});}
await test('ADM04 role permissions enforced at HTTP boundary',async()=>{
 for(const role of ['support','finance']){const admin=await adminLogin(role);const result=await http('/admin/v1/resources/products',{method:'POST',token:admin.token,body:{}});assert.equal(result.status,403,`${role}: ${JSON.stringify(result)}`);}
 const operations=await adminLogin('operations');const result=await http('/admin/v1/resources/merchants',{method:'POST',token:operations.token,body:{}});assert.equal(result.status,403,JSON.stringify(result));
});
await test('ADM01 operator limited to site A cannot list or create site B resources',async()=>{
 const admin=await adminLogin();const username=`qa_${runId.replaceAll('-','_')}`;const password=`Qa-only-${randomUUID()}`;
 await ok('/admin/v1/resources/admins',{method:'POST',token:admin.token,body:{username,password,role:'operations',site_ids:['1'],status:'active'}});
 const scoped=await adminLogin(username,password);const visible=await ok('/admin/v1/resources/sites',{token:scoped.token});assert.deepEqual(visible.items.map(item=>item.id),['1']);
 for(const path of ['/admin/v1/resources/products?siteId=2','/admin/v1/resources/site-dramas?siteId=2']){const r=await http(path,{token:scoped.token});assert.equal(r.status,403,JSON.stringify(r));}
 const create=await http('/admin/v1/resources/channels',{method:'POST',token:scoped.token,body:{site_id:'2',name:`qa-${runId}`,status:'active'}});assert.equal(create.status,403,JSON.stringify(create));
});
await test('ADM04 requester cannot approve own compensation',async()=>{
 const u=await login('self-approval');const admin=await adminLogin();
 const request=await ok(`/admin/v1/people/${u.personId}/coin-grant-request`,{method:'POST',token:admin.token,body:{amount:11,siteId:String(fixture.siteA.id??'1'),requestId:randomUUID(),reason:`qa self-approval ${runId}`}});
 const decision=await http(`/admin/v1/approvals/${request.id}/decide`,{method:'POST',token:admin.token,body:{decision:'approve',reason:'attempt self approval'}});assert.equal(decision.status,403,JSON.stringify(decision));assert.equal((await ok('/api/v1/me',{token:u.token})).balance,0);
});
await test('ADM04 separate approver credits once and duplicate decision rejected',async()=>{
 const u=await login('approval-credit');const finance=await adminLogin('finance'),admin=await adminLogin();
 const request=await ok(`/admin/v1/people/${u.personId}/coin-grant-request`,{method:'POST',token:finance.token,body:{amount:17,siteId:String(fixture.siteA.id??'1'),requestId:randomUUID(),reason:`qa distinct approver ${runId}`}});
 await ok(`/admin/v1/approvals/${request.id}/decide`,{method:'POST',token:admin.token,body:{decision:'approve',reason:'qa independent approval'}});
 const duplicate=await http(`/admin/v1/approvals/${request.id}/decide`,{method:'POST',token:admin.token,body:{decision:'approve',reason:'qa repeat'}});assert.equal(duplicate.status,409,JSON.stringify(duplicate));
 assert.equal((await ok('/api/v1/me',{token:u.token})).balance,17);const state=await snapshot(u.personId);assert.equal(state.ledger.length,1);assert.equal(state.lots.length,1);
});
await test('LEG01 stale privacy and agreement acceptance versions rejected',async()=>{
 const u=await login('stale-policy');const phone=await http('/api/v1/phone/bind',{method:'POST',token:u.token,body:{code:'dev:13500001111',agreementVersion:'qa-stale-version',sharedConsent:true}});assert.equal(phone.status,409,JSON.stringify(phone));
 const status=await ok('/api/v1/agreements/status',{token:u.token});assert.ok(status.items.length>=5);const first=status.items[0];
 const stale=await http('/api/v1/agreements/accept',{method:'POST',token:u.token,body:{items:[{id:first.id,version:'qa-stale-version'}]}});assert.equal(stale.status,409,JSON.stringify(stale));
 await ok('/api/v1/agreements/accept',{method:'POST',token:u.token,body:{items:[{id:first.id,version:first.version}]}});const after=await ok('/api/v1/agreements/status',{token:u.token});assert.equal(after.items.find(item=>item.id===first.id).accepted,true);
});
await test('ID04 phone replacement requires matching one-time reauthentication',async()=>{
 const label='reauth',u=await bind(await login(label));const changed=`139${String(Date.now()).slice(-8)}`;
 const body={code:`dev:${changed}`,agreementVersion:privacyVersion,sharedConsent:true};const denied=await http('/api/v1/phone/bind',{method:'POST',token:u.token,body});assert.equal(denied.status,403,JSON.stringify(denied));
 const wrong=await http('/api/v1/identity/reauth',{method:'POST',token:u.token,body:{code:`dev:qa:${runId}:foreign`}});assert.equal(wrong.status,403,JSON.stringify(wrong));
 const verified=await ok('/api/v1/identity/reauth',{method:'POST',token:u.token,body:{code:`dev:qa:${runId}:${label}`}});
 const result=await ok('/api/v1/phone/bind',{method:'POST',token:u.token,body:{...body,verificationToken:verified.verificationToken}});assert.equal(result.phoneMasked,`${changed.slice(0,3)}****${changed.slice(-4)}`);
 const replay=await http('/api/v1/phone/bind',{method:'POST',token:u.token,body:{...body,code:`dev:134${String(Date.now()).slice(-8)}`,verificationToken:verified.verificationToken}});assert.equal(replay.status,403,JSON.stringify(replay));
});
await test('LEG01 deletion requires explicit consent and reauth then revokes session',async()=>{
 const label='deletion',u=await login(label);const rejected=await http('/api/v1/me/deletion-request',{method:'POST',token:u.token,body:{confirmed:true,reason:'QA own test account'}});assert.ok([400,403].includes(rejected.status),JSON.stringify(rejected));
 const verified=await ok('/api/v1/identity/reauth',{method:'POST',token:u.token,body:{code:`dev:qa:${runId}:${label}`}});
 const accepted=await ok('/api/v1/me/deletion-request',{method:'POST',token:u.token,body:{verificationToken:verified.verificationToken,confirmed:true,reason:'QA explicit account deletion'}});assert.equal(accepted.status,'pending');assert.ok(accepted.retentionNotice);
 const old=await http('/api/v1/me',{token:u.token});assert.equal(old.status,401,JSON.stringify(old));
});
