import test from 'node:test';import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {createClientErrorReporter}=require('../apps/miniapp/src/services/client-errors.ts') as typeof import('../apps/miniapp/src/services/client-errors.ts');
test('one client exception has one telemetry path, throttles duplicates but allows later occurrences',async()=>{
 let now=0,flushes=0;const sent:Array<{name:string;properties:Record<string,string>}>=[];
 const report=createClientErrorReporter((name,properties)=>sent.push({name,properties}),async()=>{flushes++;},()=>now);
 const error={type:'runtime',message:'failure',page:'player',dramaId:'10'};
 await report(error);await report(error);assert.equal(sent.length,1);assert.equal(flushes,1);assert.equal(sent[0]!.name,'client_error');
 now=60000;await report(error);assert.equal(sent.length,2);assert.equal(sent[1]!.properties.dramaId,'10');
 await report({...error,message:'x'.repeat(3000)});assert.equal(sent[2]!.properties.message.length,2000);
});
test('persistent telemetry IDs survive retries, legacy upgrade and acknowledgement',async()=>{
 const storage=new Map<string,unknown>([['pending-events',[{name:'page_view',at:'2026-10-27T00:00:00Z',properties:{page:'home'}}]]]);
 Object.assign(globalThis,{uni:{getStorageSync:(key:string)=>storage.get(key),setStorageSync:(key:string,value:unknown)=>storage.set(key,value)}});
 const buffer=require('../apps/miniapp/src/services/telemetry-buffer.ts') as typeof import('../apps/miniapp/src/services/telemetry-buffer.ts');
 const first=buffer.pendingEvents();assert.match(first[0]!.eventId!,/^[a-zA-Z0-9_-]{16,80}$/);assert.equal(buffer.pendingEvents()[0]!.eventId,first[0]!.eventId);
 buffer.track('page_view',{page:'player'});const second=buffer.pendingEvents();assert.equal(second.length,2);assert.notEqual(second[0]!.eventId,second[1]!.eventId);assert.equal((storage.get('pending-events') as typeof second)[0]!.eventId,first[0]!.eventId);
 buffer.acknowledgeEvents(first);assert.equal(buffer.pendingEvents().length,1);assert.equal(buffer.pendingEvents()[0]!.eventId,second[1]!.eventId);
});
