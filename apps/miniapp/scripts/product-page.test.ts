import test from 'node:test';
import assert from 'node:assert/strict';
import {purchasePage} from '../src/services/product-page';
import type {SaleProduct,ProductPages} from '@drama/contracts';
const products:SaleProduct[]=[{id:'1',kind:'coin'},{id:'2',kind:'member'},{id:'3',kind:'member'},{id:'4',kind:'coin'}];
const pages:ProductPages={all:{order:['3','4','1','2'],defaultProductId:'4'},member:{order:['2','3'],defaultProductId:'3'}};
test('client renders page order, respects configured default, ignores marketing tag for selection',()=>{
 const items=products.map(p=>({...p,title:p.id,priceFen:100,coinBase:10,coinBonus:0,memberDays:30,firstCharge:false,tag:p.id==='2'?'推荐':null}));
 assert.deepEqual(purchasePage(items,pages,'all').items.map(p=>p.id),pages.all.order);
 assert.equal(purchasePage(items,pages,'all').selectedId,'4');
 assert.deepEqual(purchasePage(items,pages,'member').items.map(p=>p.id),['2','3']);
 assert.equal(purchasePage(items,pages,'member').selectedId,'3');
 assert.equal(purchasePage(items,undefined,'all').selectedId,'1');
});
