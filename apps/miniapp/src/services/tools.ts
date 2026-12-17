export const tools=[
 {id:'dedupe',title:'重复行整理',desc:'去除重复行，保留首条',category:'文本工具',icon:'toolDedupe'},
 {id:'links',title:'提取链接',desc:'从文本中提取网址',category:'文本工具',icon:'toolLinks'},
 {id:'url',title:'URL编码转换',desc:'链接参数编码与解码',category:'格式转换',icon:'toolUrl'},
 {id:'base64',title:'Base64编码转换',desc:'文本与Base64互转',category:'格式转换',icon:'toolBase64'},
 {id:'uuid',title:'UUID生成',desc:'一键生成唯一标识',category:'随机生成',icon:'toolUuid'},
 {id:'hex',title:'HEX转RGB',desc:'颜色值格式转换',category:'颜色工具',icon:'toolHex'},
] as const;
export function runTool(id:string,input:string,decode=false):string {
 if(id!=='uuid'&&!input.trim()) throw new Error('请先输入内容');
 switch(id){
 case 'dedupe':return [...new Set(input.split(/\r?\n/).map(x=>x.trim()))].join('\n');
 case 'links':return [...new Set(input.match(/https?:\/\/[^\s<>"'，。；）)]+/gi)||[])].join('\n');
 case 'url':return decode?decodeURIComponent(input):encodeURIComponent(input);
 case 'base64':{
  if(decode){
   if(!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(input.trim()))throw new Error('Base64格式不正确');
   const bytes=new Uint8Array(uni.base64ToArrayBuffer(input.trim()));
   return decodeURIComponent(Array.from(bytes,b=>'%'+b.toString(16).padStart(2,'0')).join(''));
  }
  const bytes=Uint8Array.from(encodeURIComponent(input).replace(/%([0-9A-F]{2})/g,(_,hex:string)=>String.fromCharCode(parseInt(hex,16))),c=>c.charCodeAt(0));
  return uni.arrayBufferToBase64(bytes.buffer);
 }
 case 'uuid': return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.floor(Math.random()*16);return (c==='x'?r:(r&3)|8).toString(16)});
 case 'hex':{let h=input.trim().replace(/^#/,'');if(!/^(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(h))throw new Error('请输入3位或6位HEX颜色');if(h.length===3)h=h.split('').map(c=>c+c).join('');return `rgb(${parseInt(h.slice(0,2),16)}, ${parseInt(h.slice(2,4),16)}, ${parseInt(h.slice(4,6),16)})`;}
 default:throw new Error('工具不存在');
 }
}
