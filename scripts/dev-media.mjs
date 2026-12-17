import {createServer} from 'node:http';
import {createReadStream,existsSync,statSync} from 'node:fs';
import {createHmac,timingSafeEqual} from 'node:crypto';
import {resolve,extname} from 'node:path';
const root=resolve('dev-assets'),port=Number(process.env.MEDIA_PORT||8785),secret=process.env.CDN_SIGNING_KEY;
if(process.env.NODE_ENV==='production'||process.env.DEV_ADAPTERS!=='true'||!secret)throw new Error('开发媒体服务要求非生产环境、DEV_ADAPTERS=true和CDN_SIGNING_KEY');
const mime={'.png':'image/png','.mp4':'video/mp4','.jpg':'image/jpeg','.webp':'image/webp'};
createServer((req,res)=>{
 const url=new URL(req.url||'/',`http://127.0.0.1:${port}`);
 res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Access-Control-Allow-Headers','Range');res.setHeader('Access-Control-Expose-Headers','Content-Range,Content-Length');
 if(req.method==='OPTIONS'){res.writeHead(204).end();return;}
 if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405).end();return;}
 const path=resolve(root,'.'+url.pathname);
 if(!path.startsWith(root+'/')||!existsSync(path)||!statSync(path).isFile()){res.writeHead(404).end();return;}
 if(extname(path)==='.mp4'){
  const expires=Number(url.searchParams.get('expires')),uid=url.searchParams.get('uid')||'',signature=url.searchParams.get('sign')||'';
  const expected=createHmac('sha256',secret).update(`${url.pathname}|${uid}|${expires}`).digest('hex');
  const actual=Buffer.from(signature),correct=Buffer.from(expected);
  if(!uid||!Number.isSafeInteger(expires)||expires<Date.now()/1000||actual.length!==correct.length||!timingSafeEqual(actual,correct)){res.writeHead(403).end('播放链接无效或已过期');return;}
 }
 const size=statSync(path).size;res.setHeader('Content-Type',mime[extname(path)]||'application/octet-stream');res.setHeader('Accept-Ranges','bytes');res.setHeader('Cache-Control','private, max-age=60');
 const range=req.headers.range;
 if(range){const match=/^bytes=(\d+)-(\d*)$/.exec(range);const start=match?Number(match[1]):NaN,end=match&&match[2]?Number(match[2]):size-1;
  if(!Number.isSafeInteger(start)||start<0||start>=size||!Number.isSafeInteger(end)||end<start||end>=size){res.writeHead(416,{'Content-Range':`bytes */${size}`}).end();return;}
  res.writeHead(206,{'Content-Range':`bytes ${start}-${end}/${size}`,'Content-Length':end-start+1});if(req.method==='HEAD')res.end();else createReadStream(path,{start,end}).pipe(res);
 }else{res.writeHead(200,{'Content-Length':size});if(req.method==='HEAD')res.end();else createReadStream(path).pipe(res);}
}).listen(port,process.env.MEDIA_HOST||'127.0.0.1',()=>process.stdout.write(`Local signed media http://${process.env.MEDIA_HOST||'127.0.0.1'}:${port}\n`));
