import mysql, {type RowDataPacket} from 'mysql2/promise';
if (!process.env.MYSQL_URL) throw new Error('Set MYSQL_URL to the business database to audit');
const db=await mysql.createConnection({uri:process.env.MYSQL_URL,supportBigNumbers:true,bigNumberStrings:true});
try {
 const [columns]=await db.query<RowDataPacket[]>("SELECT column_name FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='agreement' AND column_name='retired_at'");
 const current=columns.length?' AND retired_at IS NULL':'';
 const checks:Record<string,string>={
  minor:`SELECT COUNT(*) AS count FROM agreement WHERE kind='minor'${current}`,
  duplicates:`SELECT id,scope,kind FROM (SELECT id,COALESCE(site_id,0) AS scope,kind,ROW_NUMBER() OVER(PARTITION BY COALESCE(site_id,0),kind ORDER BY (status='active') DESC,created_at DESC,id DESC) AS rn FROM agreement WHERE kind<>'minor'${current}) ranked WHERE rn>1`,
  legacyConfig:"SELECT COUNT(*) AS count FROM site WHERE JSON_CONTAINS_PATH(config,'one','$.requirePaymentConfirmation','$.requireGuardianConfirmation','$.dailySpendLimitFen','$.monthlySpendLimitFen') OR JSON_CONTAINS_PATH(published_config,'one','$.requirePaymentConfirmation','$.requireGuardianConfirmation','$.dailySpendLimitFen','$.monthlySpendLimitFen')",
  historicalAcceptances:'SELECT COUNT(*) AS count FROM agreement_acceptance',
  historicalConfirmations:'SELECT COUNT(*) AS count FROM payment_confirmation',
 };
 const report:Record<string,unknown>={};
 for(const [name,sql] of Object.entries(checks)){const [rows]=await db.query(sql);report[name]=rows;}
 console.log(JSON.stringify(report,null,2));
} finally {await db.end();}
