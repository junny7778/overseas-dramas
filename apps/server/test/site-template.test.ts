import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveAppearance,validateAppearance,visibleModules,instance,switchTemplate,siteTemplates,themeWarnings,activeSiteConfig} from '@drama/contracts';
import {validateSiteAppearance} from '../src/modules/identity/configuration.js';
import {bootstrapForSite} from '../src/modules/identity/index.js';
test('legacy layouts preserve combined ranking, order, aliases and explicit empty pages',()=>{const config={homeSections:['dramas','new','banner','must','addHint'],myEntries:[]};const result=resolveAppearance(config);assert.deepEqual(result.layouts.home.map(item=>item.type),['all','rank','banner','collect']);assert.deepEqual(result.layouts.my,[]);assert.equal(result.templateId,'classic');assert.equal(config.homeSections[0],'dramas');});
test('instances preserve independent ranks and visibility, migrating welfare to floating',()=>{const appearance=resolveAppearance({});appearance.layouts.home=[instance('new'),{...instance('hot'),enabled:false},instance('must'),instance('welfare',0,'content')];const config={appearance};assert.deepEqual(visibleModules(config,'home').map(item=>item.type),['new','must','welfare']);assert.equal(visibleModules(config,'home').at(-1)?.region,'floating');assert.equal(validateAppearance(appearance).layouts.home.length,4);});
test('server rejects unknown templates, incompatible schema, duplicate modules and illegal region',()=>{const appearance=resolveAppearance({});for(const candidate of [{...appearance,templateId:'missing'},{...appearance,schemaVersion:999},{...appearance,layouts:{...appearance.layouts,home:[instance('banner',0,'floating')]}},{...appearance,layouts:{...appearance.layouts,home:[instance('banner'),instance('banner',1)]}},{...appearance,layouts:{...appearance.layouts,home:[instance('unknown')]}}])assert.throws(()=>validateSiteAppearance({appearance:candidate}));});
test('template switch restores saved layout and never mutates business settings or source',()=>{const appearance=resolveAppearance({homeSections:[]});const config={appearance,requirePhone:true,payChannel:'wxpay_miniapp',productIds:['original'],templateConfigurations:{classic:appearance}};const result=switchTemplate(config,'classic');assert.deepEqual(result.config.appearance.layouts.home,[]);assert.equal(result.config.payChannel,'wxpay_miniapp');assert.deepEqual(result.config.productIds,['original']);result.config.appearance.layouts.home.push(instance('banner'));assert.deepEqual(config.appearance.layouts.home,[]);});
test('two sites have independent defaults and runtime uses selected template instances',()=>{const first=resolveAppearance({}),second=resolveAppearance({});first.layouts.home.reverse();assert.notDeepEqual(first.layouts.home,second.layouts.home);const site={id:'1',agentId:'1',domain:'test.local',appId:'wx-test',config:{appearance:first},brandName:'Test',logoUrl:'',version:1};const bootstrap=bootstrapForSite(site);assert.deepEqual(bootstrap.appearance?.layouts.home,first.layouts.home);assert.equal(siteTemplates[0]?.defaultLayouts.home[0]?.type,'banner');});
test('theme invalid syntax is rejected and unreadable surfaces are reported',()=>{assert.throws(()=>validateSiteAppearance({theme:{card:'url(x)'}}));assert.ok(themeWarnings({text:'#ffffff',card:'#ffffff'}).length);assert.throws(()=>validateSiteAppearance({appearance:resolveAppearance({}),theme:{text:'#ffffff',card:'#ffffff'}}));assert.deepEqual(themeWarnings({}),[]);});
test('production only publishes capabilities registered for that AppID',()=>{const previous=process.env.NODE_ENV,manifest=process.env.SITE_CLIENT_CAPABILITIES;try{process.env.NODE_ENV='production';process.env.SITE_CLIENT_CAPABILITIES=JSON.stringify({'wx-one':['classic:1']});const config={appearance:resolveAppearance({})};assert.doesNotThrow(()=>validateSiteAppearance(config,'wx-one'));assert.throws(()=>validateSiteAppearance(config,'wx-two'));assert.throws(()=>validateSiteAppearance({...config,appearance:{...config.appearance,schemaVersion:2}},'wx-one'));}finally{if(previous===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=previous;if(manifest===undefined)delete process.env.SITE_CLIENT_CAPABILITIES;else process.env.SITE_CLIENT_CAPABILITIES=manifest;}});

test('a later code-registered template reuses validation and switch workflow, preserving old configuration',()=>{const classic=siteTemplates[0]!;siteTemplates.push({...classic,id:'test-template',name:'Test only',capability:'test-template:1',modules:classic.modules.filter(item=>item.type!=='banner'),defaultLayouts:{...classic.defaultLayouts,home:classic.defaultLayouts.home.filter(item=>item.type!=='banner')}});try{const config={appearance:resolveAppearance({}),requirePhone:true};const changed=switchTemplate(config,'test-template');assert.ok(changed.incompatible.includes('banner'));assert.equal(changed.config.requirePhone,true);assert.equal(changed.config.templateConfigurations.classic?.templateId,'classic');}finally{siteTemplates.pop();}});

test('retired subscription layouts remain readable while collection and welfare survive',()=>{
 const legacy=resolveAppearance({});legacy.layouts.my.push(instance('subscribe'));
 const original=structuredClone(legacy);
 const result=resolveAppearance({appearance:legacy});assert.ok(!result.layouts.my.some(item=>item.type==='subscribe'));
 assert.ok(result.layouts.my.some(item=>item.type==='collect'));assert.ok(result.layouts.my.some(item=>item.type==='welfare'));
 assert.deepEqual(legacy,original);assert.ok(!siteTemplates[0]?.modules.some(item=>item.type==='subscribe'));
});


test('retired banner and combined ranking titles are stripped while other module titles remain',()=>{
 const appearance=resolveAppearance({});
 appearance.layouts.home=[{...instance('banner'),settings:{title:'旧轮播标题'}},{...instance('rank'),settings:{title:'旧组合榜单标题'}},{...instance('all'),settings:{title:'精选剧目'}}];
 const original=structuredClone(appearance);
 const config={appearance};const validated=validateSiteAppearance(config);
 assert.deepEqual(validated.layouts.home.map(item=>item.settings),[{},{},{title:'精选剧目'}]);
 assert.deepEqual(activeSiteConfig(config).appearance,validated);
 assert.deepEqual(appearance,original);
 const bootstrap=bootstrapForSite({id:'1',agentId:'1',domain:'test.local',appId:'wx-test',config:{appearance:original},brandName:'Test',logoUrl:'',version:1});
 assert.deepEqual(bootstrap.appearance?.layouts.home.map(item=>item.settings),[{},{},{title:'精选剧目'}]);
 assert.ok(!siteTemplates[0]?.modules.find(item=>item.type==='rank')?.fields.includes('title'));
 assert.ok(siteTemplates[0]?.modules.find(item=>item.type==='all')?.fields.includes('title'));
});


test('welfare is fixed to floating on both pages, including legacy saved configuration',()=>{
 const appearance=resolveAppearance({});
 appearance.layouts.home=[{...instance('welfare',0,'content'),settings:{title:'领福利'},enabled:false}];
 appearance.layouts.my=[{...instance('welfare',1,'content'),settings:{title:'领取K币'}}];
 const original=structuredClone(appearance);
 const resolved=validateSiteAppearance({appearance});
 assert.equal(resolved.layouts.home[0]?.region,'floating');
 assert.equal(resolved.layouts.home[0]?.enabled,false);
 assert.equal(resolved.layouts.home[0]?.settings.title,'领福利');
 assert.equal(resolved.layouts.my[0]?.region,'floating');
 assert.deepEqual(activeSiteConfig({appearance}).appearance,resolved);
 assert.deepEqual(appearance,original);
 assert.equal(instance('welfare').region,'floating');
 assert.deepEqual(siteTemplates[0]?.modules.find(item=>item.type==='welfare')?.regions,['floating']);
 const bootstrap=bootstrapForSite({id:'1',agentId:'1',domain:'test.local',appId:'wx-test',config:{appearance:original},brandName:'Test',logoUrl:'',version:1});
 assert.equal(bootstrap.appearance?.layouts.home[0]?.region,'floating');
 assert.equal(bootstrap.appearance?.layouts.my[0]?.region,'floating');
});

test('my orders defaults follow required ordering and preserve disabled/custom layouts',()=>{
 const expected=['member','recharge','follow','history','order-check','transactions','agreements','support','auto','collect','settings'];
 assert.deepEqual(resolveAppearance({}).layouts.my.filter(i=>i.region==='content').map(i=>i.type),expected);
 const custom=resolveAppearance({myEntries:['settings','history','support']});assert.deepEqual(custom.layouts.my.map(i=>i.type),['settings','history','order-check','support']);
 const orders=custom.layouts.my.find(i=>i.type==='order-check')!;orders.enabled=false;orders.settings.title='自定义订单';
 assert.deepEqual(resolveAppearance({appearance:custom}).layouts.my,custom.layouts.my);
 const removed={...custom,layouts:{...custom.layouts,my:custom.layouts.my.filter(i=>i.type!=='order-check')}};
 assert.ok(!resolveAppearance({appearance:removed,myOrdersLayoutVersion:1}).layouts.my.some(i=>i.type==='order-check'));
});
