import type {Context} from './core.js';
import type {Resource} from './platform/resource-contract.js';
import type {ResourceLookup} from './platform/resource-store.js';
import {identityManagement} from './modules/identity/index.js';
import {assetsManagement} from './modules/assets/index.js';
import {catalogManagement} from './modules/catalog/index.js';
import {adminManagement} from './modules/admin/management.js';
export function resourceGateway(ctx:Context){
 const mapping={agents:'identity',sites:'identity','site-dramas':'identity','home-config':'identity',channels:'identity','promo-links':'identity',merchants:'identity',products:'assets',dramas:'catalog',episodes:'catalog',media:'catalog',agreements:'admin',faqs:'admin'} as const;
 const tables:Record<string,Resource>={agent:'agents',site:'sites',site_drama:'site-dramas',home_config:'home-config',channel:'channels',promo_link:'promo-links',pay_merchant:'merchants',product:'products',drama:'dramas',episode:'episodes',media_asset:'media',agreement:'agreements',faq:'faqs'};
 const lookup:ResourceLookup=async(table,id)=>{const resource=tables[table];if(!resource)throw new Error(`Unsupported managed reference ${table}`);return stores[mapping[resource]].get(resource,id)};
 const stores={identity:identityManagement(ctx,lookup),assets:assetsManagement(ctx,lookup),catalog:catalogManagement(ctx,lookup),admin:adminManagement(ctx,lookup)};
 return{forResource:(resource:Resource)=>stores[mapping[resource]],lookup};
}
