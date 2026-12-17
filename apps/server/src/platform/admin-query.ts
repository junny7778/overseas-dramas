import {z} from 'zod';
import {fail,str} from '../core.js';
/** Calendar filters use the operating timezone (UTC+8), with an inclusive final day. */
export function adminDate(value:unknown,end=false):Date|undefined{
 if(value instanceof Date)return value;
 if(value===undefined||value==='')return undefined;
 const text=str(value);let date:Date;
 if(/^\d{4}-\d{2}-\d{2}$/.test(text)){z.iso.date().parse(text);date=new Date(`${text}T00:00:00+08:00`);if(end)date=new Date(date.getTime()+86400000);}
 else date=new Date(z.iso.datetime({offset:true}).parse(text));
 return date;
}
export function adminQuery<T extends Record<string,unknown>>(args:T){const from=adminDate(args.from),to=adminDate(args.to,true);if(from&&to&&from>=to)fail(400,'DATE_RANGE_INVALID','结束日期不能早于开始日期');return {...args,from,to,cursor:args.cursor?str(args.cursor):undefined};}
export function readCursor(value:unknown){
 if(!value)return undefined;
 try{return z.object({time:z.iso.datetime(),id:z.string().regex(/^\d{1,20}$/)}).strict().parse(JSON.parse(Buffer.from(str(value),'base64url').toString()));}
 catch{fail(400,'CURSOR_INVALID','分页位置无效，请重新查询');}
}
export function pageCursor(row:Record<string,unknown>|undefined,column='created_at'){
 if(!row)return null;return Buffer.from(JSON.stringify({time:new Date(str(row[column])).toISOString(),id:str(row.id)})).toString('base64url');
}
