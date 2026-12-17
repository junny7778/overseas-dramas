import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { choosePlayback, selectVodRenditions, prepareVodTemplates, transcodeTemplate, videoProfiles } from '../src/platform/video-quality.js';
import { vodApi } from '../src/platform/tencent-vod.js';
const definitions={'720p-h264':101,'720p-h265':102,'540p-h264':103,'540p-h265':104};
const renditions=videoProfiles.map((p,i)=>({Container:'mp4',Definition:101+i,Url:`https://vod.example/${p.quality}-${p.codec}.mp4`,Width:p.edge,Height:p.edge*2,Bitrate:p.kbps*1000+64000,VideoStreamSet:[{Codec:p.codec==='h264'?'h264':'hevc',Width:p.edge,Height:p.edge*2,Bitrate:p.kbps*1000}]}));
test('metadata selects four actual video streams, ignores overall audio bitrate and array order',()=>{
 const selected=selectVodRenditions([...renditions].reverse(),definitions);assert.equal(selected.length,4);assert.equal(selected[0]?.url,renditions[0]?.Url);
 const bad=structuredClone(renditions);bad[0]!.VideoStreamSet[0]!.Bitrate=1200001;assert.equal(selectVodRenditions(bad,definitions).length,3);
 const wrong=structuredClone(renditions);wrong[0]!.Width=1080;wrong[0]!.VideoStreamSet[0]!.Width=1080;assert.equal(selectVodRenditions(wrong,definitions).length,3);
 assert.deepEqual(selectVodRenditions(renditions,{}),[]);
});
test('quality/codec choose matching URL, truthful fallback and unclassified legacy',()=>{
 const selected=selectVodRenditions(renditions,definitions);const legacy={h264:'https://vod.example/old.mp4',h265:null};
 assert.equal(choosePlayback(selected,legacy,'540p','h265').url,renditions[3]?.Url);
 const fallback=choosePlayback(selected.filter(r=>r.codec==='h264'),legacy,'540p','h265');assert.equal(fallback.codec,'h264');assert.equal(fallback.quality,'540p');
 assert.equal(choosePlayback(selected.filter(r=>r.quality==='720p'),legacy,'540p','h264').quality,'720p');
 assert.equal(choosePlayback(null,legacy,'540p','h264').quality,null);assert.deepEqual(choosePlayback(null,legacy,'540p','h264').availableQualities,[]);
});
test('template payload respects Tencent kbps and portrait adaptive short edge; prepare is idempotent',async()=>{
 const templates:Record<string,unknown>[]=[];let procedure:Record<string,unknown>|undefined;let mutations=0;
 const api=async(action:string,payload:Record<string,unknown>={})=>{
  if(action==='DescribeTranscodeTemplates')return {TranscodeTemplateSet:templates};
  if(action==='CreateTranscodeTemplate'){mutations++;const Definition=100+mutations;templates.push({...payload,Definition});return {Definition};}
  if(action==='DescribeProcedureTemplates')return {ProcedureTemplateSet:procedure?[procedure]:[]};
  if(action==='CreateProcedureTemplate'){mutations++;procedure=payload;return {};}
  throw new Error(action);
 };
 const first=await prepareVodTemplates(api);assert.equal(mutations,5);assert.deepEqual(await prepareVodTemplates(api),first);assert.equal(mutations,5);
 const h264=transcodeTemplate(videoProfiles[0]);assert.equal(h264.VideoTemplate.Bitrate,1200);assert.equal(h264.VideoTemplate.Height,720);assert.equal(h264.VideoTemplate.Width,0);assert.equal(h264.VideoTemplate.ResolutionAdaptive,'open');
 templates[0]!.Container='hls';await assert.rejects(prepareVodTemplates(api),/configuration differs/);
});
test('real TC3 client emits VOD action, version and temporary token through local HTTP protocol transport',async()=>{
 const previous={id:process.env.TENCENT_SECRET_ID,key:process.env.TENCENT_SECRET_KEY,app:process.env.VOD_SUB_APP_ID,token:process.env.TENCENT_TOKEN};
 process.env.TENCENT_SECRET_ID='fixture-id';process.env.TENCENT_SECRET_KEY='fixture-secret';process.env.VOD_SUB_APP_ID='123';process.env.TENCENT_TOKEN='fixture-token';
 const server=createServer((req,res)=>{let body='';req.on('data',chunk=>body+=chunk);req.on('end',()=>{assert.equal(req.headers['x-tc-action'],'DescribeTranscodeTemplates');assert.equal(req.headers['x-tc-version'],'2018-07-17');assert.equal(req.headers['x-tc-token'],'fixture-token');assert.match(String(req.headers.authorization),/^TC3-HMAC-SHA256 Credential=fixture-id\//);assert.equal(JSON.parse(body).SubAppId,123);res.setHeader('Content-Type','application/json');res.end(JSON.stringify({Response:{TranscodeTemplateSet:[],RequestId:'fixture'}}));});});
 await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));const address=server.address();assert.ok(address&&typeof address!=='string');
 try{const result=await vodApi('DescribeTranscodeTemplates',{},(_url,options)=>fetch(`http://127.0.0.1:${address.port}`,options));assert.deepEqual(result.TranscodeTemplateSet,[]);}finally{await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));for(const [key,value] of Object.entries({TENCENT_SECRET_ID:previous.id,TENCENT_SECRET_KEY:previous.key,VOD_SUB_APP_ID:previous.app,TENCENT_TOKEN:previous.token})){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
});
