import {writeFileSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {z} from 'zod';
import {miniappOperations,ApiErrorBodySchema} from './operations.js';
const components:Record<string,unknown>={};
function schema(name:string,value:z.ZodType,input=false){
 const document=z.toJSONSchema(value,{target:'draft-2020-12',io:input?'input':'output'});delete document.$schema;
 const definitions=document.$defs??{};delete document.$defs;
 function references(value:unknown):unknown{if(Array.isArray(value))return value.map(references);if(value!==null&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,key==='$ref'&&typeof item==='string'&&item.startsWith('#/$defs/')?`#/components/schemas/${name}_${item.slice(8)}`:key==='$ref'&&typeof item==='string'&&item.startsWith('#')?`#/components/schemas/${name}${item.slice(1)}`:references(item)]));return value;}
 for(const[key,definition]of Object.entries(definitions))components[`${name}_${key}`]={...references(definition) as Record<string,unknown>,...(name==='events_Request'?{'x-drama-json-value':true}:{})};
 components[name]=references(document);return{$ref:`#/components/schemas/${name}`};
}
schema('ApiError',ApiErrorBodySchema);
const publicOperations=new Set(['login','bootstrap','home','dramas','drama','episodes','rank','feed','faqs','agreements','agreement']);
const paths:Record<string,Record<string,unknown>>={};
for(const[name,operation]of Object.entries(miniappOperations)){
 const parameters:unknown[]=[];
 for(const[kind,value]of Object.entries({path:operation.params,query:operation.query,header:'headers'in operation?operation.headers:undefined})){
  if(!value)continue;const json=z.toJSONSchema(value,{io:'input'});const component=`${name}_${kind}`;schema(component,value,true);
  for(const key of Object.keys(json.properties??{}))parameters.push({name:key,in:kind,required:kind==='path'||(json.required??[]).includes(key),schema:{$ref:`#/components/schemas/${component}/properties/${key}`}});
 }
 const responseSchema=schema(`${name}_Response`,operation.response);
 const errors=Object.fromEntries([400,401,403,404,405,409,422,429,500,503].map(status=>[String(status),{description:'Rejected operation; code and requestId identify the failure',content:{'application/json':{schema:{$ref:'#/components/schemas/ApiError'}}}}]));
 const item={operationId:name,security:publicOperations.has(name)?[]:[{bearerAuth:[]}],parameters,...(!(operation.body instanceof z.ZodUndefined)?{requestBody:{required:true,content:{'application/json':{schema:schema(`${name}_Request`,operation.body,true)}}}}:{}),responses:{'200':{description:'Success',content:{'application/json':{schema:responseSchema}}},...errors}};
 paths[operation.path]={...paths[operation.path],[operation.method.toLowerCase()]:item};
}
const document={openapi:'3.1.0',info:{title:'Drama miniapp API',version:'1.0.0',description:'Miniapp JSON operations. Host/AppID/Referer select the site; callers cannot substitute siteId. Admin and provider callbacks have separate contracts.'},paths,components:{securitySchemes:{bearerAuth:{type:'http',scheme:'bearer'}},schemas:components}};
const target=fileURLToPath(new URL('../openapi/core.json',import.meta.url)),content=JSON.stringify(document,null,2)+'\n';
if(process.argv.includes('--check')){if(readFileSync(target,'utf8')!==content)throw new Error('OpenAPI drift: run pnpm contracts:generate');}else writeFileSync(target,content);
