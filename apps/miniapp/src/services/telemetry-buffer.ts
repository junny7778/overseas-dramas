import {developmentStorageKey} from './development-site';
import {z} from 'zod';
import {miniappOperations,type OperationRequest} from '@drama/contracts';
const eventSchema=miniappOperations.events.body.shape.events.element;
type Event=z.infer<typeof eventSchema>;
const saved=z.array(eventSchema).safeParse(uni.getStorageSync(developmentStorageKey('pending-events')));
const eventId=()=>`${Date.now().toString(36)}_${Math.random().toString(36).slice(2).padEnd(12,'0')}_${Math.random().toString(36).slice(2).padEnd(12,'0')}`;
let queue:Event[]=saved.success?saved.data.slice(-200).map(event=>({...event,eventId:event.eventId??eventId()})):[];
let flush:(()=>Promise<void>)|undefined,timer:ReturnType<typeof setInterval>|undefined;
function persist(){try{uni.setStorageSync(developmentStorageKey('pending-events'),queue)}catch{/* Storage exhaustion must not block user actions. */}}
function clientType(){
 // #ifdef H5
 return 'development_h5';
 // #endif
 // #ifndef H5
 return 'miniapp';
 // #endif
}
function source(){try{return getCurrentPages().at(-1)?.route||'unknown'}catch{return 'unknown'}}
export function track(name:string,properties:OperationRequest<'events'>['body']['events'][number]['properties']={}){
 queue.push({eventId:eventId(),name,at:new Date().toISOString(),properties:{...Object.fromEntries(Object.entries(properties).filter(([,value])=>value!==undefined)),clientType:clientType(),source:typeof properties.source==='string'?properties.source:source()}});
 queue=queue.slice(-200);persist();if(queue.length>=20)void flush?.();
}
export function registerEventFlush(callback:()=>Promise<void>){flush=callback;if(!timer)timer=setInterval(()=>void flush?.(),30000);}
export const pendingEvents=()=>{persist();return queue.slice(0,20);};
export function acknowledgeEvents(batch:Event[]){const accepted=new Set(batch);queue=queue.filter(event=>!accepted.has(event));persist();}
