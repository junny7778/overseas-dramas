import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
const dirs=['apps/server/src','apps/miniapp/src','apps/admin-web/src','packages/contracts/src'].filter(existsSync);
const result=spawnSync('pnpm',['exec','depcruise','--config','.dependency-cruiser.cjs','--output-type','err-long',...dirs],{stdio:'inherit'});
process.exit(result.status??1);
