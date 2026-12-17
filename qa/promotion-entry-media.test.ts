import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {promotionRange,validatePromotionMedia} from '../apps/server/src/modules/identity/promotion-media.js';
test('Range full, partial, suffix, invalid',()=>{assert.equal(promotionRange(undefined,100),null);assert.deepEqual(promotionRange('bytes=2-5',100),{start:2,end:5});assert.deepEqual(promotionRange('bytes=-10',100),{start:90,end:99});assert.equal(promotionRange('bytes=100-',100)?.start,-1);assert.equal(promotionRange('bytes=0-1,4-5',100)?.start,-1)});
test('real media decode and forged type rejection',async()=>{const dir=await mkdtemp(tmpdir()+'/promotion-media-');try{for(const [ext,type,args] of [['png','image/png',[]],['mp4','video/mp4',['-c:v','libx264','-pix_fmt','yuv420p']]] as const){const path=dir+'/test.'+ext;execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c=blue:s=64x64:d=1',...(ext==='png'?['-frames:v','1']:[]),...args,path]);const data=await readFile(path);await validatePromotionMedia(data,type,path);await assert.rejects(validatePromotionMedia(data,'image/jpeg',path));}await assert.rejects(validatePromotionMedia(Buffer.from('invalid'),'video/mp4',dir+'/none'));}finally{await rm(dir,{recursive:true,force:true})}});
