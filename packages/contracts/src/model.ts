import {z} from 'zod';
import {AppearanceSchema,ThemeSchema} from './site-template.js';
export const IdSchema=z.string().min(1);
export const DramaSchema=z.object({id:IdSchema,title:z.string(),coverUrl:z.string(),intro:z.string(),totalEpisodes:z.number().int(),availableEpisodes:z.number().int(),completed:z.boolean(),freeEpisodes:z.number().int(),unitPriceCoin:z.number().int(),memberAllowed:z.boolean(),tags:z.array(z.string()),actors:z.array(z.string()),status:z.string()});
export type Drama=z.infer<typeof DramaSchema>;
export const EpisodeSchema=z.object({id:IdSchema,dramaId:IdSchema,episodeNo:z.number().int(),durationSec:z.number(),status:z.string(),access:z.enum(['free','purchased','member','locked']).optional(),price:z.number().int().optional(),watched:z.boolean().optional()});
export type Episode=z.infer<typeof EpisodeSchema>;
export const EntryPreviewSchema=z.object({drama:DramaSchema,episodes:z.array(EpisodeSchema.pick({id:true,dramaId:true,episodeNo:true,durationSec:true,status:true}).strict()).min(1),episodeId:IdSchema}).strict();
export const VideoQualitySchema=z.enum(['720p','540p']);
export const VideoCodecSchema=z.enum(['h264','h265']);
export type VideoQuality=z.infer<typeof VideoQualitySchema>;
export type VideoCodec=z.infer<typeof VideoCodecSchema>;
export const VideoRenditionSchema=z.object({quality:VideoQualitySchema,codec:VideoCodecSchema,url:z.url(),width:z.number().int().positive(),height:z.number().int().positive(),bitrate:z.number().int().positive(),definition:z.number().int().positive().optional()}).strict();
export const AccessSchema=z.object({access:z.enum(['free','purchased','member','locked']),price:z.number().int(),balance:z.number().int(),autoUnlock:z.boolean(),phoneBound:z.boolean(),unlockMethods:z.array(z.enum(['coin','ad'])),playback:z.object({url:z.string(),expiresAt:z.string(),codec:VideoCodecSchema,quality:VideoQualitySchema.nullable().optional(),availableQualities:z.array(VideoQualitySchema).optional()}).nullable()});
export type Access=z.infer<typeof AccessSchema>;
export const ProductSchema=z.object({id:IdSchema,title:z.string(),kind:z.enum(['coin','member']),priceFen:z.number().int(),coinBase:z.number().int(),coinBonus:z.number().int(),memberDays:z.number().int(),firstCharge:z.boolean(),recommended:z.boolean().optional(),tag:z.string().nullable()});
export type Product=z.infer<typeof ProductSchema>;
export const ContextSchema=z.object({source:z.string(),dramaId:IdSchema.optional(),episodeId:IdSchema.optional(),episodeNo:z.number().int().optional(),seconds:z.number().optional()});
export const PaymentSchema=z.discriminatedUnion('method',[
 z.object({method:z.literal('thirdparty_embed'),appId:z.string(),path:z.string(),extraData:z.record(z.string(),z.unknown())}),
 z.object({method:z.literal('wxpay_miniapp'),timeStamp:z.string(),nonceStr:z.string(),package:z.string(),signType:z.string(),paySign:z.string()})
]);
export const OrderSchema=z.object({orderNo:IdSchema,status:z.enum(['CREATED','PAYING','PAID','CREDITED','CREDIT_FAILED','CLOSED','REFUNDING','REFUNDED']),product:ProductSchema,amountFen:z.number().int(),createdAt:z.string(),expiresAt:z.string(),creditedAt:z.string().nullable(),context:ContextSchema,payment:PaymentSchema.nullable()});
export type Order=z.infer<typeof OrderSchema>;
export const HistorySchema=z.object({drama:DramaSchema,episodeId:IdSchema,episodeNo:z.number().int(),seconds:z.number(),completed:z.boolean(),updatedAt:z.string(),siteHidden:z.boolean()});
export type History=z.infer<typeof HistorySchema>;
export const LedgerSchema=z.object({id:IdSchema,type:z.string(),delta:z.number().int(),balanceAfter:z.number().int(),title:z.string(),createdAt:z.string(),siteId:IdSchema,agentId:IdSchema});
export type Ledger=z.infer<typeof LedgerSchema>;
export const MeSchema=z.object({personId:IdSchema,publicId:z.number().int(),nickname:z.string(),avatarUrl:z.string(),phoneMasked:z.string().nullable(),balance:z.number().int(),bonusBalance:z.number().int(),memberUntil:z.string().nullable(),autoUnlock:z.boolean(),autoExplained:z.boolean(),autoPlay:z.boolean(),frozen:z.boolean(),debt:z.number().int()});
export type Me=z.infer<typeof MeSchema>;
export const BootstrapSchema=z.object({compliance:z.object({requirePaymentConfirmation:z.boolean(),requireGuardianConfirmation:z.boolean(),dailySpendLimitFen:z.number().int().nullable(),monthlySpendLimitFen:z.number().int().nullable(),notice:z.string()}).optional(),version:z.number().int(),brandName:z.string(),logoUrl:z.string(),appearance:AppearanceSchema.optional(),theme:ThemeSchema.extend({primary:z.string(),secondary:z.string()}),tabIcons:z.partialRecord(z.enum(['home','feed','welfare','my']),z.object({active:z.string().max(2048),inactive:z.string().max(2048)})).optional(),copy:z.object({balanceTitle:z.string().max(100).optional(),paymentNotice:z.string().max(1000).optional(),welfareTitle:z.string().max(100).optional(),welfareFloat:z.string().max(100).optional(),welfareRules:z.string().max(1000).optional()}).optional(),flags:z.object({requirePhone:z.boolean(),adUnlock:z.boolean(),shareQualifies:z.boolean()}),homeSections:z.array(z.string()),defaultBTab:z.enum(['home','feed','welfare','my']).default('home'),myEntries:z.array(z.string()),support:z.object({hours:z.string(),enterpriseQrUrl:z.string().nullable()})});
export type Bootstrap=z.infer<typeof BootstrapSchema>;
export function pageSchema<T>(item:z.ZodType<T>){return z.object({items:z.array(item),nextCursor:z.string().nullable()});}
export type PageResult<T>={items:T[];nextCursor:string|null};
export const HomeResponseSchema=z.object({banners:z.array(z.object({id:IdSchema,dramaId:IdSchema,imageUrl:z.string(),title:z.string()})),ranks:z.object({must:z.array(DramaSchema),hot:z.array(DramaSchema),new:z.array(DramaSchema)}),dramas:pageSchema(DramaSchema),welfare:z.object({enabled:z.boolean()})});
export type HomeResponse=z.infer<typeof HomeResponseSchema>;
export const LoginSchema=z.object({token:z.string(),personId:IdSchema,publicId:z.number().int(),expiresAt:z.string()});
export const EntrySchema=z.object({visitToken:z.string().optional(),associationStatus:z.enum(['none','merged','independent']).optional(),token:z.string().optional(),personId:IdSchema.optional(),face:z.enum(['A','B']),landing:z.object({route:z.string(),dramaId:IdSchema.optional(),episodeId:IdSchema.optional(),episodeNo:z.number().int().optional()}),reason:z.string()});
export type Entry=z.infer<typeof EntrySchema>;
export type HttpMethod='GET'|'POST'|'PUT'|'PATCH'|'DELETE';
export type TransportRequest={method:HttpMethod;path:string;body?:unknown;headers?:Record<string,string>};
export type Transport=(request:TransportRequest)=>Promise<unknown>;
export class ApiError extends Error{constructor(readonly code:string,message:string,readonly status:number,readonly requestId?:string){super(message);this.name='ApiError';}}
export function createApiClient(transport:Transport){
 return {
  async request<T>(method:HttpMethod,path:string,schema:z.ZodType<T>,body?:unknown):Promise<T>{
   const raw=await transport(body===undefined?{method,path}:{method,path,body});
   return schema.parse(raw);
  },
  raw:(method:HttpMethod,path:string,body?:unknown)=>transport(body===undefined?{method,path}:{method,path,body})
 };
}
