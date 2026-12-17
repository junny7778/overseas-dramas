import type { Context } from './core.js';
import { beginMerge, applyMergeIdentity, finishMerge } from './modules/identity/index.js';
import { transferMergeAssets, releaseMergeAssets } from './modules/assets/index.js';
import { transferSupport } from './modules/support/index.js';
import { transferMergeEngagement, flushPersonProgress } from './modules/engagement/index.js';
export async function runMerge(ctx:Context,mergeId:string){const merge=await beginMerge(ctx,mergeId);if(merge.completed)return {ok:true};await transferMergeAssets(ctx,merge);await flushPersonProgress(ctx,merge.sourceId);await flushPersonProgress(ctx,merge.targetId);await transferMergeEngagement(ctx,merge);await transferSupport(ctx,merge.sourceId,merge.targetId);await applyMergeIdentity(ctx,mergeId);await releaseMergeAssets(ctx,mergeId);await finishMerge(ctx,mergeId);return {ok:true};}
