// Tencent COS imageMogr2: https://cloud.tencent.com/document/product/436/113295
export function coverImageUrl(source:string,cssWidth:number,origins:readonly string[]):string{
 if(!Number.isFinite(cssWidth)||cssWidth<=0||cssWidth>800)return source;
 try{const url=new URL(source);if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash)return source;
 const allowed=origins.some(value=>{try{const origin=new URL(value);return origin.protocol==='https:'&&!origin.username&&!origin.password&&origin.pathname==='/'&&!origin.search&&!origin.hash&&origin.origin===url.origin;}catch{return false;}});
 if(!allowed)return source;return `${url.href}?imageMogr2/thumbnail/${Math.ceil(cssWidth*2)}x/format/webp`;
 }catch{return source;}
}
