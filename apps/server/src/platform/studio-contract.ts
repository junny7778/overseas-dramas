import {z} from 'zod';
import {FreeEpisodeNumbers} from './episode-pricing.js';
import {CoverUrlInput} from './cover-contract.js';
const id=z.string().regex(/^\d{1,20}$/),version=z.number().int().positive();
export const StudioFields={title:z.string().min(1).max(120),intro:z.string().max(10000),coverUrl:z.string().max(1000),tags:z.array(z.string().min(1).max(40)).max(20),actors:z.array(z.string().min(1).max(80)).max(30),totalEpisodes:z.number().int().min(1).max(10000),freeEpisodes:z.number().int().min(0),freeEpisodeNumbers:FreeEpisodeNumbers.nullable().default(null),unitPriceCoin:z.number().int().min(0).max(100000000),memberAllowed:z.boolean(),completed:z.boolean(),licenseUntil:z.iso.datetime().nullable(),filingNo:z.string().max(100)};
export const StudioCreate=z.object({idempotencyKey:z.string().min(8).max(100),title:StudioFields.title,intro:StudioFields.intro.default(''),coverUrl:CoverUrlInput,tags:StudioFields.tags.default([]),actors:StudioFields.actors.default([]),totalEpisodes:StudioFields.totalEpisodes.default(1),freeEpisodes:StudioFields.freeEpisodes.default(0),freeEpisodeNumbers:StudioFields.freeEpisodeNumbers,unitPriceCoin:StudioFields.unitPriceCoin.default(10),memberAllowed:StudioFields.memberAllowed.default(true),completed:StudioFields.completed.default(true),licenseUntil:StudioFields.licenseUntil.default(null),filingNo:StudioFields.filingNo.default('')}).strict();
export const StudioUpdate=z.object({...Object.fromEntries(Object.entries(StudioFields).map(([k,v])=>[k,v.optional()])),coverUrl:CoverUrlInput.optional(),expectedVersion:version,draftId:id.optional(),expectedDraftVersion:version.optional()}).strict();
export const StudioPublish=z.object({expectedDramaVersion:version,expectedContentVersion:z.string().length(64),draftId:id.optional(),expectedDraftVersion:version.optional(),idempotencyKey:z.string().min(8).max(100)}).strict();
export const StudioArchive=z.object({expectedDramaVersion:version,idempotencyKey:z.string().min(8).max(100)}).strict();
export const StudioDistribute=z.object({targets:z.array(z.object({siteId:id,status:z.enum(['active','inactive']),expectedSiteVersion:version,expectedPublishedVersion:z.number().int().min(0)}).strict()).min(1).max(100),idempotencyKey:z.string().min(8).max(100)}).strict();
export const StudioGlobalResult=z.object({id,status:z.enum(['published','archived']),version});
export const StudioDistributionResult=z.object({results:z.array(z.object({siteId:id,status:z.enum(['active','inactive']),siteVersion:version,publishedVersion:z.number().int().min(0)}))});
export const StudioPromotion=z.object({siteId:id,channelId:id.optional(),channelName:z.string().min(1).max(100).optional(),startEpisodeNo:z.number().int().positive(),expectedSiteVersion:version,expectedPublishedVersion:z.number().int().min(0),idempotencyKey:z.string().min(8).max(100)}).strict();
export const StudioSite=z.object({id,name:z.string(),domain:z.string(),appId:z.string(),version,publishedVersion:z.number().int().min(0)});
export const StudioDrama=z.object({id,...StudioFields,status:z.string(),version});
export const StudioEpisode=z.object({id,isFree:z.boolean(),episodeNo:z.number().int(),version,status:z.string(),scheduledPublishAt:z.string().nullable(),hasPendingVideo:z.boolean(),mediaStatus:z.string(),previewUrl:z.string().nullable(),coverUrl:z.string().nullable(),durationSec:z.number()});
export const StudioDiscardDraft=z.object({draftId:id,expectedDraftVersion:version}).strict();
export const StudioStartDraft=z.object({expectedDramaVersion:version}).strict();
export const StudioListQuery=z.object({q:z.string().trim().max(120).default(''),status:z.enum(['draft','published','archived']).optional(),page:z.coerce.number().int().min(1).max(100000).default(1),pageSize:z.coerce.number().int().min(1).max(100).default(20)}).strict();
export const StudioListItem=StudioDrama.extend({readyEpisodes:z.number().int(),updatedAt:z.string(),hasDraft:z.boolean(),activeSiteCount:z.number().int()});
export const StudioListResult=z.object({items:z.array(StudioListItem),page:z.number().int(),pageSize:z.number().int(),total:z.number().int(),nextCursor:z.null()});
const StudioUpload=z.object({id,episodeNo:z.number().int(),filename:z.string(),status:z.string(),error:z.string().nullable()});
const StudioIssue=z.object({code:z.string(),message:z.string(),episodeNo:z.number().optional()});
export const StudioDraft=z.object({id,version,baseDramaVersion:version,drama:StudioDrama,contentVersion:z.string(),episodes:z.array(StudioEpisode),uploads:z.array(StudioUpload),issues:z.array(StudioIssue),changedFields:z.array(z.string()),changedEpisodeNumbers:z.array(z.number().int())});
export const StudioDetail=z.object({drama:StudioDrama,updatedAt:z.string(),draft:StudioDraft.nullable(),site:StudioSite.nullable(),distributions:z.array(z.object({siteId:id,name:z.string(),status:z.string(),siteVersion:version,publishedVersion:z.number().int().min(0)})),contentVersion:z.string(),episodes:z.array(StudioEpisode),uploads:z.array(z.object({id,episodeNo:z.number().int(),filename:z.string(),status:z.string(),error:z.string().nullable()})),issues:z.array(z.object({code:z.string(),message:z.string(),episodeNo:z.number().optional()})),publication:z.null()});
export const StudioOptions=z.object({sites:z.array(StudioSite),channels:z.array(z.object({id,siteId:id,name:z.string()}))});
export const StudioPromotionResult=z.object({id,channelId:id,channelName:z.string(),siteId:id,dramaId:id,episodeNo:z.number(),miniappPath:z.string(),query:z.record(z.string(),z.string()),localDebugUrl:z.string().nullable(),codeStatus:z.literal('not_generated'),siteVersion:version,publishedVersion:z.number().int().min(0)});

export const EpisodePublicationCommand=z.discriminatedUnion('action',[
 z.object({action:z.literal('publish'),expectedVersion:version}).strict(),
 z.object({action:z.literal('archive'),expectedVersion:version}).strict(),
 z.object({action:z.literal('schedule'),expectedVersion:version,publishAt:z.iso.datetime()}).strict(),
 z.object({action:z.literal('cancelSchedule'),expectedVersion:version}).strict()
]);
export const EpisodeUploadSettings=z.object({expectedVersion:version,totalEpisodes:z.number().int().min(1).max(10000),episodes:z.array(z.object({episodeNo:z.number().int().min(1).max(10000),isFree:z.boolean()}).strict()).max(10000)}).strict();
