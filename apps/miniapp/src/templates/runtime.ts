import {resolveAppearance,type Bootstrap,type LayoutPage,type ModuleInstance} from '@drama/contracts';
export type TemplateRuntime={id:string;schemaVersion:number;modules:(config:Bootstrap,page:LayoutPage)=>ModuleInstance[]};
const renderers:Record<string,TemplateRuntime>={classic:{id:'classic',schemaVersion:1,modules(config,page){return resolveAppearance(config).layouts[page].filter(item=>item.enabled);}}};
export function templateRuntime(config:Bootstrap){const appearance=resolveAppearance(config),renderer=renderers[appearance.templateId];if(!renderer||renderer.schemaVersion!==appearance.schemaVersion)throw new Error('当前客户端尚未支持此站点模板，请更新客户端');return renderer;}
export function templateModules(config:Bootstrap|undefined,page:LayoutPage){return config?templateRuntime(config).modules(config,page):[];}
