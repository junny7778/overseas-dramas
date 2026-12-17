import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { miniappOperations } from '../../../packages/contracts/src/operations';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
function files(dir: string): string[] { return readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)]); }
const registered = files(join(root, 'apps/server/src')).filter(path => path.endsWith('.ts')).flatMap(path => [...readFileSync(path, 'utf8').matchAll(/app\.(get|post|put|patch|delete)\(['"](\/api\/v1[^'"]+)['"]/g)].map(match => `${match[1]?.toUpperCase()} ${match[2]?.replace(/:(\w+)/g, '{$1}')}`));
const mapped = Object.values(miniappOperations).map(operation => `${operation.method} ${operation.path}`);
const missing = registered.filter(route => !mapped.includes(route));
const extra = mapped.filter(route => !registered.includes(route));
const core: { paths: Record<string, Record<string, object>> } = JSON.parse(readFileSync(join(root, 'packages/contracts/openapi/core.json'), 'utf8'));
const coreCount = Object.values(core.paths).reduce((count, path) => count + Object.keys(path).length, 0);
const evidence = { note: 'Static literal miniapp JSON routes only; runtime route discovery still required for dynamic/admin/provider endpoints.', registered: registered.length, mapped: mapped.length, coreCount, missing, extra, operations: mapped };
writeFileSync(join(root, 'apps/miniapp/evidence/contract-coverage.json'), JSON.stringify(evidence, null, 2) + '\n');
console.log(JSON.stringify({ registered: registered.length, mapped: mapped.length, coreCount, missing, extra }));
if (missing.length || extra.length) process.exitCode = 1;
