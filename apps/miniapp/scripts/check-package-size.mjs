import {readdir,stat} from 'node:fs/promises';
import {resolve,relative} from 'node:path';
const root=resolve('dist/build/mp-weixin');
const sizes={main:0,'pkg-player':0,'pkg-account':0,'pkg-tools':0};
async function walk(dir){for(const entry of await readdir(dir,{withFileTypes:true})){const path=resolve(dir,entry.name);if(entry.isDirectory())await walk(path);else {const group=relative(root,path).split('/')[0];sizes[group in sizes?group:'main']+=(await stat(path)).size}}}
await walk(root);
for(const [group,bytes] of Object.entries(sizes)){if(bytes>2*1024*1024)throw new Error(`${group} exceeds project 2MiB budget: ${bytes}`);console.log(`${group}: ${bytes} bytes (${(bytes/1024).toFixed(1)} KiB)`)}
