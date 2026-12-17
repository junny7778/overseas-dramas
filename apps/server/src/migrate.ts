import { readFile, readdir } from 'node:fs/promises';
import { configuration, resources, closeResources, exec, one } from './core.js';
import {backfillSiteConfigurations} from './site-configuration-backfill.js';
const ctx=resources(configuration());
const migrationDb=await ctx.db.getConnection();
try { await exec(migrationDb,'CREATE TABLE IF NOT EXISTS schema_migration(name VARCHAR(190) PRIMARY KEY,applied_at DATETIME(3) DEFAULT CURRENT_TIMESTAMP(3))');const root=new URL('../migrations/',import.meta.url);for(const name of (await readdir(root)).filter(n=>n.endsWith('.sql')).sort()){if(await one(migrationDb,'SELECT name FROM schema_migration WHERE name=?',[name]))continue;const text=await readFile(new URL(name,root),'utf8');for(const statement of text.split(';').map(x=>x.trim()).filter(Boolean))await exec(migrationDb,statement);await exec(migrationDb,'INSERT INTO schema_migration(name) VALUES(?)',[name]);process.stdout.write(`Applied ${name}\n`);}
 await migrationDb.beginTransaction();try{const count=await backfillSiteConfigurations(migrationDb);await migrationDb.commit();process.stdout.write(`Completed configuration for ${count} sites\n`);}catch(error){await migrationDb.rollback();throw error;}
 await ctx.clickhouse.command({query:'CREATE TABLE IF NOT EXISTS events (event_id String, person_id String, site_id String, agent_id String, name String, at DateTime64(3, \'UTC\'), properties String) ENGINE=MergeTree ORDER BY (site_id,toDate(at),name,person_id) TTL at + INTERVAL 90 DAY'});
 await ctx.clickhouse.command({query:'CREATE TABLE IF NOT EXISTS entry_logs (id String, person_id String, site_id String, agent_id String, at DateTime64(3, \'UTC\'), face String, reason String, raw String) ENGINE=MergeTree ORDER BY (site_id,toDate(at),person_id) TTL at + INTERVAL 90 DAY'});
} finally {migrationDb.release();await closeResources(ctx);}
