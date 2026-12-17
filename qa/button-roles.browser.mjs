import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';
const browser=await chromium.launch({channel:'chrome',headless:true});
const roles={main:[16,500],secondary:[14,500],entry:[14,500],text:[12,400],filter:[12,400],playback:[12,400],nav:[12,400],consent:[12,400],compact:[12,500]};
const counts={};
try{
 const p=await browser.newPage({viewport:{width:320,height:930}});p.setDefaultTimeout(6000);
 const base='http://127.0.0.1:5175/?promoLinkId=4001&devSite=localhost&devAppId=wx-development-site-a';
 async function check(name){const data=await p.evaluate(()=>[...document.querySelectorAll('uni-button[class*="action-"]')].map(e=>({class:e.className,text:e.textContent.trim(),size:parseFloat(getComputedStyle(e).fontSize),weight:Number(getComputedStyle(e).fontWeight)})));for(const d of data){const role=d.class.split(/\s+/).find(c=>c.startsWith('action-')).slice(7);const expected=[...roles[role]];if(['nav','filter'].includes(role)&&d.class.split(/\s+/).includes('active'))expected[1]=500;assert.deepEqual([d.size,d.weight],expected,`${name} ${d.text} ${role}`);counts[role]=(counts[role]||0)+1;}assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${name} horizontal overflow`);}
 async function open(name,url){await p.goto(url);await p.reload();await p.waitForTimeout(850);await check(name)}
 for(const tab of ['home','my','welfare','feed'])await open(tab,`${base}#/pages/index/index?tab=${tab}&returnHome=1`);
 for(const route of ['recharge','vip','feedback','support','settings','agreements','deletion','feedback-history','order-check','history','transactions','payment-result'])await open(route,`${base}#/pkg-account/${route}/index`);
 await open('my',`${base}#/pages/index/index?tab=my&returnHome=1`);await p.locator('.account-phone').click();await check('phone gate');
 await open('player',`${base}#/pkg-player/player/index?dramaId=1001&episodeId=1101`);
 for(const [name,selector]of [['episodes','.player-side uni-button:nth-child(3)'],['quality','.player-bottom .pill:nth-child(2)'],['speed','.player-bottom .pill:nth-child(3)'],['more','.player-side uni-button:last-child']]){await p.locator(selector).click();await check(name);await p.locator('.sheet .close').click();}
 await p.locator('.player-side uni-button:last-child').click();await p.getByText('充值与会员',{exact:true}).click();await p.locator('.sheet .product-card').first().waitFor();await check('payment panel');
 const nameStyle=await p.locator('.sheet .product-name').first().evaluate(e=>[getComputedStyle(e).fontSize,getComputedStyle(e).fontWeight]);assert.deepEqual(nameStyle,['16px','600'],'Product content should keep its own typography');
 for(const route of ['home','favorites','about','detail'])await open('tool-'+route,`${base}#/pkg-tools/${route}/index${route==='detail'?'?toolId=base64':''}`);
 console.log('PASS button role typography, content preservation and 320px layout',counts);
}finally{await browser.close()}
