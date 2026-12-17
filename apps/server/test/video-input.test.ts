import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runVideoTool,prepareLocalVideo} from '../src/modules/catalog/media.js';
import {Fault} from '../src/core.js';
test('actual ffprobe rejects a corrupt ftyp MP4 as an input error, without leaking command paths',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'drama-corrupt-'));
 try{const file=join(directory,'corrupt.mp4'),bytes=Buffer.alloc(36);bytes.writeUInt32BE(24,0);bytes.write('ftyp',4);bytes.write('isom',8);bytes.write('isomiso2',16);await writeFile(file,bytes);
 await assert.rejects(runVideoTool(process.env.FFPROBE_PATH??'ffprobe',['-v','error','-show_format','-show_streams','-of','json',file]),error=>error instanceof Fault&&error.status===400&&error.code==='INVALID_VIDEO'&&!error.message.includes(directory));
 }finally{await rm(directory,{recursive:true,force:true});}
});
test('missing processing tool and timed out process remain service failures',async()=>{
 await assert.rejects(runVideoTool('/definitely-absent-drama-ffprobe',[]),error=>error instanceof Fault&&error.status===503&&error.code==='MEDIA_TOOL_UNAVAILABLE');
 await assert.rejects(runVideoTool(process.execPath,['-e','setTimeout(()=>{},10000)'],20),error=>error instanceof Fault&&error.status===503&&error.code==='MEDIA_PROCESSING_UNAVAILABLE');
});
test('an unknown child process failure is not mislabeled as invalid user media',async()=>{
 await assert.rejects(runVideoTool(process.execPath,['-e','process.exit(9)']),error=>error instanceof Error&&!(error instanceof Fault));
});

test('five accepted containers produce playable H264 MP4 with real duration; unsupported and disguised audio are rejected',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'drama-formats-'));
 try{
  for(const extension of ['mp4','mov','wmv','mkv','m4v']){
   const source=join(directory,'EP01.'+extension),output=join(directory,extension+'-playback.mp4');
   const codec=extension==='wmv'?'wmv2':'libx264';
   await runVideoTool(process.env.FFMPEG_PATH??'ffmpeg',['-y','-f','lavfi','-i','color=c=red:s=96x160:r=10','-t','1','-c:v',codec,...(extension==='m4v'?['-f','mp4']:[]),source]);
   assert.equal(await prepareLocalVideo(source,output,'EP01.'+extension.toUpperCase()),1);
   const result=JSON.parse((await runVideoTool(process.env.FFPROBE_PATH??'ffprobe',['-v','error','-show_format','-show_streams','-of','json',output])).stdout);
   assert.equal(result.streams[0].codec_name,'h264');assert.match(result.format.format_name,/mp4/);
  }
  await assert.rejects(prepareLocalVideo('unused','unused','EP01.avi'));
  const audio=join(directory,'audio.mp4');await runVideoTool(process.env.FFMPEG_PATH??'ffmpeg',['-y','-f','lavfi','-i','sine=frequency=440','-t','1','-c:a','aac',audio]);
  await assert.rejects(prepareLocalVideo(audio,join(directory,'bad.mp4'),'audio.mp4'),error=>error instanceof Fault&&error.code==='INVALID_VIDEO');
 }finally{await rm(directory,{recursive:true,force:true});}
});
