import { z } from 'zod';
import { VideoRenditionSchema, type VideoQuality, type VideoCodec } from '@drama/contracts';
export const videoProfiles = [
 {quality:'720p',codec:'h264',edge:720,kbps:1200},
 {quality:'720p',codec:'h265',edge:720,kbps:800},
 {quality:'540p',codec:'h264',edge:540,kbps:900},
 {quality:'540p',codec:'h265',edge:540,kbps:600},
] as const;
export const profileKey=(quality:VideoQuality,codec:VideoCodec)=>`${quality}-${codec}`;
const record=z.record(z.string(),z.unknown());
export function selectVodRenditions(input:unknown, definitions:Record<string,number>){
 const candidates: z.infer<typeof VideoRenditionSchema>[]=[];
 for(const raw of z.array(record).parse(input)){
  if(raw.Container!=='mp4'||typeof raw.Definition!=='number'||raw.Definition===0)continue;
  for(const stream of z.array(record).parse(raw.VideoStreamSet??[])){
   const codec=stream.Codec==='h264'||stream.Codec==='avc'?'h264':stream.Codec==='h265'||stream.Codec==='hevc'?'h265':null;
   if(!codec)continue;
   const profile=videoProfiles.find(p=>p.codec===codec&&definitions[profileKey(p.quality,p.codec)]===raw.Definition);
   if(!profile)continue;
   const parsed=VideoRenditionSchema.safeParse({quality:profile.quality,codec,url:raw.Url,width:stream.Width??raw.Width,height:stream.Height??raw.Height,bitrate:stream.Bitrate,definition:raw.Definition});
   if(!parsed.success)continue;
   const value=parsed.data;
   if(Math.min(value.width,value.height)>profile.edge||value.bitrate>profile.kbps*1000)continue;
   candidates.push(value);
  }
 }
 return videoProfiles.flatMap(profile=>{
  const matches=candidates.filter(r=>r.quality===profile.quality&&r.codec===profile.codec).sort((a,b)=>Math.min(b.width,b.height)-Math.min(a.width,a.height)||b.bitrate-a.bitrate||a.url.localeCompare(b.url));
  return matches[0]?[matches[0]]:[];
 });
}
export function choosePlayback(input:unknown,legacy:{h264:string;h265:string|null},quality:VideoQuality,codec:VideoCodec){
 const renditions=z.array(z.unknown()).parse(typeof input==='string'?JSON.parse(input):input??[]).map(value=>VideoRenditionSchema.parse(value));
 const valid=renditions.filter(r=>{const p=videoProfiles.find(p=>p.quality===r.quality&&p.codec===r.codec);return p&&Math.min(r.width,r.height)<=p.edge&&r.bitrate<=p.kbps*1000;});
 const selected=valid.find(r=>r.quality===quality&&r.codec===codec)??valid.find(r=>r.quality===quality&&r.codec==='h264')??valid.find(r=>r.quality===quality)??valid.find(r=>r.codec===codec)??valid.find(r=>r.codec==='h264')??valid[0];
 const availableQualities=[...new Set(valid.map(r=>r.quality))];
 if(selected)return {...selected,availableQualities};
 const useHevc=codec==='h265'&&legacy.h265;
 return {url:useHevc?legacy.h265!:legacy.h264,codec:useHevc?'h265' as const:'h264' as const,quality:null,availableQualities};
}
export function transcodeTemplate(profile:typeof videoProfiles[number]){
 return {Name:`drama-${profileKey(profile.quality,profile.codec)}-v1`,Container:'mp4',RemoveVideo:0,RemoveAudio:0,VideoTemplate:{Codec:profile.codec==='h264'?'libx264':'libx265',Fps:0,Bitrate:profile.kbps,ResolutionAdaptive:'open',Width:0,Height:profile.edge,Mode:'CBR',...(profile.codec==='h265'?{CodecTag:'hvc1'}:{})},AudioTemplate:{Codec:'libfdk_aac',Bitrate:64,SampleRate:44100,AudioChannel:2}};
}
export type VodCall=(action:string,payload?:Record<string,unknown>)=>Promise<Record<string,unknown>>;
export async function prepareVodTemplates(api:VodCall,procedure='drama-quality-v1'){
 const all:Record<string,unknown>[]=[];
 for(let offset=0;;offset+=100){const result=await api('DescribeTranscodeTemplates',{Type:'Custom',Offset:offset,Limit:100});const page=z.array(record).parse(result.TranscodeTemplateSet??[]);all.push(...page);if(page.length<100)break;}
 const definitions:Record<string,number>={};
 for(const profile of videoProfiles){const spec=transcodeTemplate(profile);const matches=all.filter(t=>t.Name===spec.Name);if(matches.length>1)throw new Error(`Ambiguous template: ${spec.Name}`);const existing=matches[0];let definition:number;
  if(existing){const video=record.parse(existing.VideoTemplate),audio=record.parse(existing.AudioTemplate);if(existing.Container!=='mp4'||Object.entries(spec.VideoTemplate).some(([k,v])=>video[k]!==v)||Object.entries(spec.AudioTemplate).some(([k,v])=>audio[k]!==v))throw new Error(`Template configuration differs: ${spec.Name}`);definition=z.number().int().positive().parse(existing.Definition);}
  else definition=z.number().int().positive().parse((await api('CreateTranscodeTemplate',spec)).Definition);
  definitions[profileKey(profile.quality,profile.codec)]=definition;
 }
 const expected=Object.values(definitions).sort((a,b)=>a-b);
 const result=await api('DescribeProcedureTemplates',{Names:[procedure]});const existing=z.array(record).parse(result.ProcedureTemplateSet??[])[0];
 if(existing){const tasks=record.parse(existing.MediaProcessTask);const actual=z.array(z.object({Definition:z.number()})).parse(tasks.TranscodeTaskSet??[]).map(x=>x.Definition).sort((a,b)=>a-b);if(JSON.stringify(actual)!==JSON.stringify(expected))throw new Error('Existing procedure definitions differ');}
 else await api('CreateProcedureTemplate',{Name:procedure,MediaProcessTask:{TranscodeTaskSet:expected.map(Definition=>({Definition}))}});
 return {VOD_PROCEDURE:procedure,VOD_PROFILE_DEFINITIONS:JSON.stringify(definitions)};
}
