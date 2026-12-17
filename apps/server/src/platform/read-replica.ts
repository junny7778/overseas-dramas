import { type Context, rows, fail } from '../core.js';
import { domain } from './domain-db.js';
export async function readRows(ctx:Context,name:'catalog'|'engagement',sql:string,values:unknown[]=[],primary=false){
 if(!/^\s*SELECT\b/i.test(sql)||/;|\bFOR\s+(UPDATE|SHARE)\b|\bINTO\b|\bLOCK\s+IN\s+SHARE\s+MODE\b/i.test(sql))fail(500,'READ_QUERY_REQUIRED','只读连接只接受查询');
 return rows(!primary&&ctx.readPools[name]?ctx.readPools[name]:domain(ctx,name).db,sql,values);
}
