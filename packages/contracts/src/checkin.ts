import {z} from 'zod';

export const defaultCheckinRewards = Object.freeze([5,8,10,12,15,18,25]);
export const CheckinRewardsSchema = z.array(z.number().int().min(0).max(100000)).length(7);

export function resolveCheckinRewards(config:Record<string,unknown>):number[]{
 return CheckinRewardsSchema.parse(config.checkinRewards ?? defaultCheckinRewards);
}
