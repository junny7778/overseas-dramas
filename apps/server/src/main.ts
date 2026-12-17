import { configuration, resources, closeResources } from './core.js';
import { buildApp } from './app.js';
import { startWorker } from './jobs.js';
const ctx=resources(configuration());ctx.redis.on('error',error=>process.stderr.write(`Redis: ${error.message}\n`));await ctx.redis.connect();const app=await buildApp(ctx);await app.listen({host:ctx.config.HOST,port:ctx.config.PORT});
const stopWorker=ctx.config.ROLE==='worker'?startWorker(ctx):async()=>{};
let stopping:Promise<void>|undefined;
const stop=()=>{stopping??=(async()=>{try{await Promise.all([app.close(),stopWorker()]);}finally{await closeResources(ctx);}})();void stopping.catch(error=>{process.stderr.write(`Shutdown: ${String(error)}\n`);process.exitCode=1;});};
process.once('SIGTERM',stop);process.once('SIGINT',stop);
