import{z}from'zod';
import{EPISODE_VIDEO_SUFFIX}from'@drama/contracts';
const State=z.discriminatedUnion('kind',[
 z.object({kind:z.literal('queued'),uploadId:z.string().nullable()}),
 z.object({kind:z.literal('uploading'),uploadId:z.string().nullable(),progress:z.number().min(0).max(100)}),
 z.object({kind:z.literal('processing'),uploadId:z.string()}),
 z.object({kind:z.literal('ready'),uploadId:z.string()}),
 z.object({kind:z.literal('failed'),uploadId:z.string().nullable(),message:z.string()}),
 z.object({kind:z.literal('superseded'),uploadId:z.string(),message:z.string()})
]);
export const QueueRowSchema=z.object({key:z.string(),name:z.string(),size:z.number().nonnegative(),lastModified:z.number().nonnegative(),episodeNo:z.number().int().min(0).max(10000),isFree:z.boolean().default(false),expectedEpisodeVersion:z.number().int().nonnegative().optional(),duration:z.number().nonnegative().nullable(),serverPoster:z.url().nullable().default(null),poster:z.string().regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/).max(131072).nullable().default(null),state:State});
export type QueueRow=z.infer<typeof QueueRowSchema>;
export const MAX_BATCH_FILES=20;
const LegacyNeedsFile=z.object({kind:z.literal('needs-file'),uploadId:z.string().nullable(),message:z.string()});
const Snapshot=z.object({version:z.literal(1),rows:z.array(QueueRowSchema.extend({state:z.union([State,LegacyNeedsFile])}))});
export function parseEpisodeNumber(name:string):number|null{
 const stem=name.replace(EPISODE_VIDEO_SUFFIX,'');
 const explicit=[...stem.matchAll(/(?:第\s*([\d一二三四五六七八九十百千两零〇]+)\s*[集话]|(?:^|[^a-z])ep(?:isode)?[\s._-]*(\d{1,4})(?=[\s._\-、]|$))/gi)].map(match=>match[1]||match[2]);
 const numeric=[...stem.matchAll(/(?:^|[\s._\-、])(\d{1,4})(?=[\s._\-、]|$)/g)].map(match=>match[1]).filter(raw=>Number(raw)<1900||Number(raw)>2099);
 const candidates=explicit.length?explicit:numeric;
 if(candidates.length!==1)return null;const raw=candidates[0];if(!raw)return null;
 let value=Number(raw);if(!Number.isFinite(value)){const digit:Record<string,number>={零:0,〇:0,一:1,二:2,两:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9};const units:Record<string,number>={十:10,百:100,千:1000};let total=0,current=0;for(const char of raw){const number=digit[char],unit=units[char];if(number!==undefined)current=number;else if(unit!==undefined){total+=(current||1)*unit;current=0;}else return null;}value=total+current;}
 return Number.isInteger(value)&&value>0&&value<=10000?value:null;
}
export function queueProblems(rows:QueueRow[],existingReady:number[]=[]):string[]{
 const issues:string[]=[];const counts=new Map<number,number>();for(const row of rows){if(!row.episodeNo)issues.push(`「${row.name}」尚未指定集号`);else counts.set(row.episodeNo,(counts.get(row.episodeNo)||0)+1);}
 for(const row of rows)if(existingReady.includes(row.episodeNo)&&!row.state.uploadId&&row.expectedEpisodeVersion===undefined)issues.push(`第${row.episodeNo}集已有服务器视频，工作台不会自动覆盖，请移除此项或调整未上传集号`);
 for(const [no,count]of counts)if(count>1)issues.push(`第${no}集重复选择了${count}个文件，请调整集号或移除重复文件`);

 return issues;
}
export function fileMatches(row:QueueRow,file:File):boolean{return row.name===file.name&&row.size===file.size&&row.lastModified===file.lastModified;}
export function restoreQueue(key:string):QueueRow[]{try{const raw=localStorage.getItem(key);if(!raw)return[];const parsed=Snapshot.safeParse(JSON.parse(raw));if(!parsed.success)return[];const restored:QueueRow[]=parsed.data.rows.flatMap(row=>row.state.uploadId?[{...row,state:{kind:'processing',uploadId:row.state.uploadId}}]:[]);saveQueue(key,restored);return restored;}catch{return[];}}
export function saveQueue(key:string,rows:QueueRow[]):boolean{try{localStorage.setItem(key,JSON.stringify({version:1,rows}));return true;}catch{return false;}}
export async function localVideoInfo(file:File):Promise<{duration:number|null,poster:string|null}>{
 const url=URL.createObjectURL(file),video=document.createElement('video');video.preload='auto';video.muted=true;video.playsInline=true;
 try{return await new Promise(resolve=>{let finished=false;const finish=(result:{duration:number|null,poster:string|null})=>{if(finished)return;finished=true;clearTimeout(timer);resolve(result);};const timer=setTimeout(()=>finish({duration:null,poster:null}),10000);video.onerror=()=>finish({duration:null,poster:null});video.onloadeddata=()=>{const duration=Number.isFinite(video.duration)?video.duration:null;try{const canvas=document.createElement('canvas');const scale=Math.min(1,96/(video.videoWidth||96),160/(video.videoHeight||160));canvas.width=Math.round(video.videoWidth*scale);canvas.height=Math.round(video.videoHeight*scale);const ctx=canvas.getContext('2d');if(!ctx||!canvas.width||!canvas.height)return finish({duration,poster:null});ctx.drawImage(video,0,0,canvas.width,canvas.height);finish({duration,poster:canvas.toDataURL('image/jpeg',.7)});}catch{finish({duration,poster:null});}};video.src=url;video.load();});}finally{video.pause();video.removeAttribute('src');video.load();URL.revokeObjectURL(url);}
}
