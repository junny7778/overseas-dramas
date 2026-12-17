import type {Context} from '../../core.js';
import {domain} from '../../platform/domain-db.js';
import {resourceStore,type ResourceLookup} from '../../platform/resource-store.js';
export function adminManagement(ctx:Context,lookup:ResourceLookup){return resourceStore(domain(ctx,'admin'),['agreements', 'faqs'],lookup,'admin_management_receipt');}
