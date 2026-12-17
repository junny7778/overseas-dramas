import {z} from 'zod';
if(process.env.NODE_ENV==='production'||process.env.DEV_ADAPTERS!=='true')throw new Error('只允许显式开发环境发布fixture');
const base=process.env.LOCAL_API_BASE||'http://127.0.0.1:3000';
const response=await fetch(base+'/admin/v1/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:process.env.ADMIN_PASSWORD})});
const result=z.object({token:z.string()}).parse(await response.json());
for(const site of ['1','2']){
 const headers={Authorization:`Bearer ${result.token}`,'Content-Type':'application/json'};
 const preview=await fetch(`${base}/admin/v1/sites/${site}/preview`,{headers});if(!preview.ok)throw new Error(`读取站点${site}预览失败`);
 const snapshot=z.object({version:z.number()}).parse(await preview.json());
 const published=await fetch(`${base}/admin/v1/sites/${site}/publish`,{method:'POST',headers,body:JSON.stringify({version:snapshot.version})});
 if(!published.ok)throw new Error(`站点${site}发布失败: ${await published.text()}`);console.log(`Development site ${site} published version ${snapshot.version}`);
}
