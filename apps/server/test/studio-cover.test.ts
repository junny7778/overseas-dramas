import test from 'node:test';
import assert from 'node:assert/strict';
import {StudioCreate,StudioUpdate,StudioDrama} from '../src/platform/studio-contract.js';
test('studio writes require a cover while legacy empty-cover responses remain readable',()=>{
 const base={idempotencyKey:'cover-required-test',title:'测试短剧'};
 for(const coverUrl of [undefined,'','   ','not-a-url','file:///tmp/cover.png','data:image/png;base64,abc']){
  assert.equal(StudioCreate.safeParse({...base,...(coverUrl===undefined?{}:{coverUrl})}).success,false,`create ${String(coverUrl)}`);
  if(coverUrl!==undefined)assert.equal(StudioUpdate.safeParse({expectedVersion:1,coverUrl}).success,false,`update ${coverUrl}`);
 }
 assert.equal(StudioCreate.safeParse({...base,coverUrl:'https://example.test/cover.png'}).success,true);
 assert.equal(StudioUpdate.safeParse({expectedVersion:1,title:'改标题'}).success,true);
 assert.equal(StudioDrama.safeParse({id:'1',title:'旧草稿',intro:'',coverUrl:'',tags:[],actors:[],totalEpisodes:1,freeEpisodes:0,unitPriceCoin:10,memberAllowed:true,completed:true,licenseUntil:null,filingNo:'',status:'draft',version:1}).success,true);
});
