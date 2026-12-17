import test from 'node:test';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {AdminPasswordSchema} from '../packages/contracts/src/admin-password.js';
import {exec,hash,passwordHash,Fault} from '../apps/server/src/core.js';
import {registerAdmin} from '../apps/server/src/modules/admin/index.js';
import {isolatedRbacDatabase,seedRbacAccount} from './rbac-harness.js';
const Fastify=createRequire(new URL('../apps/server/package.json',import.meta.url))('fastify');
const invalid=['Aa1!abc','Aa1!'+'a'.repeat(29),'aaaaaaaa','AA1!AAAA','aa1!aaaa','Aa!!aaaa','Aa11aaaa','Aa11    '];
test('password policy boundaries and required character classes',()=>{for(const p of invalid)assert.equal(AdminPasswordSchema.safeParse(p).success,false,p);for(const p of ['Aa1!abcd','Aa1!'+'a'.repeat(28),'Aa1。abcd'])assert.equal(AdminPasswordSchema.safeParse(p).success,true);});
test('production login without OTP and create/change/reset password lifecycle',async()=>{
const {ctx,db,cleanup}=await isolatedRbacDatabase();const app=Fastify();app.setErrorHandler((e:Error,req:unknown,reply:any)=>reply.code(e instanceof Fault?e.status:e.name==='ZodError'?400:500).send({message:e.message}));
try{
await seedRbacAccount(db,{id:'100',username:'root-test',permissions:['rbac.accounts.write','rbac.assign','rbac.password.reset','rbac.accounts.read'],siteIds:[]});await exec(db,'INSERT INTO admin_session(token_hash,admin_id,expires_at) VALUES(?,100,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR))',[hash('root-token')]);
await exec(db,'ALTER TABLE admin_user ADD COLUMN totp_secret VARCHAR(100)');await exec(db,"UPDATE admin_user SET totp_secret='LEGACYTESTSECRET' WHERE id=100");await exec(db,await readFile(new URL('../apps/server/migrations/062_remove_admin_totp.sql',import.meta.url),'utf8'));
ctx.config.NODE_ENV='production';await registerAdmin(app,ctx);
const call=(url:string,payload:unknown,token?:string)=>app.inject({method:'POST',url:'/admin/v1'+url,payload,headers:token?{authorization:'Bearer '+token}:{}});
const login=(username:string,password:string)=>call('/auth/login',{username,password});
for(const password of invalid){assert.equal((await call('/rbac/accounts',{username:'invalid',password,bindings:[]},'root-token')).statusCode,400);assert.equal((await call('/rbac/accounts/100/reset-password',{password},'root-token')).statusCode,403);}
const created=await call('/rbac/accounts',{username:'password-test',password:'Aa1!abcd',bindings:[]},'root-token');assert.equal(created.statusCode,200,created.body);const id=created.json().id;
for(const password of invalid)assert.equal((await call('/rbac/accounts/'+id+'/reset-password',{password},'root-token')).statusCode,400);
let logged=await login('password-test','Aa1!abcd');assert.equal(logged.statusCode,200,logged.body);assert.equal(logged.json().mustChangePassword,true);let token=logged.json().token;
assert.equal((await app.inject({method:'GET',url:'/admin/v1/rbac/accounts',headers:{authorization:'Bearer '+token}})).statusCode,403);
for(const newPassword of invalid)assert.equal((await call('/auth/change-password',{currentPassword:'Aa1!abcd',newPassword},token)).statusCode,400);
assert.equal((await call('/auth/change-password',{currentPassword:'wrong',newPassword:'Bb2@abcd'},token)).statusCode,403);
assert.equal((await call('/auth/change-password',{currentPassword:'Aa1!abcd',newPassword:'Aa1!abcd'},token)).statusCode,400);
assert.equal((await call('/auth/change-password',{currentPassword:'Aa1!abcd',newPassword:'Bb2@abcd'},token)).statusCode,200);
assert.equal((await app.inject({method:'GET',url:'/admin/v1/me',headers:{authorization:'Bearer '+token}})).statusCode,401);
assert.equal((await login('password-test','Aa1!abcd')).statusCode,401);logged=await login('password-test','Bb2@abcd');assert.equal(logged.statusCode,200);assert.equal(logged.json().mustChangePassword,false);token=logged.json().token;
assert.equal((await call('/rbac/accounts/'+id+'/reset-password',{password:'Cc3#abcd'},'root-token')).statusCode,200);assert.equal((await app.inject({method:'GET',url:'/admin/v1/me',headers:{authorization:'Bearer '+token}})).statusCode,401);assert.equal((await login('password-test','Bb2@abcd')).statusCode,401);assert.equal((await login('password-test','Cc3#abcd')).json().mustChangePassword,true);
await exec(db,'UPDATE admin_user SET password_hash=?,must_change_password=0 WHERE id=?',[passwordHash('legacy-password'),id]);logged=await login('password-test','legacy-password');assert.equal(logged.statusCode,200);assert.equal(logged.json().mustChangePassword,true);
assert.equal((await call('/auth/login',{username:'password-test',password:'legacy-password',otp:'123456'})).statusCode,400);
await exec(db,"UPDATE admin_user SET status='inactive' WHERE id=?",[id]);assert.equal((await login('password-test','legacy-password')).statusCode,401);assert.equal((await login('nonexistent','Aa1!abcd')).statusCode,401);
}finally{await app.close();await cleanup();}
});
