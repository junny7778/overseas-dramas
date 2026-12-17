import{chromePath,qaURL}from'./runtime.mjs';
import {chromium} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const out=path.join(path.dirname(fileURLToPath(import.meta.url)),'evidence','admin');
await mkdir(out,{recursive:true});
const base=process.env.QA_ADMIN_URL||qaURL('http://127.0.0.1:5174');
const browser=await chromium.launch({executablePath:chromePath(chromium),headless:true});
const results=[],pageErrors=[],apiCalls=[];
async function run(name,fn){try{results.push({name,result:'PASS',detail:await fn()});}catch(error){results.push({name,result:'REJECT',error:error.message});}}
const context=await browser.newContext({viewport:{width:1365,height:900}});
const page=await context.newPage();
page.on('pageerror',error=>pageErrors.push(error.message));
page.on('request',request=>{if(request.url().includes('/admin/v1/'))apiCalls.push({method:request.method(),url:request.url()});});
await page.goto(base,{waitUntil:'networkidle'});
await run('ADMIN-LOGIN-01 initial login rendered without runtime errors',async()=>{
 await page.getByRole('heading',{name:'墨柒短剧运营管理'}).waitFor();if(pageErrors.length)throw new Error(JSON.stringify(pageErrors));return {heading:await page.locator('h1').innerText(),runtimeErrors:pageErrors};
});
for(const width of [1365,375])await run(`ADMIN-LOGIN-LAYOUT-${width}`,async()=>{
 await page.setViewportSize({width,height:900});await page.screenshot({path:path.join(out,`login-${width}.png`),fullPage:true});
 const geometry=await page.evaluate(()=>{const card=document.querySelector('.login-card').getBoundingClientRect();return{viewport:innerWidth,documentWidth:document.documentElement.scrollWidth,left:card.left,right:card.right,width:card.width};});
 if(geometry.documentWidth>width+1||geometry.left<0||geometry.right>width+1)throw new Error(`login overflows viewport: ${JSON.stringify(geometry)}`);return geometry;
});
await run('ADMIN-LOGIN-02 empty credentials blocked before network',async()=>{
 const count=apiCalls.length;await page.getByRole('button',{name:'登录',exact:true}).click();await page.waitForTimeout(500);await page.screenshot({path:path.join(out,'login-empty.png'),fullPage:true});
 if(apiCalls.length!==count)throw new Error('Empty username/password submitted to backend instead of required-field validation');
 const errors=await page.locator('.el-form-item__error,.el-alert').allTextContents();if(!errors.some(text=>/请输入|请填写|必填|不能为空/.test(text)))throw new Error(`No actionable required-field error: ${JSON.stringify(errors)}`);return {messages:errors};
});
await run('ADMIN-LOGIN-03 backend failure retains login and shows error',async()=>{
 await page.getByPlaceholder('请输入运营账号').fill(`qa-invalid-${Date.now()}`);await page.locator('input[type="password"]').fill('qa-invalid-password');
 const responsePromise=page.waitForResponse(response=>response.url().includes('/admin/v1/auth/login'),{timeout:10000});await page.getByRole('button',{name:'登录',exact:true}).click();const response=await responsePromise;
 await page.locator('.el-alert').waitFor();const message=await page.locator('.el-alert').innerText();await page.screenshot({path:path.join(out,'login-error.png'),fullPage:true});
 if(response.status()<400)throw new Error(`Invalid credentials unexpectedly accepted HTTP ${response.status()}`);if(!message.trim())throw new Error('Failure rendered no message');if(/json|unexpected|Response|Failed to execute/i.test(message))throw new Error(`Unusable implementation exception shown to user: ${message}`);
 if(!await page.getByRole('button',{name:'登录',exact:true}).isEnabled())throw new Error('Login button stayed disabled after failure');if(await page.locator('.workspace').count())throw new Error('Failed login opened admin workspace');return {status:response.status(),message};
});
results.push({name:'ADMIN-LOGIN-JS',result:pageErrors.length?'REJECT':'PASS',runtimeErrors:pageErrors});
const report={at:new Date().toISOString(),baseUrl:base,scope:'Real browser login and layout only; no mocked authentication. Authenticated CRUD/RBAC blocked until backend is ready.',results};
await writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2));await browser.close();console.log(JSON.stringify(report,null,2));if(results.some(result=>result.result==='REJECT'))process.exitCode=1;
