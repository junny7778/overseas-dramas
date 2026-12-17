import {ProductPagesSchema} from './product-pages.js';
import { z } from 'zod';
import { VideoQualitySchema, VideoCodecSchema, AccessSchema, BootstrapSchema, ContextSchema, DramaSchema, EntrySchema, EntryPreviewSchema, EpisodeSchema, HistorySchema, HomeResponseSchema, IdSchema, LedgerSchema, LoginSchema, MeSchema, OrderSchema, ProductSchema, pageSchema, type HttpMethod } from './model.js';

const empty = z.object({}).strict();
const ok = z.object({ ok: z.literal(true) });
const id = z.object({ id: IdSchema });
const dramaId = z.object({ dramaId: IdSchema });
const orderNo = z.object({ orderNo: IdSchema });
const list = <T extends z.ZodType>(item: T) => z.object({ items: z.array(item) });
const reward = z.object({ reward: z.number().int(), balance: z.number().int() });
const profileUpdate = z.object({ nickname: z.string().min(1).max(80).optional(), avatarUrl: z.url().max(1000).optional(), autoUnlock: z.boolean().optional(), autoExplained: z.boolean().optional(), autoPlay: z.boolean().optional() }).strict();
const favorites = z.object({ items: z.array(z.enum(['dedupe', 'links', 'url', 'base64', 'uuid', 'hex'])).max(6) });
export const AgreementStatusSchema = list(z.object({ id: IdSchema, title: z.string(), kind: z.enum(['user', 'privacy', 'payment', 'member']), version: z.string(), isMajor: z.boolean(), accepted: z.boolean() }));
export const ApiErrorBodySchema = z.object({ code: z.string(), message: z.string(), requestId: z.string().optional() });

const TicketMessageSchema=z.object({id:z.string(),author:z.enum(['user','support']),text:z.string(),imageUrls:z.array(z.string()),createdAt:z.string()});
const TicketBusinessSchema=z.object({id:z.string(),kind:z.string(),summary:z.string(),status:z.string(),executionStatus:z.string(),createdAt:z.string(),updatedAt:z.string()});
const TicketSchema=z.object({id:z.string(),ticketNo:z.string(),type:z.string(),description:z.string(),imageUrls:z.array(z.string()),status:z.string(),createdAt:z.string(),updatedAt:z.string(),version:z.number(),unread:z.boolean(),readToken:z.string(),messages:z.array(TicketMessageSchema),business:z.array(TicketBusinessSchema)});
// All payloads cross JSON. Only analytics properties intentionally accept recursive JSON values.
export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
const jsonValue: z.ZodType<JsonValue> = z.lazy(() => z.union([z.string(), z.number(), z.boolean(), z.null(), z.array(jsonValue), z.record(z.string(), jsonValue)]));
function operation<const M extends HttpMethod, const P extends string, B extends z.ZodType, R extends z.ZodType, Q extends z.ZodType | undefined = undefined, A extends z.ZodType | undefined = undefined>(method: M, path: P, body: B, response: R, query?: Q, params?: A) {
  return { method, path, body, response, query, params };
}
const noBody = z.undefined();
const visitHeaders=z.object({'X-Visit-Token':z.string().min(16).max(256).optional().describe('Server-issued context for this visit; absent means site default offers, never a historical channel fallback.')});

