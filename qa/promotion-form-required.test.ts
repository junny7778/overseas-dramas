import test from 'node:test';import assert from 'node:assert/strict';import {canCreatePromotion} from '../apps/admin-web/src/services/promotion-form.js';
const face={title:'页面',backgroundType:'image',backgroundUrl:'https://cdn.test/a.png',posterUrl:'',buttonText:'继续观看',targetType:'miniapp',targetUrl:null,dramaId:null};
const base={name:'投放',site_id:'1',channel_id:'2',type:'miniapp',status:'active',expires_at:null};
test('creation requires base fields and valid limited expiry',()=>{
 assert.equal(canCreatePromotion(base),true);for(const key of ['name','site_id','channel_id','status'])assert.equal(canCreatePromotion({...base,[key]:''}),false,key);
 assert.equal(canCreatePromotion({...base,name:'  '}),false);for(const expires_at of ['','invalid'])assert.equal(canCreatePromotion({...base,expires_at}),false);assert.equal(canCreatePromotion({...base,expires_at:'2030-01-01T12:00:00+08:00'}),true);
});
test('both H5 faces and conditional video/image-button/URL fields gate creation',()=>{
 const h5={...base,type:'h5',h5_config:{A:face,B:face}};assert.equal(canCreatePromotion(h5),true);assert.equal(canCreatePromotion({...h5,h5_config:null}),false);
 for(const side of ['A','B'])for(const change of [{title:''},{backgroundUrl:''},{buttonText:''},{buttonText:'一二三四五六七八九十字'},{backgroundType:'video',posterUrl:''},{buttonStyle:'image',buttonImageUrl:''},{targetType:'url',targetUrl:''},{targetType:'url',targetUrl:'http://example.com'}])assert.equal(canCreatePromotion({...h5,h5_config:{...h5.h5_config,[side]:{...face,...change}}}),false,side+JSON.stringify(change));
 assert.equal(canCreatePromotion({...h5,h5_config:{A:{...face,backgroundType:'video',posterUrl:'https://cdn.test/poster.png'},B:{...face,buttonStyle:'image',buttonImageUrl:'https://cdn.test/button.png',targetType:'url',targetUrl:'https://example.com'}}}),true);
});
