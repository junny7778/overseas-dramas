import {createServer,request} from 'node:http';
import {networkInterfaces} from 'node:os';
import {spawn} from 'node:child_process';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

// Local-only bridge: the backend keeps its normal site and Referer validation.
const root=fileURLToPath(new URL('../',import.meta.url));
const manifest=JSON.parse(await readFile(resolve(root,'apps/miniapp/src/manifest.json'),'utf8'));
const projectAppId=manifest['mp-weixin']?.appid||'touristappid';
const lan=process.argv.includes('--lan');
const addresses=Object.values(networkInterfaces()).flat().filter(x=>x.family==='IPv4'&&!x.internal&&/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(x.address)).map(x=>x.address);
const host=lan?(process.env.MINIAPP_LAN_HOST||(addresses.length===1?addresses[0]:'')):'127.0.0.1';
if(!host|| (lan&&!addresses.includes(host)))throw Error('Set MINIAPP_LAN_HOST to a local private IPv4 address');
if(lan&&projectAppId==='touristappid')throw Error('LAN development requires a configured AppID');
const upstream=new URL(process.env.TOURIST_API_URL||'http://127.0.0.1:3000');
if(upstream.protocol!=='http:'||!['127.0.0.1','localhost'].includes(upstream.hostname))throw Error('Tourist API must be local HTTP');
const site=process.env.TOURIST_SITE_DOMAIN||'localhost';
const appId=process.env.TOURIST_SITE_APP_ID||'wx-development-site-a';
if(!/^[a-z0-9.-]+$/.test(site)||!/^[\w-]+$/.test(appId))throw Error('Invalid development site');
const port=Number(process.env.TOURIST_PROXY_PORT||5176);
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid tourist proxy port');
const identity=process.env.TOURIST_IDENTITY||'tourist-local';
if(!/^[a-zA-Z0-9_-]{1,80}$/.test(identity))throw Error('Invalid tourist identity');
const output=resolve(root,'apps/miniapp/dist/dev/mp-weixin');
await mkdir(output,{recursive:true});
await writeFile(resolve(output,'project.private.config.json'),JSON.stringify({projectname:'短剧本地开发',setting:{urlCheck:false}},null,2));
const proxy=createServer((incoming,response)=>{
 if(!incoming.url?.startsWith('/api/')){response.writeHead(404).end();return;}
 const forwarded=request({hostname:upstream.hostname,port:upstream.port,method:incoming.method,path:incoming.url,headers:{...incoming.headers,'accept-encoding':'identity',host:site,referer:`https://servicewechat.com/${appId}/dev/page-frame.html`}},result=>{
  if(lan&&String(result.headers['content-type']).includes('application/json')){
   const chunks=[];result.on('data',chunk=>chunks.push(chunk));result.on('end',()=>{const body=Buffer.from(Buffer.concat(chunks).toString().replace(/http:\/\/(?:127\.0\.0\.1|localhost):8785(?=[/" ])/g,`http://${host}:8785`));const headers={...result.headers,'content-length':body.length};delete headers['transfer-encoding'];response.writeHead(result.statusCode||502,headers);response.end(body)});
  }else{response.writeHead(result.statusCode||502,result.headers);result.pipe(response)}
 });
 forwarded.on('error',()=>{if(!response.headersSent)response.writeHead(502,{'content-type':'application/json'});response.end(JSON.stringify({code:'LOCAL_API_UNAVAILABLE',message:'本地 API 未启动'}))});
 forwarded.setTimeout(15000,()=>forwarded.destroy(new Error('Local API timed out')));
 incoming.on('aborted',()=>forwarded.destroy());incoming.pipe(forwarded);
});
await new Promise((ok,no)=>{proxy.once('error',no);proxy.listen(port,host,ok)});
const child=spawn('pnpm',['--filter','@drama/miniapp','exec','uni','-p','mp-weixin'],{cwd:root,stdio:'inherit',env:{...process.env,NODE_ENV:'development',VITE_API_BASE_URL:`http://${host}:${port}`,VITE_TOURIST_MODE:'true',VITE_TOURIST_NAMESPACE:JSON.stringify([site,appId,identity]),VITE_DEV_IDENTITY:identity}});
let updating=false;
const timer=setInterval(async()=>{if(updating)return;updating=true;try{const path=resolve(output,'project.config.json');const config=JSON.parse(await readFile(path,'utf8'));if(config.appid!==projectAppId||config.setting?.urlCheck!==false){config.appid=projectAppId;config.setting={...config.setting,urlCheck:false};await writeFile(path,JSON.stringify(config,null,2));}}catch(error){if(error.code!=='ENOENT')console.error(error.message)}finally{updating=false}},500);
function stop(){clearInterval(timer);child.kill('SIGTERM');proxy.close();}
process.on('SIGINT',stop);process.on('SIGTERM',stop);
child.on('error',error=>{console.error(error.message);stop();process.exitCode=1});
child.on('exit',code=>{clearInterval(timer);proxy.close();process.exitCode=code||0});
console.log(`本地模拟身份开发代理：http://${host}:${port}；导入目录：${output}`);
