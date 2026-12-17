import type {PoolConnection} from 'mysql2/promise';
import {type Context,tx} from '../../core.js';
import {domain} from '../../platform/domain-db.js';
import {withActiveSitePerson} from '../identity/index.js';

// Identity reads inside work must reuse identityConnection: waiting for another
// pooled connection while peers hold connections waiting on the person lock can
// exhaust either shared or separate domain pools. Assets retain their own account.
export function withAssetMutation<T>(input:Context,target:{personId:string;siteId:string;agentId:string},work:(db:PoolConnection,identityConnection:PoolConnection)=>Promise<T>){
 const assets=domain(input,'assets').db,identity=domain(input,'identity').db;
 return withActiveSitePerson(input,target,(_target,identityConnection)=>assets===identity?work(identityConnection,identityConnection):tx(assets,db=>work(db,identityConnection)));
}
