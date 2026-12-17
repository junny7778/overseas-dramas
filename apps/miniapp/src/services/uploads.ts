import {isSitePreview} from './site-preview';

import {client} from './api';
export async function uploadImage(path:string):Promise<string>{if(isSitePreview())throw new Error('预览不能上传文件');
 const data=await new Promise<ArrayBuffer>((resolve,reject)=>{
 // #ifdef H5
 fetch(path).then(r=>r.arrayBuffer()).then(resolve,reject);return;
 // #endif
 // #ifndef H5
 uni.getFileSystemManager().readFile({filePath:path,success:r=>typeof r.data==='string'?reject(new Error('无法读取图片')):resolve(r.data),fail:reject});
 // #endif
 });
 if(data.byteLength>5*1024*1024)throw new Error('请选择5MB以内的图片');
 const bytes=new Uint8Array(data);const png=bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71;const webp=bytes[0]===82&&bytes[1]===73&&bytes[2]===70&&bytes[8]===87;const jpeg=bytes[0]===255&&bytes[1]===216;
 if(!png&&!webp&&!jpeg)throw new Error('请选择PNG、JPEG或WebP图片');
 const extension=png?'png':webp?'webp':'jpg';const contentType=png?'image/png':webp?'image/webp':'image/jpeg';
 const prepared=await client.call('prepareUpload',{body:{filename:`image-${Date.now()}.${extension}`,contentType,size:data.byteLength}});
 await new Promise<void>((resolve,reject)=>uni.request({url:prepared.uploadUrl,method:'PUT',data,header:{'Content-Type':contentType},success:r=>r.statusCode>=200&&r.statusCode<300?resolve():reject(new Error('图片上传失败，请重试')),fail:reject}));
 return prepared.fileUrl;
}
