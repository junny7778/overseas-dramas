import mysql from 'mysql2/promise';
import {readFile} from 'node:fs/promises';
if(!process.env.MYSQL_URL)throw new Error('Set MYSQL_URL to the database to audit');
const db=await mysql.createConnection({uri:process.env.MYSQL_URL,supportBigNumbers:true,bigNumberStrings:true});
try{
 const sql=await readFile(new URL('../apps/server/migrations/039_agent_identity_isolation.sql',import.meta.url),'utf8');
 for(const statement of sql.split(';').map(s=>s.trim()).filter(Boolean).slice(0,3))await db.query(statement);
 const checks={
  mixedOwnership:'SELECT person_id,agent_count FROM identity_agent_backfill WHERE agent_count>1',
  unresolvedActive:"SELECT p.id,p.status FROM person p LEFT JOIN identity_agent_backfill b ON b.person_id=p.id WHERE p.status IN ('active','merging') AND b.agent_id IS NULL",
  unresolvedPhones:'SELECT p.person_id FROM phone_binding p LEFT JOIN identity_agent_backfill b ON b.person_id=p.person_id WHERE b.agent_id IS NULL UNION SELECT p.person_id FROM phone_alias p LEFT JOIN identity_agent_targets b ON b.person_id=p.person_id WHERE b.agent_id IS NULL',
  unsafeApprovedMerges:"SELECT m.id,m.phase FROM person_merge m LEFT JOIN identity_agent_backfill s ON s.person_id=m.source_id LEFT JOIN identity_agent_targets t ON t.person_id=m.target_id WHERE m.status='approved' AND (s.agent_id IS NULL OR t.agent_id IS NULL OR s.agent_id<>t.agent_id)"
 };
 const report={};for(const [name,query]of Object.entries(checks)){const [result]=await db.query(query);report[name]=result}
 console.log(JSON.stringify({ready:Object.values(report).every(r=>r.length===0),...report},null,2));if(Object.values(report).some(r=>r.length))process.exitCode=1;
}finally{await db.end()}
