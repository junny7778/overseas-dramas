import assert from 'node:assert/strict';
import {readdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import ts from 'typescript';
import {z} from 'zod';
import {definitions} from '../apps/server/src/platform/resource-contract.js';
import {ProductSchema,OrderSchema,LedgerSchema} from '../packages/contracts/src/model.js';
import {fieldLabel} from '../apps/admin-web/src/services/presentation.js';

const gaps:string[]=[];
let checked=0;
function check(key:string,origin:string){checked++;if(fieldLabel(key)==='补充资料')gaps.push(`${origin}: ${key}`);}
for(const [name,definition] of Object.entries(definitions)){
 for(const key of Object.keys(z.toJSONSchema(definition.schema).properties??{}))check(key,`resource ${name}`);
}
for(const [name,schema] of Object.entries({product:ProductSchema,order:OrderSchema,ledger:LedgerSchema})){
 for(const key of Object.keys(schema.shape))check(key,`${name} detail`);
}
async function auditFields(directory:string):Promise<void>{
 for(const item of await readdir(directory,{withFileTypes:true})){
  const path=join(directory,item.name);
  if(item.isDirectory()){await auditFields(path);continue;}
  if(!path.endsWith('.ts'))continue;
  const source=ts.createSourceFile(path,await readFile(path,'utf8'),ts.ScriptTarget.Latest,true);
  function objectKeys(object:ts.ObjectLiteralExpression){
   for(const property of object.properties){
    const name=property.name;
    if(name&&(ts.isIdentifier(name)||ts.isStringLiteral(name)))check(name.text,path);
   }
  }
  function bodyKeys(expression:ts.Expression){
   function schemas(node:ts.Node){
    if(ts.isCallExpression(node)&&ts.isPropertyAccessExpression(node.expression)&&node.expression.expression.getText(source)==='z'&&node.expression.name.text==='object'){
     const shape=node.arguments[0];if(shape&&ts.isObjectLiteralExpression(shape))objectKeys(shape);
    }
    ts.forEachChild(node,schemas);
   }
   schemas(expression);
  }
  function boundBodyKeys(name:string,start:ts.Node){
   let scope:ts.Node|undefined=start.parent;
   while(scope){
    if(ts.isFunctionLike(scope)){
     let initializer:ts.Expression|undefined;
     function declarations(node:ts.Node){
      if(ts.isVariableDeclaration(node)&&ts.isIdentifier(node.name)&&node.name.text===name&&node.initializer)initializer=node.initializer;
      ts.forEachChild(node,declarations);
     }
     declarations(scope);
     if(initializer){bodyKeys(initializer);return;}
    }
    scope=scope.parent;
   }
  }
  function visit(node:ts.Node){
   if(ts.isCallExpression(node)&&node.expression.getText(source)==='audit'){
    const details=node.arguments[5];
    if(details&&ts.isObjectLiteralExpression(details))objectKeys(details);
    else if(details&&ts.isIdentifier(details))boundBodyKeys(details.text,node);
   }
   ts.forEachChild(node,visit);
  }
  visit(source);
 }
}
await auditFields('apps/server/src');
assert.deepEqual(gaps,[],'Known resource, order and audit fields require business Chinese labels');
console.log(`Chinese business labels verified for ${checked} contract/audit fields; browser suites verify actual rendering.`);
