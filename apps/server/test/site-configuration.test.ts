import test from 'node:test';
import assert from 'node:assert/strict';
import {activeSiteConfig,completeSiteConfiguration,themeDefaults} from '@drama/contracts';
const products=[{id:'1',kind:'coin' as const},{id:'2',kind:'member' as const}];
test('initial site configuration is complete, independent and has both product pages',()=>{
 const first=completeSiteConfiguration({productIds:['1','2']},products),second=completeSiteConfiguration({productIds:['1','2']},products);
 assert.deepEqual(first.productPages,{all:{order:['1','2'],defaultProductId:null},member:{order:['2'],defaultProductId:null}});
 for(const key of ['appearance','theme','copy','support','checkinRewards','tabIcons','requirePhone','shareQualifies','autoUnlockDefault','payChannel','defaultBTab'])assert.ok(key in first,key);
 assert.notEqual(first.theme,second.theme);assert.notEqual(first.appearance,second.appearance);
 assert.deepEqual(completeSiteConfiguration(first,products),first);
});
test('normalization preserves explicit choices, false, zero rewards, empty sales and page defaults',()=>{
 const input={productIds:[],requirePhone:false,shareQualifies:true,autoUnlockDefault:false,checkinRewards:[0,0,0,0,0,0,0],support:{hours:'',enterpriseQrUrl:null},copy:{paymentNotice:'自定义须知'},defaultBTab:'my',payChannel:'wxpay_miniapp'};
 const saved=structuredClone(input),result=completeSiteConfiguration(input,products);
 for(const [key,value]of Object.entries(input))assert.deepEqual(key==='support'||key==='copy'?{...value}:value,key==='support'||key==='copy'?Object.fromEntries(Object.keys(value).map(k=>[k,(result[key] as Record<string,unknown>)[k]])):result[key]);
 assert.deepEqual(input,saved);assert.deepEqual(result.productPages,{all:{order:[],defaultProductId:null},member:{order:[],defaultProductId:null}});
});
test('saved defaults stay fixed when the default template changes',()=>{
 const saved=completeSiteConfiguration({productIds:['1','2'],recommendedProductId:'2'},products);
 const old=themeDefaults.primary;
 try{Object.assign(themeDefaults,{primary:'#123456'});assert.equal((completeSiteConfiguration(saved,products).theme as Record<string,string>).primary,old);assert.equal((completeSiteConfiguration({},products).theme as Record<string,string>).primary,'#123456');}finally{Object.assign(themeDefaults,{primary:old});}
 assert.equal((activeSiteConfig(saved).copy as Record<string,string>).balanceTitle,'K币余额');
});
