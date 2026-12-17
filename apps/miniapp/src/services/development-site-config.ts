export type DevelopmentSite={domain:string;appId:string};
export function parseDevelopmentSite(value:unknown):DevelopmentSite|null{
 if(!value||typeof value!=='object')return null;
 const domain=Reflect.get(value,'domain'),appId=Reflect.get(value,'appId');
 if(typeof domain!=='string'||domain.length>190||!domain.length||!domain.split('.').every(label=>/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label))||typeof appId!=='string'||appId.length>80||!/^[a-zA-Z0-9_-]+$/.test(appId))return null;
 return {domain,appId};
}
