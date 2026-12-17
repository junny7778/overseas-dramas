import {createClientErrorReporter} from './client-errors';
import {client} from './api';
import {track,pendingEvents,acknowledgeEvents,registerEventFlush} from './telemetry-buffer';
export {track} from './telemetry-buffer';
let flushing=false;
export async function flushEvents(){if(flushing)return;const batch=pendingEvents();if(!batch.length)return;flushing=true;try{await client.call('events',{body:{events:batch}});acknowledgeEvents(batch);}catch{/* Failed batches remain queued for the next flush. */}finally{flushing=false;}}
registerEventFlush(flushEvents);
export const reportClientError=createClientErrorReporter(track,flushEvents);
