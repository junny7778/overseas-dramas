import {ProductPagesSchema,type ProductPages} from '@drama/contracts';
import {z} from 'zod';
export const productIdsSchema=z.array(z.string().regex(/^\d{1,20}$/)).max(2000).refine(ids=>new Set(ids).size===ids.length,'商品不能重复');
export const selectionSchema=z.object({productIds:productIdsSchema.default([]),productPages:ProductPagesSchema.nullable().optional(),recommendedProductId:z.string().regex(/^\d{1,20}$/).nullable().optional()}).passthrough().refine(value=>!value.recommendedProductId||value.productIds.includes(value.recommendedProductId),'推荐商品必须在可售商品中');
export function resolveProductSelection(config:Record<string,unknown>,channelIds:string[]|null,channelPages:ProductPages|null=null){const site=selectionSchema.parse(config);return {pages:channelIds===null?site.productPages:channelPages,ids:channelIds===null?site.productIds:channelIds.filter(id=>site.productIds.includes(id)),recommended:channelIds===null?site.recommendedProductId??null:null};}
