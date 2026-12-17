import {exec,type Sql} from '../core.js';

class IdentifierCollision extends Error {
 constructor(readonly original:unknown){super('Generated identifier collision');}
}

// Only the explicitly named constraints on this INSERT are retryable.
export async function insertWithGeneratedIds(db:Sql,sql:string,values:unknown[],keys:readonly string[]){
 try{return await exec(db,sql,values);}catch(error){
  if(error instanceof Error&&'code' in error&&error.code==='ER_DUP_ENTRY'){
   const message='sqlMessage' in error?String(error.sqlMessage):error.message;
   const key=message.match(/for key ['`]([^'`]+)['`]\s*$/)?.[1]?.split('.').at(-1);
   if(key&&keys.includes(key))throw new IdentifierCollision(error);
  }
  throw error;
 }
}

// The callback must own the transaction, so every failed attempt rolls back
// sequence allocation, merchant reservations and related writes together.
export async function retryGeneratedIds<T>(work:()=>Promise<T>):Promise<T>{
 for(let attempt=0;;attempt++){
  try{return await work();}catch(error){
   if(!(error instanceof IdentifierCollision))throw error;
   if(attempt===2)throw error.original;
  }
 }
}
