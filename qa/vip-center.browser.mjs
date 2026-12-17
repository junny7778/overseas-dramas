import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';
import {readFileSync,mkdirSync} from 'node:fs';
const browser=await chromium.launch({channel:'chrome',headless:true});
const evidence='qa/evidence/vip-center';mkdirSync(evidence,{recursive:true});
try{
 for(const width of [430,320]){
  const p=await browser.newPage({viewport:{width,height:930}});
  await p.goto('http://127.0.0.1:5175/#/pkg-account/vip/index');
  await p.locator('.vip-plans .plan-name').first().waitFor();
  const expected=[['.nav .title',18,600],['.member-user .heading',16,500],['.member-user .muted',12,400],['.member-pill',10,400],['.vip-hero-title',24,600],['.vip-hero-subtitle',14,400],['.vip-hero-tagline',12,400],['.plan-name',15,500],['.plan .money',24,600],['.plan .money uni-text',14,500],['.plan-days',18,400],['.plan .muted',12,400],['.plan-tag',10,400],['.membership-benefits-title',16,500],['.membership-benefits-title .muted',12,400],['.vip-benefits .row>uni-view>uni-view',14,500],['.vip-benefits .row>uni-view>uni-text',12,400],['.vip-notes .heading',14,500],['.vip-notes .vip-note',12,400],['.purchase-footer>.gold',16,500],['.purchase-footer .consent',12,400]];
  for(const [selector,size,weight]of expected){const actual=await p.locator(selector).first().evaluate(e=>[parseFloat(getComputedStyle(e).fontSize),Number(getComputedStyle(e).fontWeight)]);assert.deepEqual(actual,[size,weight],`${width}px ${selector}`);}
  assert.equal(await p.locator('.vip-word').count(),0);
  const profile=await p.evaluate(()=>{const box=s=>document.querySelector(s).getBoundingClientRect();const avatar=box('.member-user>uni-image'),name=box('.member-name-row .heading'),status=box('.member-pill');return{aligned:Math.abs(avatar.top-name.top)<1,statusRight:status.left>=name.right+7,statusSameLine:Math.abs(status.top-name.top)<1};});assert(profile.aligned&&profile.statusRight&&profile.statusSameLine,JSON.stringify(profile));
  const cardAsset=await p.request.get('http://127.0.0.1:5175/static/photos/vip-card-background.jpg');assert(cardAsset.ok());assert(Buffer.from(await cardAsset.body()).equals(readFileSync('apps/miniapp/src/static/photos/vip-card-background.jpg')));
  const heroHeight=await p.locator('.vip-hero').evaluate(e=>e.getBoundingClientRect().height);assert(heroHeight>=140&&heroHeight<=142);
  const before=await p.locator('.vip-plans .plan').evaluateAll(items=>items.map(e=>({x:e.getBoundingClientRect().x,y:e.getBoundingClientRect().y,width:e.getBoundingClientRect().width,height:e.getBoundingClientRect().height,border:getComputedStyle(e).borderTopWidth,background:getComputedStyle(e).backgroundColor})));assert(before.every(r=>r.height>=136&&r.height<=138&&['1px','2px'].includes(r.border)),JSON.stringify(before));
  assert.equal(await p.locator('.vip-plans .plan.selected').evaluate(e=>getComputedStyle(e).borderTopWidth),'1px');assert.equal(await p.locator('.plan-selected-mark').count(),1);
  const asset=await p.request.get('http://127.0.0.1:5175/static/icons/vip-crown.png');assert(asset.ok());assert(Buffer.from(await asset.body()).equals(readFileSync('apps/miniapp/src/static/icons/vip-crown.png')));
  const layout=await p.evaluate(()=>{const box=s=>document.querySelector(s).getBoundingClientRect();const title=box('.vip-hero-copy'),crown=box('.vip-hero .vip-crown'),hero=box('.vip-hero'),plans=getComputedStyle(document.querySelector('.vip-plans')).gridTemplateColumns;return{overflow:document.documentElement.scrollWidth>innerWidth,overlap:title.right>crown.left,crownInside:crown.right<=hero.right&&crown.bottom<=hero.bottom,columns:plans.split(' ').length,copyInside:title.bottom<=hero.bottom};});
  assert(!layout.overflow);assert(!layout.overlap);assert(layout.crownInside&&layout.copyInside);assert.equal(layout.columns,2);
  await p.locator('.vip-plans .plan').nth(1).click();assert(await p.locator('.vip-plans .plan').nth(1).evaluate(e=>e.classList.contains('selected')));
  const after=await p.locator('.vip-plans .plan').evaluateAll(items=>items.map(e=>({x:e.getBoundingClientRect().x,y:e.getBoundingClientRect().y,width:e.getBoundingClientRect().width,height:e.getBoundingClientRect().height})));assert.deepEqual(after,before.map(({background,border,...bounds})=>bounds),'Plan selection moved layout');assert.equal(await p.locator('.vip-plans .plan.selected').evaluate(e=>getComputedStyle(e).borderTopWidth),'1px');assert.equal(await p.locator('.plan-selected-mark').count(),1);assert.equal(await p.locator('.vip-plans .plan.selected').getAttribute('aria-pressed'),'true');
  const selectedBackground=await p.locator('.vip-plans .plan.selected').evaluate(e=>getComputedStyle(e).backgroundColor);const plainBackground=await p.locator('.vip-plans .plan:not(.selected)').first().evaluate(e=>getComputedStyle(e).backgroundColor);assert.notEqual(selectedBackground,plainBackground);
  const amount=(await p.locator('.vip-plans .plan.selected .money').innerText()).replace(/\s/g,'');assert((await p.locator('.purchase-footer>.gold').innerText()).includes(amount));
  await p.locator('.purchase-footer uni-checkbox').click();assert.equal(await p.locator('.purchase-footer .uni-checkbox-input svg').count(),0);await p.locator('.purchase-footer uni-checkbox').click();assert.equal(await p.locator('.purchase-footer .uni-checkbox-input svg').count(),1);
  await p.locator('.purchase-footer .action-consent').click();await p.locator('.sheet .agreement-content').waitFor();await p.getByText('返回购买',{exact:true}).click();assert.equal(await p.locator('.sheet .agreement-content').count(),0);
  await p.screenshot({path:`${evidence}/vip-${width}.png`,fullPage:false});
  await p.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));await p.waitForTimeout(150);assert(await p.evaluate(()=>document.querySelector('.vip-notes').getBoundingClientRect().bottom<=document.querySelector('.purchase-footer').getBoundingClientRect().top),'Notes obscured by footer');
  console.log('PASS VIP typography, integrated asset, two-column layout, plan selection, consent and agreement',width);await p.close();
 }
 assert(!readFileSync('apps/miniapp/src/theme.css','utf8').includes('.vip-word'));
 console.log('PASS legacy VIP overlay styles removed');
 const active=await browser.newPage({viewport:{width:320,height:930}});
 await active.route('**/api/v1/me',async route=>{const response=await route.fetch();const me=await response.json();await route.fulfill({response,json:{...me,memberUntil:'2030-12-31T00:00:00.000Z'}})});
 await active.goto('http://127.0.0.1:5175/#/pkg-account/vip/index');await active.getByText('尊享会员权益',{exact:true}).waitFor();assert((await active.locator('.member-pill').innerText()).includes('2030-12-31'));assert(await active.evaluate(()=>document.querySelector('.vip-hero-copy').getBoundingClientRect().right<=document.querySelector('.vip-crown').getBoundingClientRect().left));
 await active.screenshot({path:`${evidence}/vip-active-320.png`,fullPage:false});console.log('PASS active membership status at 320px via read-response fixture');await active.close();
}finally{await browser.close()}
