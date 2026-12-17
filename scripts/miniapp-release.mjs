import {spawn} from 'node:child_process';
import {readFile,writeFile,mkdir,cp,access,rm,stat,readdir} from 'node:fs/promises';
import {resolve,dirname,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isIP} from 'node:net';
import {verifyReleaseSite} from './miniapp-site-preflight.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const mode=process.argv[2]||'prepare';
if(!['prepare','preview','upload'].includes(mode)||process.argv.length>3)throw new Error('Usage: miniapp-release.mjs prepare|preview|upload');
const appId=process.env.MP_APP_ID;
const version=process.env.MP_VERSION||'1.0.0';
const inputBase=process.env.VITE_API_BASE_URL;
if(!appId||appId.length!==18||!/^wx[0-9a-f]{16}$/.test(appId))throw new Error('MP_APP_ID must match wx followed by 16 lowercase hexadecimal characters');
if(!inputBase)throw new Error('VITE_API_BASE_URL is required');
let url;
try{url=new URL(inputBase)}catch{throw new Error('VITE_API_BASE_URL must be an absolute HTTPS URL')}
const host=url.hostname.toLowerCase().replace(/\.$/,'');
const ipHost=host.replace(/^\[|\]$/g,'');
if(url.protocol!=='https:'||isIP(ipHost)||host==='localhost'||/\.(localhost|local|lan|internal)$/.test(host)||!host.includes('.')||url.username||url.password||url.search||url.hash)throw new Error('Release API must use a public HTTPS domain without credentials, query or fragment');
const apiBase=`${url.origin}${url.pathname.replace(/\/+$/,'')}`;
if(version!==version.trim()||!/^\d+\.\d+\.\d+(?:[-.][\w.-]+)?$/.test(version))throw new Error('MP_VERSION must be a version number');
const robot=Number(process.env.MP_CI_ROBOT||1);
if(!Number.isInteger(robot)||robot<1||robot>30)throw new Error('MP_CI_ROBOT must be 1–30');
const privateKey=process.env.MP_PRIVATE_KEY_PATH?resolve(process.env.MP_PRIVATE_KEY_PATH):undefined;
if(mode!=='prepare'){
 if(!privateKey)throw new Error('MP_PRIVATE_KEY_PATH is required');
 await access(privateKey);
 if(!(await stat(privateKey)).isFile())throw new Error('MP_PRIVATE_KEY_PATH must be a file');
}
async function command(args,env=process.env){await new Promise((resolve,reject)=>{
 const child=spawn('pnpm',args,{cwd:root,env,stdio:'inherit'});
 child.on('error',reject);
 child.on('exit',code=>code===0?resolve():reject(new Error(`Command failed (${code})`)));
});}
async function sourceFiles(dir){const result=[];for(const entry of await readdir(dir,{withFileTypes:true})){const file=resolve(dir,entry.name);if(entry.isDirectory())result.push(...await sourceFiles(file));else if(/\.(js|wxml)$/.test(entry.name))result.push(file);}return result;}

const siteValidation=mode==='prepare'?{status:'offline_prepare_only',wechatUploadPermission:'not_verified'}:await verifyReleaseSite({apiBase,appId});
await command(['--filter','@drama/miniapp','build:mp-weixin'],{...process.env,NODE_ENV:'production',VITE_API_BASE_URL:apiBase,VITE_DEV_IDENTITY:''});
await command(['--filter','@drama/miniapp','check:package']);
const built=resolve(root,'apps/miniapp/dist/build/mp-weixin');
const apiCode=await readFile(resolve(built,'services/api.js'),'utf8');
if(!apiCode.includes(apiBase))throw new Error('Built API base does not match release configuration');
for(const file of await sourceFiles(built)){
 if(/VITE_DEV_IDENTITY|开发验收手机号|开发适配器绑定|["'`]dev:/.test(await readFile(file,'utf8')))throw new Error(`Development identity code found in ${relative(built,file)}`);
}
const target=resolve(root,'release',appId);
await rm(target,{recursive:true,force:true});
await mkdir(target,{recursive:true});
await cp(built,target,{recursive:true});
const file=resolve(target,'project.config.json');
const config=JSON.parse(await readFile(file,'utf8'));
config.appid=appId;
config.projectname=`drama-${appId}`;
config.setting={...config.setting,urlCheck:true,minified:true};
await writeFile(file,JSON.stringify(config,null,2)+'\n');
await writeFile(resolve(target,'release-info.json'),JSON.stringify({appId,version,apiBase,apiOrigin:url.origin,siteValidation,preparedAt:new Date().toISOString()},null,2)+'\n');
console.log(`Prepared ${target}`);
if(mode!=='prepare'){
 const args=['dlx','miniprogram-ci@2.1.31',mode,'--pp',target,'--pkp',privateKey,'--appid',appId,'--uv',version,'-r',String(robot),'--use-project-config','true'];
 if(mode==='preview')args.push('--qrcode-format','image','--qrcode-output-dest',resolve(root,'release',`${appId}-preview.jpg`));
 await command(args);
}
