import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium,expect} from '@playwright/test';
import {PromotionPageSchema,PromotionH5WriteSchema} from '../packages/contracts/src/promotion.js';
import {renderPromotionPage} from '../packages/contracts/src/promotion-page.js';
import {mkdir,writeFile,unlink} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import type {Sql} from '../apps/server/src/core.js';
import {validateButtonImageData,validatePromotionButtonImage} from '../apps/server/src/modules/identity/promotion-media.js';
import {promotionMediaKeys} from '../apps/server/src/modules/identity/promotion-media-lifecycle.js';
import {chromePath} from './runtime.mjs';
const background='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="300"><rect width="900" height="300" fill="red"/></svg>');
const fixture={title:'测试',backgroundType:'image' as const,backgroundUrl:background,posterUrl:'',buttonText:'继续观看',code:'test',revision:1,face:'A' as const,visitId:'test',nonce:'test'};
test('button config accepts legacy pages and rejects missing image or invalid color',()=>{
 const page={...fixture,backgroundUrl:'https://cdn.test/a.png',targetType:'url',targetUrl:'https://example.com'};const {code,revision,face,visitId,nonce,...config}=page;
 assert.ok(PromotionPageSchema.safeParse(config).success);
 const ten={...config,buttonText:'一二三四五六七八九十'};assert.ok(PromotionH5WriteSchema.safeParse({A:ten,B:ten}).success);const eleven={...ten,buttonText:ten.buttonText+'字'};assert.equal(PromotionH5WriteSchema.safeParse({A:eleven,B:ten}).success,false);assert.ok(PromotionPageSchema.safeParse(eleven).success);

 assert.equal(PromotionPageSchema.safeParse({...config,buttonStyle:'image'}).success,false);
 assert.equal(PromotionPageSchema.safeParse({...config,buttonColor:'red;position:fixed'}).success,false);
 const key='promotion-'+'a'.repeat(64)+'.png';assert.deepEqual(promotionMediaKeys({B:{buttonImageUrl:'https://cdn.test/media/promotion-assets/'+key}}),[key]);
});
test('centered media, color, transparent image button and editor size validation',async()=>{
 const browser=await chromium.launch({headless:true,executablePath:chromePath(chromium)});
 try{
 const page=await browser.newPage({viewport:{width:390,height:844}});page.setDefaultTimeout(10000);page.setDefaultNavigationTimeout(10000);
 const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=654;c.height=104;const x=c.getContext('2d')!;x.fillStyle='blue';x.fillRect(10,10,634,84);return c.toDataURL();});
 const data=Buffer.from(png.split(',')[1]!,'base64');validateButtonImageData(data);const wrong=Buffer.from(data);wrong.writeUInt32BE(653,16);assert.throws(()=>validateButtonImageData(wrong),/654/);assert.throws(()=>validateButtonImageData(Buffer.from('not png')),/PNG/);
 const key='promotion-'+randomBytes(32).toString('hex')+'.png',file=new URL('../apps/server/var/site-logos/'+key,import.meta.url);
 const db={query:async(sql:string)=>sql.startsWith('UPDATE')?[{affectedRows:1}]:[[{content_type:'image/png',deleting_at:null}]]} as unknown as Sql;
 await mkdir(new URL('.',file),{recursive:true});try{await writeFile(file,data);await validatePromotionButtonImage(db,'https://cdn.test/media/promotion-assets/'+key);await writeFile(file,wrong);await assert.rejects(()=>validatePromotionButtonImage(db,'https://cdn.test/media/promotion-assets/'+key),/654/);await assert.rejects(()=>validatePromotionButtonImage(db,'https://other.test/button.png'),/请上传/);}finally{await unlink(file);}

 await page.setContent(renderPromotionPage({...fixture,buttonColor:'#1677ff',buttonTextColor:'#123456'},true));await page.locator('.background').evaluate(async(el:HTMLImageElement)=>el.decode());
 const media=await page.locator('.background').boundingBox(),footer=await page.locator('.actions').boundingBox();assert.ok(media&&footer);assert.ok(media.y>0);assert.ok(Math.abs(media.y-(844-media.height)/2)<2);await expect(page.locator('.actions')).toHaveCSS('background-color','rgba(0, 0, 0, 0)');
 await expect(page.locator('.actions')).toHaveCSS('padding-bottom','28px');await expect(page.locator('#open')).toHaveCSS('border-radius','999px');await expect(page.locator('#open')).toHaveCSS('font-size','16px');await expect(page.locator('#open')).toHaveCSS('font-weight','500');await expect(page.locator('#open')).toHaveCSS('background-color','rgb(22, 119, 255)');await expect(page.locator('#open')).toHaveCSS('color','rgb(18, 52, 86)');
 await page.goto('about:blank');await page.setContent(renderPromotionPage({...fixture,buttonStyle:'image',buttonImageUrl:png},true));
 const image=page.locator('#open img');await image.evaluate(async(el:HTMLImageElement)=>el.decode());const box=await image.boundingBox();assert.ok(box);assert.ok(Math.abs(box.width/box.height-327/52)<.01);await expect(page.locator('#open')).toHaveCSS('background-color','rgba(0, 0, 0, 0)');await page.getByRole('button',{name:'继续观看'}).click();await expect(image).toBeVisible();
 for(const width of [320,375,430]){
  await page.setViewportSize({width,height:844});
  const imageBox=await image.boundingBox();assert.ok(imageBox);assert.equal(imageBox.width,Math.min(327,width-48));assert.ok(Math.abs(imageBox.height-imageBox.width*52/327)<.1);assert.ok(Math.abs(imageBox.x-(width-imageBox.width)/2)<.1);
 }
 await page.goto('about:blank');await page.setContent(renderPromotionPage({...fixture,buttonColor:'#1677ff',buttonTextColor:'#123456'},true));
 for(const width of [320,375,430]){await page.setViewportSize({width,height:844});const defaultBox=await page.locator('#open').boundingBox();assert.ok(defaultBox);assert.equal(defaultBox.width,Math.min(327,width-48));assert.ok(Math.abs(defaultBox.height-defaultBox.width*52/327)<.1);}

 await page.goto('http://127.0.0.1:5174');await page.evaluate('window.__name=(fn)=>fn');let uploads=0;
 await page.route('**/admin/v1/promotion-media',r=>{uploads++;return r.fulfill({json:{fileUrl:'https://cdn.test/button.png'}});});
 await page.evaluate(async()=>{
  // @ts-ignore Vite modules
  const {createApp,h,reactive}=await import('/node_modules/.vite/deps/vue.js');
  // @ts-ignore Vite modules
  const {default:ElementPlus}=await import('/node_modules/.vite/deps/element-plus.js');
  // @ts-ignore Vite modules
  const {default:Editor}=await import('/src/components/PromotionEditor.vue');
  const model=reactive({type:'h5',site_id:'1',status:'active',current_face:'A'});document.body.innerHTML='<div id="test"></div>';createApp({render:()=>h(Editor,{model,existing:false,sites:[],channels:[],dramas:[]})}).use(ElementPlus).mount('#test');
 });
 const textInput=page.locator('.el-form-item').filter({has:page.locator('.el-form-item__label').filter({hasText:/^按钮文案$/})}).locator('input');await expect(textInput).toHaveAttribute('maxlength','10');await textInput.fill('');await textInput.pressSequentially('一二三四五六七八九十字');await expect(textInput).toHaveValue('一二三四五六七八九十');await textInput.fill('打开小程序继续观看');await page.locator('label.el-radio').filter({hasText:'上传图片'}).click();await expect(page.getByText('上传尺寸 654 × 104px，标准显示尺寸 327 × 52px；仅支持 PNG，可使用透明底，小屏幕等比缩小。')).toBeVisible();
 const invalid=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=100;c.height=100;return c.toDataURL();});
 await page.getByLabel('上传按钮图片',{exact:true}).setInputFiles({name:'wrong.png',mimeType:'image/png',buffer:Buffer.from(invalid.split(',')[1]!,'base64')});await expect(page.getByRole('alert').filter({hasText:'按钮图片必须为'})).toBeVisible();assert.equal(uploads,0);
 await page.getByLabel('上传按钮图片',{exact:true}).setInputFiles({name:'button.png',mimeType:'image/png',buffer:data});await expect(page.getByRole('button',{name:'删除按钮图片'})).toBeVisible();assert.equal(uploads,1);
 const preview=page.frameLocator('iframe');await expect(preview.locator('#open')).toHaveClass('image-button');await page.locator('label.el-radio').filter({hasText:'默认样式'}).click();await expect(preview.locator('#open')).not.toHaveClass('image-button');await expect(preview.locator('#open')).toHaveCSS('background-color','rgb(255, 90, 78)');await expect(preview.locator('#open')).toHaveCSS('color','rgb(255, 255, 255)');
 await expect(preview.locator('.actions')).toHaveClass('actions soft-overlay');await page.locator('label.el-radio').filter({hasText:/^无$/}).click();await expect(preview.locator('.actions')).toHaveClass('actions');await expect(preview.locator('#open')).toHaveClass('raised');assert.match(await preview.locator('#open').evaluate(el=>getComputedStyle(el).backgroundImage),/linear-gradient/);
 await page.locator('label.el-radio').filter({hasText:'简洁'}).click();await expect(preview.locator('#open')).toHaveClass('simple');await expect(preview.locator('#open')).toHaveCSS('background-image','none');
 await page.locator('label.el-radio').filter({hasText:'柔和渐变'}).click();await expect(preview.locator('.actions')).toHaveClass('actions soft-overlay');assert.match(await preview.locator('.actions').evaluate(el=>getComputedStyle(el).backgroundImage),/linear-gradient/);
 await page.locator('label.el-radio').filter({hasText:'立体轻渐变'}).click();await expect(preview.locator('#open')).toHaveClass('raised');
 const before=await preview.locator('#open').boundingBox();await preview.locator('#open').click();await expect(preview.locator('#open')).toHaveAttribute('aria-busy','true');await expect(preview.locator('#open')).toBeDisabled();await expect(preview.locator('#open')).toHaveText('正在打开…');const during=await preview.locator('#open').boundingBox();assert.ok(before&&during);assert.equal(during.width,before.width);assert.equal(during.height,before.height);await expect(preview.locator('#open')).toBeEnabled();await expect(preview.locator('#open')).toHaveText('打开小程序继续观看');

 }finally{await browser.close();}
});
