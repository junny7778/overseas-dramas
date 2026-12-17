import {parseArgs} from 'node:util';
import {z} from 'zod';
import {configuration,resources,rows,closeResources,str} from '../apps/server/src/core.js';
import {domain} from '../apps/server/src/platform/domain-db.js';
import {aggregateChannels} from '../apps/server/src/modules/analytics/index.js';
const {values}=parseArgs({options:{from:{type:'string'},to:{type:'string'},apply:{type:'boolean',default:false}}});
const from=z.iso.date().parse(values.from),to=z.iso.date().parse(values.to);if(from>to)throw Error('开始日期不得晚于结束日期');
const ctx=resources(configuration());
try{
 const db=domain(ctx,'analytics').db;
 const result=await rows(db,`SELECT DISTINCT day FROM (SELECT DATE_FORMAT(day,'%Y-%m-%d') day FROM channel_report UNION SELECT DATE_FORMAT(CONVERT_TZ(acquired_at,'+00:00','+08:00'),'%Y-%m-%d') FROM v_analytics_acquisition UNION SELECT DATE_FORMAT(CONVERT_TZ(credited_at,'+00:00','+08:00'),'%Y-%m-%d') FROM v_analytics_commerce_order WHERE credited_at IS NOT NULL UNION SELECT DATE_FORMAT(CONVERT_TZ(completed_at,'+00:00','+08:00'),'%Y-%m-%d') FROM v_analytics_refund WHERE status='completed' UNION SELECT DATE_FORMAT(day,'%Y-%m-%d') FROM channel_spend) d WHERE day>=? AND day<=? ORDER BY day`,[from,to]);
 console.log(`${values.apply?'重算':'预览'}：${result.length} 个有业务记录的日期，范围 ${from} 至 ${to}。仅更新渠道报表，不修改订单或来源事实。`);
 if(values.apply){for(const row of result){await aggregateChannels(ctx,str(row.day));console.log(`已更新 ${str(row.day)}`);}}
 else console.log('追加 --apply 执行；旧报表建议先备份。');
}finally{await closeResources(ctx);}
