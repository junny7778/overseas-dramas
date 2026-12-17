import test from 'node:test';
import assert from 'node:assert/strict';
import {promotionMaterialState} from '../src/platform/promotion-material-state.js';
const face={title:'页面',backgroundType:'image',backgroundUrl:'https://example.com/bg.png',posterUrl:'',buttonText:'继续',targetType:'url',targetUrl:'https://example.com',dramaId:null};
test('H5 current face ignores irrelevant legacy WeChat errors and restores them for miniapp face',()=>{
 const link={type:'h5',current_face:'A',h5_config:{A:face,B:{...face,targetType:'miniapp',targetUrl:null}}};
 const failed={error:'本站微信服务未配置',url_link:null,expires_at:null};
 assert.deepEqual(promotionMaterialState(link,failed),{opensMiniapp:false,materialStatus:'ready',error:null,urlLink:null,urlLinkExpiresAt:null});
 assert.equal(promotionMaterialState({...link,current_face:'B'},failed).materialStatus,'failed');
 assert.equal(promotionMaterialState({...link,current_face:'B'},failed).error,'本站微信服务未配置');
});
test('miniapp materials retain missing, ready, expired and failed states',()=>{
 const link={type:'miniapp'};
 assert.equal(promotionMaterialState(link,undefined).materialStatus,'missing');
 const ready={url_link:'https://wxaurl.cn/test',expires_at:new Date(Date.now()+60000),error:null};
 assert.equal(promotionMaterialState(link,ready).materialStatus,'ready');
 assert.equal(promotionMaterialState(link,{...ready,expires_at:new Date(0)}).materialStatus,'expired');
 assert.equal(promotionMaterialState(link,{...ready,error:'生成失败'}).materialStatus,'failed');
});
