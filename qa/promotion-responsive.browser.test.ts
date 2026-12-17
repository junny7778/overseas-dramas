import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium,expect} from '@playwright/test';
import {renderPromotionPage,type PromotionPageInput} from '../apps/server/src/modules/identity/promotion-page.js';
import {chromePath} from './runtime.mjs';
const fixture:PromotionPageInput={title:'页面标题',backgroundType:'image',backgroundUrl:'https://media.test/image.svg',posterUrl:'https://media.test/image.svg',buttonText:'继续观看',code:'test',revision:1,face:'A',visitId:'test',nonce:'test'};
test('H5 width-fit media, scrolling without extra blank space, fallback and shared preview',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'promotion-layout-'));
 const browser=await chromium.launch({headless:true,executablePath:chromePath(chromium)});
 try{
 const videoFile=join(dir,'portrait.mp4');execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c=blue:s=180x640:d=1','-c:v','libx264','-pix_fmt','yuv420p',videoFile]);
 const page=await browser.newPage();let dimensions=[900,3200];
 await page.route('https://media.test/image.svg*',r=>r.fulfill({contentType:'image/svg+xml',body:`<svg xmlns="http://www.w3.org/2000/svg" width="${dimensions[0]}" height="${dimensions[1]}"><rect width="100%" height="100%" fill="blue"/></svg>`}));
 await page.route('https://media.test/video.mp4',r=>r.fulfill({contentType:'video/mp4',body:readFileSync(videoFile)}));
 for(const viewport of [{width:375,height:812},{width:390,height:844},{width:430,height:932}]){
  await page.setViewportSize(viewport);
  for(const size of [[900,3200],[1600,900],[viewport.width,viewport.height]]){
   dimensions=size;await page.goto('about:blank');await page.setContent(renderPromotionPage({...fixture,backgroundUrl:fixture.backgroundUrl+'?size='+size.join('x')}));await page.locator('img').evaluate(async(el:HTMLImageElement)=>{await el.decode();});
   const box=await page.locator('img').boundingBox();assert.ok(box);assert.equal(box.width,viewport.width);assert.ok(Math.abs(box.height-viewport.width*size[1]/size[0])<1);
   await page.evaluate(()=>scrollTo(0,document.documentElement.scrollHeight));
   const height=await page.evaluate(()=>document.documentElement.scrollHeight);assert.ok(Math.abs(height-Math.max(viewport.height,box.height))<=1);if(box.height>viewport.height){const bottom=await page.locator('img').boundingBox();assert.ok(bottom);assert.ok(Math.abs(bottom.y+bottom.height-viewport.height)<=1);}
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),viewport.width);
   await expect(page.locator('.actions')).toHaveCSS('background-color','rgba(0, 0, 0, 0)');if(size[0]>size[1]){await page.evaluate(()=>scrollTo(0,0));const centered=await page.locator('img').boundingBox();assert.ok(centered);assert.ok(Math.abs(centered.y-(viewport.height-centered.height)/2)<1);}
  }
 }
 await page.emulateMedia({reducedMotion:'reduce'});await page.goto('about:blank');await page.setContent(renderPromotionPage({...fixture,backgroundType:'video',backgroundUrl:'https://media.test/video.mp4'}));
 await page.waitForFunction(()=>document.querySelector('video')!.videoHeight===640);
 const play=page.getByRole('button',{name:'播放背景视频'});await expect(play).toBeVisible();await expect(play).toHaveText('');await expect(play).toHaveCSS('border-radius','50%');await expect(play).toHaveCSS('width','64px');await play.click();await expect(play).toBeHidden();await page.waitForFunction(()=>!document.querySelector('video')!.paused);const vb=await page.locator('video').boundingBox();assert.ok(vb);assert.ok(Math.abs(vb.height-vb.width*640/180)<1);
 await page.locator('video').evaluate(el=>el.dispatchEvent(new Event('error')));await expect(page.locator('#video-fallback')).toBeVisible();await expect(page.locator('video')).toBeHidden();
 await page.goto('http://127.0.0.1:5174');await page.evaluate('window.__name = (fn) => fn');
 await page.evaluate(async()=>{
  // @ts-ignore Vite serves these modules to the browser.
  const {createApp,h}=await import('/node_modules/.vite/deps/vue.js');
  // @ts-ignore Vite component import.
  const {default:Preview}=await import('/src/components/PromotionPreview.vue');
  document.body.innerHTML='<div id="test"></div>';createApp({render:()=>h(Preview,{title:'预览标题',backgroundType:'image',backgroundUrl:'https://media.test/image.svg',buttonText:'继续观看',face:'A'})}).mount('#test');
 });
 const preview=page.frameLocator('iframe');assert.equal(await preview.locator('title').textContent(),'预览标题');await preview.locator('#open').click();assert.equal(await preview.locator('#status').innerText(),'');await expect(page.getByText('仅预览，不跳转、不计入访问统计。',{exact:true})).toHaveCount(0);for(const ratio of ['9/16','9/19.5','9/20']){await page.getByRole('button',{name:ratio.replace('/',':'),exact:true}).click();await expect(page.getByRole('button',{name:ratio.replace('/',':'),exact:true})).toHaveAttribute('aria-pressed','true');await expect(page.locator('.screen-options .is-selected')).toHaveCount(1);await expect.poll(async()=>{const box=await page.locator('iframe').boundingBox();return box?Math.abs(box.width/box.height-9/Number(ratio.split('/')[1])):1;}).toBeLessThan(.001);const frame=await page.locator('iframe').boundingBox();assert.ok(frame);assert.ok(Math.abs(frame.width/frame.height-9/Number(ratio.split('/')[1]))<.001);const viewport=await preview.locator('html').evaluate(()=>({width:innerWidth,height:innerHeight}));assert.ok(Math.abs(viewport.width/viewport.height-9/Number(ratio.split('/')[1]))<.001);console.log('Preview ratio',ratio,'frame',frame.width,frame.height,'inner viewport',viewport);}await expect(preview.locator('#open')).toHaveCSS('font-size','16px');await expect(preview.locator('#open')).toHaveCSS('font-weight','500');assert.equal(await preview.locator('.background').evaluate(el=>getComputedStyle(el).position),'static');
 }finally{await browser.close();rmSync(dir,{recursive:true,force:true});}
});
