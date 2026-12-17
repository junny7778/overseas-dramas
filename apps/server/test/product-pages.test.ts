import test from 'node:test';
import assert from 'node:assert/strict';
import {productPageSettings,resolveProductPages,validateProductPages,ProductPagesSchema,type SaleProduct,type ProductPages} from '@drama/contracts';
import {resolveProductSelection} from '../src/platform/product-selection.js';
const products:SaleProduct[]=[{id:'1',kind:'coin'},{id:'2',kind:'member'},{id:'3',kind:'member'},{id:'4',kind:'coin'}];
const pages:ProductPages={all:{order:['3','4','1','2'],defaultProductId:'4'},member:{order:['2','3'],defaultProductId:'3'}};
test('legacy order and default migrate independently for each page',()=>{
 assert.deepEqual(resolveProductPages(products,null,'3'),{all:{order:['1','2','3','4'],defaultProductId:'3'},member:{order:['2','3'],defaultProductId:'3'}});
 assert.equal(resolveProductPages(products,null,'1').member.defaultProductId,'2');
});
test('page order and default are independent; new items append and removed items disappear',()=>{
 assert.deepEqual(resolveProductPages(products,pages,null),pages);
 const changed=productPageSettings([...products.filter(p=>p.id!=='4'),{id:'5',kind:'member'}],pages,null);
 assert.deepEqual(changed.all,{order:['3','1','2','5'],defaultProductId:null});
 assert.deepEqual(changed.member,{order:['2','3','5'],defaultProductId:'3'});
 assert.equal(resolveProductPages(products.filter(p=>p.id!=='4'),pages,null).all.defaultProductId,'3');
});
test('explicit cleared default does not revive legacy recommendation; empty pages have no selection',()=>{
 assert.equal(resolveProductPages(products,{...pages,all:{order:['1','2','3','4'],defaultProductId:null}},'3').all.defaultProductId,'1');
 assert.deepEqual(resolveProductPages([],pages,'3'),{all:{order:[],defaultProductId:null},member:{order:[],defaultProductId:null}});
});
test('channel override intersects site catalog and inheritance retains both page settings',()=>{
 assert.deepEqual(resolveProductSelection({productIds:['1','2','3'],productPages:pages},null,null).pages,pages);
 const channel=resolveProductSelection({productIds:['1','2']},['4','2'],pages);
 assert.deepEqual(channel.ids,['2']);assert.deepEqual(channel.pages,pages);
});
test('reject duplicate IDs, out-of-pool selection and coin defaults in member page',()=>{
 assert.equal(ProductPagesSchema.safeParse({...pages,all:{order:['1','1'],defaultProductId:null}}).success,false);
 assert.throws(()=>validateProductPages(products,{...pages,member:{order:['2'],defaultProductId:'1'}}));
 assert.throws(()=>validateProductPages(products,{...pages,all:{order:['9'],defaultProductId:null}}));
});
