import {readFileSync} from 'node:fs';
import {parseEnv} from 'node:util';
import {spawnSync} from 'node:child_process';
const env=parseEnv(readFileSync('.env.example','utf8'));const fixture=readFileSync('qa/rbac-harness.ts','utf8').match(/mysql:\/\/[^']+\/mysql/)[0];const url=new URL(fixture);url.port='23306';url.pathname='/mysql';
const result=spawnSync('pnpm',process.argv.slice(2),{stdio:'inherit',env:{...process.env,RBAC_QA_ADMIN_URL:url.toString(),STUDIO_DB_TEST:'true',TRADE_QA_OUT:'qa/evidence/trade-fixes-2026-10-26/independent/browser'}});process.exitCode=result.status??1;
