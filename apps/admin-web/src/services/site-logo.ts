import {z} from 'zod';
import {request} from '../api';
export const logoRules={size:512,sourceBytes:2*1024*1024,outputBytes:300*1024};
export async function readLogo(file:File){
 if(!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('仅支持PNG、JPEG或WebP图片');
 if(file.size>logoRules.sourceBytes)throw Error('本地图片不能超过2MB');
 const url=URL.createObjectURL(file);
 try{
  const image=new Image();image.src=url;await image.decode();
  if(image.naturalWidth<512||image.naturalHeight<512)throw Error('图片宽、高均需至少512像素，请更换更清晰的图片');
  if(image.naturalWidth*image.naturalHeight>40000000)throw Error('图片像素过大，请选择较小的图片');
  return image;
 }finally{URL.revokeObjectURL(url)}
}
export function drawLogo(canvas:HTMLCanvasElement,image:HTMLImageElement,crop:{zoom:number;x:number;y:number}){
 canvas.width=512;canvas.height=512;const context=canvas.getContext('2d');if(!context)throw Error('浏览器不支持图片处理，请更换浏览器');
 const side=Math.min(image.naturalWidth,image.naturalHeight)/crop.zoom;
 context.clearRect(0,0,512,512);context.imageSmoothingEnabled=true;context.imageSmoothingQuality='high';
 context.drawImage(image,(image.naturalWidth-side)*crop.x/100,(image.naturalHeight-side)*crop.y/100,side,side,0,0,512,512);
}
export async function encodeLogo(canvas:HTMLCanvasElement){
 for(const quality of [.92,.85,.75,.65,.5,.35,.2]){
  const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(Error('图片处理失败，请重新选择图片')),'image/webp',quality));
  if(blob.size<=logoRules.outputBytes)return blob;
 }
 throw Error('图片压缩后仍超过300KB，请选择较简单的Logo图片');
}
export async function uploadLogo(blob:Blob,siteId?:string,purpose:'logo'|'image'='logo'){
 const content=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>{const value=reader.result;if(typeof value!=='string')reject(Error('图片读取失败'));else resolve(value.slice(value.indexOf(',')+1))};reader.onerror=()=>reject(Error('图片读取失败'));reader.readAsDataURL(blob)});
 const result=await request('POST',purpose==='logo'?'/site-logos':'/site-images',z.object({fileUrl:z.string()}),{contentType:blob.type,content,...(siteId?{siteId}:{})});return result.fileUrl;
}