/** Explicit miniapp JSON API inventory, not yet wired to the OpenAPI generator or route registration. */
export const miniappOperations = {
  login: operation('POST', '/api/v1/auth/login', z.object({ code: z.string().min(1).max(300) }).strict(), LoginSchema),
  bootstrap: operation('GET', '/api/v1/site/bootstrap', noBody, BootstrapSchema),
  entryPreview: operation('GET', '/api/v1/entry/preview', noBody, EntryPreviewSchema, z.object({promoLinkId:IdSchema.max(200).optional(),dramaId:IdSchema.max(200).optional(),episodeId:IdSchema.max(200).optional()}).strict().refine(value=>!!(value.promoLinkId||value.dramaId),'A promotion or drama is required')),
  resolveEntry: operation('POST', '/api/v1/entry/resolve', z.object({ scene: z.number().optional(), query: z.record(z.string(), z.string()).optional(), promoLinkId: z.string().optional(), jumpToken: z.string().optional(), promotionContext:z.string().optional() }).strict(), EntrySchema),
  createJumpToken: operation('POST', '/api/v1/identity/jump-tokens', z.object({ targetAppId: z.string().min(1) }).strict(), z.object({ token: z.string(), expiresAt: z.string() })),
  bindPhone: operation('POST', '/api/v1/phone/bind', z.object({ code: z.string().min(1), agreementVersion: z.string().min(1).optional(), sharedConsent: z.boolean(), verificationToken: z.string().optional() }).strict(), z.object({ token: z.string().optional(), personId: IdSchema, phoneMasked: z.string(), mergeStatus: z.enum(['none', 'merged', 'independent']) })),
  reauthenticate: operation('POST', '/api/v1/identity/reauth', z.object({ code: z.string().min(1).max(300) }).strict(), z.object({ verificationToken: z.string(), expiresAt: z.string() })),
  requestDeletion: operation('POST', '/api/v1/me/deletion-request', z.object({ verificationToken: z.string(), confirmed: z.literal(true), reason: z.string().min(1).max(1000) }).strict(), z.object({ id: IdSchema, status: z.literal('pending'), retentionNotice: z.string() })),
  agreementStatus: operation('GET', '/api/v1/agreements/status', noBody, AgreementStatusSchema),
  acceptAgreements: operation('POST', '/api/v1/agreements/accept', z.object({ items: z.array(z.object({ id: z.string(), version: z.string() })).min(1).max(10) }).strict(), ok),
  confirmPayment: operation('POST', '/api/v1/payment/confirm', z.object({ agreementVersion: z.string(), guardianConfirmed: z.boolean(), acknowledged: z.literal(true) }).strict(), z.object({ ok: z.literal(true), expiresAt: z.string() })),
  home: operation('GET', '/api/v1/home', noBody, HomeResponseSchema),
  dramas: operation('GET', '/api/v1/dramas', noBody, pageSchema(DramaSchema), z.object({ q: z.string().optional(), cursor: z.string().optional() })),
  drama: operation('GET', '/api/v1/dramas/{id}', noBody, DramaSchema, empty, id),
  episodes: operation('GET', '/api/v1/dramas/{id}/episodes', noBody, list(EpisodeSchema), empty, id),
  rank: operation('GET', '/api/v1/ranks/{kind}', noBody, list(DramaSchema), empty, z.object({ kind: z.enum(['must', 'hot', 'new']) })),
  feed: operation('GET', '/api/v1/feed', noBody, list(DramaSchema)),
  episodeAccess: operation('GET', '/api/v1/episodes/{id}/access', noBody, AccessSchema, z.object({ codec: VideoCodecSchema.optional(), quality: VideoQualitySchema.optional() }), id),
  unlockEpisode: operation('POST', '/api/v1/episodes/{id}/unlock', z.object({ method: z.literal('coin'), codec: VideoCodecSchema.optional(), quality: VideoQualitySchema.optional() }).strict(), AccessSchema, empty, id),
  compensationHistory: operation('GET', '/api/v1/compensations', noBody, list(z.object({id:IdSchema,kind:z.enum(['coin_grant','member_grant']),amount:z.number().int().nullable(),days:z.number().int().nullable(),createdAt:z.string(),memberUntil:z.string().nullable()}))),
  me: operation('GET', '/api/v1/me', noBody, MeSchema),
  updateMe: operation('PATCH', '/api/v1/me', profileUpdate, MeSchema),
  // Native compatibility operation additionally requires X-HTTP-Method-Override: PATCH.
  updateMeNative: { ...operation('POST', '/api/v1/me', profileUpdate, MeSchema), headers: z.object({ 'X-HTTP-Method-Override': z.literal('PATCH') }) },
  products: {...operation('GET', '/api/v1/products', noBody, z.object({items:z.array(ProductSchema),pages:ProductPagesSchema.optional(),template:z.object({channelId:IdSchema}).nullable().optional()})),headers:visitHeaders},
  createOrder: {...operation('POST', '/api/v1/orders', z.object({ productId: z.string().min(1), idempotencyKey: z.string().min(8).max(100), platform: z.enum(['android', 'ios', 'pc']), context: ContextSchema }).strict(), OrderSchema),headers:visitHeaders},
  orders: operation('GET', '/api/v1/orders', noBody, pageSchema(OrderSchema)),
  order: operation('GET', '/api/v1/orders/{orderNo}', noBody, OrderSchema, empty, orderNo),
  checkOrder: operation('POST', '/api/v1/orders/{orderNo}/check', noBody, OrderSchema, empty, orderNo),
  ledger: operation('GET', '/api/v1/wallet/ledger', noBody, pageSchema(LedgerSchema)),
  interactions: operation('GET', '/api/v1/interactions/{dramaId}', noBody, z.object({ followed: z.boolean(), liked: z.boolean() }), empty, dramaId),
  history: operation('GET', '/api/v1/history', noBody, list(HistorySchema)),
  removeHistory: operation('DELETE', '/api/v1/history/{dramaId}', noBody, ok, empty, dramaId),
  follows: operation('GET', '/api/v1/follows', noBody, list(HistorySchema)),
  follow: operation('PUT', '/api/v1/follows/{dramaId}', z.object({ followed: z.boolean() }).strict(), z.object({ followed: z.boolean() }), empty, dramaId),
  like: operation('PUT', '/api/v1/likes/{dramaId}', z.object({ liked: z.boolean() }).strict(), z.object({ liked: z.boolean() }), empty, dramaId),
  homeMe: operation('GET', '/api/v1/home/me', noBody, z.object({ continueWatching: HistorySchema.nullable(), welfareDot: z.boolean() })),
  welfare: operation('GET', '/api/v1/welfare', noBody, z.object({ signedToday: z.boolean(), streak: z.number().int(), rewards: z.array(z.number().int().min(0).max(100000)).length(7) })),
  checkin: operation('POST', '/api/v1/welfare/checkin', noBody, reward.extend({ streak: z.number().int() })),
  toolFavorites: operation('GET', '/api/v1/tools/favorites', noBody, favorites),
  saveToolFavorites: operation('PUT', '/api/v1/tools/favorites', favorites.strict(), favorites),
  faqs: operation('GET', '/api/v1/support/faqs', noBody, list(z.object({ id: IdSchema, question: z.string(), answer: z.string() }))),
  agreements: operation('GET', '/api/v1/agreements', noBody, list(z.object({ id: IdSchema, title: z.string(), kind: z.enum(['user','privacy','payment','member']), version: z.string() }))),
  agreement: operation('GET', '/api/v1/agreements/{id}', noBody, z.object({ id: IdSchema, title: z.string(), version: z.string(), content: z.string(), operator: z.string() }), empty, id),
  listTickets:operation('GET','/api/v1/tickets',noBody,z.object({items:z.array(TicketSchema),nextCursor:z.string().nullable(),unreadCount:z.number()}),z.object({cursor:z.string().optional()})),
  getTicket:operation('GET','/api/v1/tickets/{id}',noBody,TicketSchema,undefined,id),
  supplementTicket:operation('POST','/api/v1/tickets/{id}/messages',z.object({requestId:z.uuid(),text:z.string().trim().min(1).max(200),imageUrls:z.array(z.url()).max(3).default([])}).strict(),ok,undefined,id),
  markTicketRead:operation('POST','/api/v1/tickets/{id}/read',z.object({readToken:z.string()}).strict(),ok,undefined,id),
  createTicket: operation('POST', '/api/v1/tickets', z.object({ requestId:z.uuid().optional(),type: z.enum(['content', 'payment', 'playback', 'infringement', 'other']), description: z.string().min(1).max(200), contact: z.string().max(100).optional(), imageUrls: z.array(z.url()).max(3).default([]), dramaId: z.string().optional(), episodeId: z.string().optional(), orderNo: z.string().optional(), agreementVersion: z.string().min(1).optional() }).strict(), z.object({id:z.string(), ticketNo: z.string(), status: z.literal('open') })),
  prepareUpload: operation('POST', '/api/v1/uploads/prepare', z.object({ filename: z.string().min(1).max(180), contentType: z.enum(['image/jpeg', 'image/png', 'image/webp']), size: z.number().int().positive().max(5 * 1024 * 1024) }).strict(), z.object({ uploadUrl: z.url(), fileUrl: z.url(), method: z.literal('PUT') })),
  progress: operation('POST', '/api/v1/ingest/progress', z.object({ dramaId: z.string(), episodeId: z.string(), episodeNo: z.number().int().positive(), seconds: z.number().int().min(0), completed: z.boolean().default(false) }).strict(), ok),
  events: operation('POST', '/api/v1/ingest/events', z.object({ events: z.array(z.object({ eventId:z.string().regex(/^[a-zA-Z0-9_-]{16,80}$/).optional(), name: z.string().min(1).max(100), at: z.iso.datetime(), properties: z.record(z.string(), jsonValue) }).strict()).min(1).max(100) }).strict(), ok),
  clientErrors: operation('POST', '/api/v1/client/errors', z.object({ type: z.string().max(80), message: z.string().max(2000), page: z.string().max(200), dramaId: z.string().optional(), episodeId: z.string().optional(), orderNo: z.string().optional() }).strict(), ok),
} as const;

export type MiniappOperationName = keyof typeof miniappOperations;
export type OperationBody<K extends MiniappOperationName> = z.input<(typeof miniappOperations)[K]['body']>;
export type RegistryOperationResponse<K extends MiniappOperationName> = z.output<(typeof miniappOperations)[K]['response']>;
type SchemaInput<S> = S extends z.ZodType ? z.input<S> : Record<string, never>;
export type OperationQuery<K extends MiniappOperationName> = SchemaInput<(typeof miniappOperations)[K]['query']>;
export type OperationParams<K extends MiniappOperationName> = SchemaInput<(typeof miniappOperations)[K]['params']>;
