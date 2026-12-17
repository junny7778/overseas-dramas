import {z} from 'zod';
export const OperationReportMetrics=z.object({
 paid_orders:z.coerce.number(),paid_fen:z.coerce.number(),refunded_fen:z.coerce.number(),paying_people:z.coerce.number(),
 generatedAt:z.string(),eventsGeneratedAt:z.string().nullable().optional(),eventsAvailable:z.boolean().optional(),eventsArchived:z.boolean().optional(),
 events:z.array(z.object({name:z.string(),events:z.coerce.number(),people:z.coerce.number()}))
}).passthrough();
const totals={paid:z.number(),refund:z.number(),orders:z.number(),testPaid:z.number(),testRefund:z.number(),testOrders:z.number(),unknownOrders:z.number()};
export const OperationsOverviewSchema=z.object({
 from:z.string(),to:z.string(),all:z.boolean().default(false),includesToday:z.boolean().default(false),total:z.number().default(0),page:z.number().default(1),pageSize:z.number().default(50),summary:z.object(totals),
 bySite:z.array(z.object({siteId:z.string(),name:z.string(),...totals,missingDays:z.number()})),
 items:z.array(z.object({id:z.string(),site_id:z.string(),day:z.string(),state:z.enum(['daily','live','missing']).default('daily'),metrics:OperationReportMetrics})),
 daily:z.array(z.object({day:z.string(),value:z.number().nullable(),paid:z.number().nullable().default(null),refund:z.number().nullable().default(null),orders:z.number().nullable().default(null),live:z.boolean().default(false),missingSites:z.array(z.string())})),
 missingDays:z.array(z.string()),completeThrough:z.string().nullable(),oldestUpdatedAt:z.string().nullable(),latestUpdatedAt:z.string().nullable(),queriedAt:z.string()
});
export type OperationsOverview=z.infer<typeof OperationsOverviewSchema>;
