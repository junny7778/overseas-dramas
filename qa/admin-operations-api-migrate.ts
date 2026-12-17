import {readFile} from 'node:fs/promises';
import {createPool,exec,one} from '../apps/server/src/core.js';
const fixture=JSON.parse(await readFile(new URL('./admin-operations-api-fixture.json',import.meta.url),'utf8'));
if(!/^rbac_qa_\d+_[a-f0-9]+$/.test(fixture.database))throw new Error('Only the isolated QA database may be migrated');
const url=new URL(process.env.RBAC_QA_ADMIN_URL??'mysql://root:drama_local_root@127.0.0.1:23306/mysql');url.pathname='/'+fixture.database;const db=createPool(url.toString());
try{
 if(!await one(db,"SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND TABLE_NAME='ticket' AND COLUMN_NAME='priority'",[fixture.database])){
  const source=await readFile(new URL('../apps/server/migrations/048_ticket_assignment.sql',import.meta.url),'utf8');for(const statement of source.split(';').map(s=>s.trim()).filter(Boolean))await exec(db,statement);
 }
 console.log('Isolated QA ticket assignment migration verified');
}finally{await db.end();}
