import {mkdir,writeFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createPool,rows,exec} from '../apps/server/src/core.js';
// Deliberately restricted to the local development database. Not a deployment migration.
const db=createPool('mysql://root:drama_local_root@127.0.0.1:23306/drama');const connection=await db.getConnection();
try{
 await connection.beginTransaction();
 const approvals=await rows(connection,"SELECT * FROM approval WHERE kind IN ('merge','episode_refund','qualification','resource.create','resource.update','resource.site-workspace') ORDER BY id FOR UPDATE");
 const ids=approvals.map(a=>String(a.id));if(!ids.length){console.log('No retired development approvals remain');await connection.rollback();}else{
 const placeholders=ids.map(()=>'?').join(',');
 const jobs=await rows(connection,`SELECT * FROM job WHERE type='domain.management' AND JSON_UNQUOTE(JSON_EXTRACT(payload,'$.approvalId')) IN (${placeholders}) FOR UPDATE`,ids);
 assert.ok(jobs.every(j=>j.status!=='running'),'Stop cleanup: a linked job is running');
 const retained=await rows(connection,"SELECT * FROM approval WHERE kind IN ('refund','adjust','coin_grant','member_grant') ORDER BY id");
 const counts:Record<string,unknown>={};for(const table of ['person','commerce_order','coin_ledger','person_merge'])counts[table]=await rows(connection,`SELECT COUNT(*) n FROM ${table}`);
 const folder=join(homedir(),'.codex','backups','drama');await mkdir(folder,{recursive:true,mode:0o700});const backup=join(folder,'retired-approvals-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json');
 await writeFile(backup,JSON.stringify({database:'127.0.0.1:23306/drama',createdAt:new Date().toISOString(),approvals,jobs,retainedApprovalIds:retained.map(a=>a.id),businessCounts:counts},null,2),{mode:0o600,flag:'wx'});
 if(jobs.length)await exec(connection,`DELETE FROM job WHERE id IN (${jobs.map(()=>'?').join(',')})`,jobs.map(j=>j.id));
 await exec(connection,`DELETE FROM approval WHERE id IN (${placeholders})`,ids);
 assert.deepEqual(await rows(connection,"SELECT * FROM approval WHERE kind IN ('refund','adjust','coin_grant','member_grant') ORDER BY id"),retained);
 for(const table of Object.keys(counts))assert.deepEqual(await rows(connection,`SELECT COUNT(*) n FROM ${table}`),counts[table]);
 await connection.commit();console.log(JSON.stringify({deletedApprovals:approvals.length,deletedJobs:jobs.length,retainedApprovals:retained.length,backup,businessDataUnchanged:true}));
 }
}catch(e){await connection.rollback();throw e;}finally{connection.release();await db.end();}
