import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createPool,exec,rows,hash} from '../apps/server/src/core.js';
const db=createPool('mysql://root:drama_local_root@127.0.0.1:23306/drama'),token=randomUUID();
try{
 await exec(db,'INSERT INTO admin_session(token_hash,admin_id,expires_at) VALUES(?,5001,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 2 MINUTE))',[hash(token)]);
 const paths=['/orders/4355235065830048013'];
 for(const [table,path] of [['coin_ledger','ledger'],['ticket','tickets'],['approval','approvals']] as const){const records=await rows(db,`SELECT id FROM ${table} ${table==='ticket'?'WHERE site_id=1':''} ORDER BY created_at DESC LIMIT 1`);if(records[0])paths.push('/'+path+'/'+records[0].id);}
 for(const path of paths){await exec(db,'UPDATE admin_session SET admin_id=? WHERE token_hash=?',[path.startsWith('/tickets/')?'5003':'5001',hash(token)]);const response=await fetch('http://localhost:3000/admin/v1'+path,{headers:{authorization:'Bearer '+token}});const data=await response.json() as any;console.log(path,response.status,data.code??'OK');if(process.env.EXPECT_FAILURE!=='1'){assert.equal(response.status,200,JSON.stringify(data));assert.ok(data.id);}}
}finally{await exec(db,'DELETE FROM admin_session WHERE token_hash=?',[hash(token)]);await db.end();}
