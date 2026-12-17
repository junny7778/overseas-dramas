import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import openapiTS,{astToString} from 'openapi-typescript';
import ts from 'typescript';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const check=process.argv.includes('--check');
async function run(command,args){await new Promise((resolve,reject)=>{const child=spawn(command,args,{stdio:'inherit'});child.on('error',reject);child.on('exit',code=>code===0?resolve():reject(new Error(`${command} failed (${code})`)))});}
await run(process.execPath,['--import','tsx','packages/contracts/src/openapi.ts',...(check?['--check']:[])]);
await mkdir('packages/contracts/src/generated',{recursive:true});
const ast=await openapiTS(pathToFileURL(resolve('packages/contracts/openapi/core.json')),{defaultNonNullable:false,transform(schema){if(schema['x-drama-json-value'])return ts.factory.createTypeReferenceNode('JsonValue');}});
const types='// Generated from OpenAPI by openapi-typescript 7.13.0. Do not edit.\nexport type JsonValue=string|number|boolean|null|JsonValue[]|{[key:string]:JsonValue};\n'+astToString(ast);
const typesTarget='packages/contracts/src/generated/openapi.ts';if(check){if(await readFile(typesTarget,'utf8')!==types)throw new Error('OpenAPI types drift');}else await writeFile(typesTarget,types);
const document=JSON.parse(await readFile('packages/contracts/openapi/core.json','utf8'));
function dereference(schema){return schema?.$ref?schema.$ref.slice(2).split('/').reduce((value,key)=>value[key],document):schema}
const metadata={};for(const[path,pathItem]of Object.entries(document.paths))for(const[method,operation]of Object.entries(pathItem)){if(!operation.operationId)continue;const headers={};for(const parameter of operation.parameters??[])if(parameter.in==='header'){const value=dereference(parameter.schema);if(value?.const!==undefined)headers[parameter.name]=value.const;}metadata[operation.operationId]={method:method.toUpperCase(),path,...(Object.keys(headers).length?{headers}:{})};}
const template=await readFile('packages/contracts/src/client-template.txt','utf8');const source=template.replace('__OPERATIONS__',JSON.stringify(metadata,null,2));const target='packages/contracts/src/generated/client.ts';if(check){if(await readFile(target,'utf8')!==source)throw new Error('Generated operation client drift');}else await writeFile(target,source);

await run(process.execPath,['--import','tsx','scripts/export-admin-openapi.ts',...(check?['--check']:[])]);
const adminDocument=JSON.parse(await readFile('packages/contracts/openapi/admin.json','utf8'));
const adminAST=await openapiTS(pathToFileURL(resolve('packages/contracts/openapi/admin.json')),{defaultNonNullable:false,transform(schema){if(schema['x-drama-json-value'])return ts.factory.createTypeReferenceNode('JsonValue');}});
const adminTypes='// Generated from admin OpenAPI. Do not edit.\nexport type JsonValue=string|number|boolean|null|JsonValue[]|{[key:string]:JsonValue};\n'+astToString(adminAST);
const adminTypesTarget='packages/contracts/src/generated/admin-openapi.ts';if(check){if(await readFile(adminTypesTarget,'utf8')!==adminTypes)throw new Error('Admin OpenAPI types drift');}else await writeFile(adminTypesTarget,adminTypes);
const adminMetadata={};for(const[path,pathItem]of Object.entries(adminDocument.paths))for(const[method,operation]of Object.entries(pathItem)){if(!operation.operationId)continue;adminMetadata[operation.operationId]={method:method.toUpperCase(),path,query:(operation.parameters??[]).filter(parameter=>parameter.in==='query').map(parameter=>parameter.name),responseFormat:operation.responses['200']?.content?.['text/csv']?'text':'json'};}
const adminTemplate=await readFile('packages/contracts/src/admin-client-template.txt','utf8');const adminSource=adminTemplate.replace('__OPERATIONS__',JSON.stringify(adminMetadata,null,2));const adminTarget='packages/contracts/src/generated/admin-client.ts';if(check){if(await readFile(adminTarget,'utf8')!==adminSource)throw new Error('Admin generated client drift');}else await writeFile(adminTarget,adminSource);
