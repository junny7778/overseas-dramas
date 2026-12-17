// Generated from openapi/admin.json. Run pnpm contracts:generate.
import type {operations} from './admin-openapi.js';
import type {JsonValue} from './admin-openapi.js';
export const adminOperationMetadata={
  "resource_agents_schema": {
    "method": "GET",
    "path": "/admin/v1/resources/agents/schema",
    "query": [],
    "responseFormat": "json"
  },
  "resource_agents_list": {
    "method": "GET",
    "path": "/admin/v1/resources/agents",
    "query": [
      "merchantId",
      "provider",
      "siteId",
      "agentId",
      "from",
      "to",
      "q",
      "phone",
      "openid",
      "unionid",
      "status",
      "cursor",
      "channelId",
      "personId",
      "executionStatus",
      "view",
      "type",
      "direction",
      "refType"
    ],
    "responseFormat": "json"
  },
  "resource_agents_create": {
    "method": "POST",
    "path": "/admin/v1/resources/agents",
    "query": [],
    "responseFormat": "json"
  },
  "resource_agents_update": {
    "method": "PATCH",
    "path": "/admin/v1/resources/agents/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "resource_agents_archive": {
    "method": "DELETE",
    "path": "/admin/v1/resources/agents/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "resource_sites_schema": {
    "method": "GET",
    "path": "/admin/v1/resources/sites/schema",
    "query": [],
    "responseFormat": "json"
  },
  "resource_sites_list": {
    "method": "GET",
    "path": "/admin/v1/resources/sites",
    "query": [
      "merchantId",
      "provider",
      "siteId",
      "agentId",
      "from",
      "to",
      "q",
      "phone",
      "openid",
      "unionid",
      "status",
      "cursor",
      "channelId",
      "personId",
      "executionStatus",
      "view",
      "type",
      "direction",
      "refType"
    ],
    "responseFormat": "json"
  },
  "resource_sites_create": {
    "method": "POST",
    "path": "/admin/v1/resources/sites",
    "query": [],
    "responseFormat": "json"
  },
  "resource_sites_update": {
    "method": "PATCH",
    "path": "/admin/v1/resources/sites/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "resource_sites_archive": {
    "method": "DELETE",
    "path": "/admin/v1/resources/sites/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "resource_dramas_schema": {
    "method": "GET",
    "path": "/admin/v1/resources/dramas/schema",
    "query": [],
    "responseFormat": "json"
  },
  "resource_dramas_list": {
    "method": "GET",
    "path": "/admin/v1/resources/dramas",
    "query": [
      "merchantId",
      "provider",
      "siteId",
      "agentId",
      "from",
      "to",
      "q",
      "phone",
      "openid",
      "unionid",
      "status",
      "cursor",
      "channelId",
      "personId",
      "executionStatus",
      "view",
      "type",
      "direction",
      "refType"
    ],
    "responseFormat": "json"
  },
  "resource_dramas_create": {
    "method": "POST",
    "path": "/admin/v1/resources/dramas",
    "query": [],
    "responseFormat": "json"
  },
  "resource_dramas_update": {
    "method": "PATCH",
    "path": "/admin/v1/resources/dramas/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "resource_dramas_archive": {
    "method": "DELETE",
    "path": "/admin/v1/resources/dramas/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "resource_episodes_schema": {
    "method": "GET",
    "path": "/admin/v1/resources/episodes/schema",
    "query": [],
    "responseFormat": "json"
  },
  "resource_episodes_list": {
    "method": "GET",
    "path": "/admin/v1/resources/episodes",
    "query": [
      "merchantId",
      "provider",
      "siteId",
      "agentId",
      "from",
      "to",
      "q",
      "phone",
      "openid",
      "unionid",
      "status",
      "cursor",
      "channelId",
      "personId",
      "executionStatus",
      "view",
      "type",
      "direction",
      "refType",
      "dramaId"
    ],
    "responseFormat": "json"
  },
  "resource_episodes_create": {
    "method": "POST",
    "path": "/admin/v1/resources/episodes",
    "query": [],
    "responseFormat": "json"
  },
  "resource_episodes_update": {
    "method": "PATCH",
    "path": "/admin/v1/resources/episodes/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "resource_episodes_archive": {
    "method": "DELETE",
    "path": "/admin/v1/resources/episodes/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "resource_media_schema": {
    "method": "GET",
    "path": "/admin/v1/resources/media/schema",
    "query": [],
    "responseFormat": "json"
  },
  "resource_media_list": {
    "method": "GET",
    "path": "/admin/v1/resources/media",
    "query": [
      "merchantId",
      "provider",
      "siteId",
      "agentId",
      "from",
      "to",
      "q",
      "phone",
      "openid",
      "unionid",
      "status",
      "cursor",
      "channelId",
      "personId",
      "executionStatus",
      "view",
      "type",
      "direction",
      "refType",
      "dramaId"
    ],
    "responseFormat": "json"
  },
  "resource_media_create": {
    "method": "POST",
    "path": "/admin/v1/resources/media",
    "query": [],
    "responseFormat": "json"
  },
  "resource_media_update": {
    "method": "PATCH",
    "path": "/admin/v1/resources/media/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "resource_media_archive": {
    "method": "DELETE",
    "path": "/admin/v1/resources/media/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "resource_site-dramas_schema": {
    "method": "GET",
    "path": "/admin/v1/resources/site-dramas/schema",
    "query": [],
    "responseFormat": "json"
  },
  "resource_site-dramas_list": {
    "method": "GET",
    "path": "/admin/v1/resources/site-dramas",
    "query": [
      "merchantId",
      "provider",
      "siteId",
      "agentId",
      "from",
      "to",
      "q",
      "phone",
      "openid",
      "unionid",
      "status",
      "cursor",
      "channelId",
      "personId",
      "executionStatus",
      "view",
      "type",
      "direction",
      "refType"
    ],
    "responseFormat": "json"
  },
  "resource_site-dramas_create": {
    "method": "POST",
    "path": "/admin/v1/resources/site-dramas",
    "query": [],
    "responseFormat": "json"
  },
  "resource_site-dramas_update": {
    "method": "PATCH",
    "path": "/admin/v1/resources/site-dramas/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "resource_site-dramas_archive": {
    "method": "DELETE",
    "path": "/admin/v1/resources/site-dramas/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "resource_home-config_schema": {
    "method": "GET",
    "path": "/admin/v1/resources/home-config/schema",
    "query": [],
    "responseFormat": "json"
  },
  "resource_home-config_list": {
    "method": "GET",
    "path": "/admin/v1/resources/home-config",
    "query": [
      "merchantId",
      "provider",
      "siteId",
      "agentId",
      "from",
      "to",
      "q",
      "phone",
      "openid",
      "unionid",
      "status",
      "cursor",
      "channelId",
      "personId",
      "executionStatus",
      "view",
      "type",
      "direction",
      "refType"
    ],
    "responseFormat": "json"
  },
  "resource_home-config_create": {
    "method": "POST",
    "path": "/admin/v1/resources/home-config",
    "query": [],
    "responseFormat": "json"
  },
  "resource_home-config_update": {
    "method": "PATCH",
    "path": "/admin/v1/resources/home-config/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "resource_home-config_archive": {
    "method": "DELETE",
    "path": "/admin/v1/resources/home-config/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "resource_products_schema": {
    "method": "GET",
    "path": "/admin/v1/resources/products/schema",
    "query": [],
    "responseFormat": "json"
  },
  "resource_products_list": {
    "method": "GET",
    "path": "/admin/v1/resources/products",
    "query": [
      "merchantId",
      "provider",
      "siteId",
      "agentId",
      "from",
      "to",
      "q",
      "phone",
      "openid",
      "unionid",
      "status",
      "cursor",
      "channelId",
      "personId",
      "executionStatus",
      "view",
      "type",
      "direction",
      "refType"
    ],
    "responseFormat": "json"
  },
  "resource_products_create": {
    "method": "POST",
    "path": "/admin/v1/resources/products",
    "query": [],
    "responseFormat": "json"
  },
  "resource_products_update": {
    "method": "PATCH",
    "path": "/admin/v1/resources/products/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "resource_products_archive": {
    "method": "DELETE",
    "path": "/admin/v1/resources/products/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "resource_channels_schema": {
    "method": "GET",
    "path": "/admin/v1/resources/channels/schema",
    "query": [],
    "responseFormat": "json"
  },
  "resource_channels_list": {
    "method": "GET",
    "path": "/admin/v1/resources/channels",
    "query": [
      "merchantId",
      "provider",
      "siteId",
      "agentId",
      "from",
      "to",
      "q",
      "phone",
      "openid",
      "unionid",
      "status",
      "cursor",
      "channelId",
      "personId",
      "executionStatus",
      "view",
      "type",
      "direction",
      "refType"
    ],
    "responseFormat": "json"
  },
  "resource_channels_create": {
    "method": "POST",
    "path": "/admin/v1/resources/channels",
    "query": [],
    "responseFormat": "json"
  },
  "resource_channels_update": {
    "method": "PATCH",
    "path": "/admin/v1/resources/channels/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "resource_channels_archive": {
    "method": "DELETE",
    "path": "/admin/v1/resources/channels/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "resource_promo-links_schema": {
    "method": "GET",
    "path": "/admin/v1/resources/promo-links/schema",
    "query": [],
    "responseFormat": "json"
  },
  "resource_promo-links_list": {
    "method": "GET",
    "path": "/admin/v1/resources/promo-links",
    "query": [
      "merchantId",
      "provider",
      "siteId",
      "agentId",
      "from",
      "to",
      "q",
      "phone",
      "openid",
      "unionid",
      "status",
      "cursor",
      "channelId",
      "personId",
      "executionStatus",
      "view",
      "type",
      "direction",
      "refType"
    ],
    "responseFormat": "json"
  },
  "resource_promo-links_create": {
    "method": "POST",
    "path": "/admin/v1/resources/promo-links",
    "query": [],
    "responseFormat": "json"
  },
  "resource_promo-links_update": {
    "method": "PATCH",
    "path": "/admin/v1/resources/promo-links/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "resource_promo-links_archive": {
    "method": "DELETE",
    "path": "/admin/v1/resources/promo-links/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "resource_merchants_schema": {
    "method": "GET",
    "path": "/admin/v1/resources/merchants/schema",
    "query": [],
    "responseFormat": "json"
  },
  "resource_merchants_list": {
    "method": "GET",
    "path": "/admin/v1/resources/merchants",
    "query": [
      "merchantId",
      "provider",
      "siteId",
      "agentId",
      "from",
      "to",
      "q",
      "phone",
      "openid",
      "unionid",
      "status",
      "cursor",
      "channelId",
      "personId",
      "executionStatus",
      "view",
      "type",
      "direction",
      "refType"
    ],
    "responseFormat": "json"
  },
  "resource_merchants_create": {
    "method": "POST",
    "path": "/admin/v1/resources/merchants",
    "query": [],
    "responseFormat": "json"
  },
  "resource_merchants_update": {
    "method": "PATCH",
    "path": "/admin/v1/resources/merchants/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "resource_merchants_archive": {
    "method": "DELETE",
    "path": "/admin/v1/resources/merchants/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "resource_agreements_schema": {
    "method": "GET",
    "path": "/admin/v1/resources/agreements/schema",
    "query": [],
    "responseFormat": "json"
  },
  "resource_agreements_list": {
    "method": "GET",
    "path": "/admin/v1/resources/agreements",
    "query": [
      "merchantId",
      "provider",
      "siteId",
      "agentId",
      "from",
      "to",
      "q",
      "phone",
      "openid",
      "unionid",
      "status",
      "cursor",
      "channelId",
      "personId",
      "executionStatus",
      "view",
      "type",
      "direction",
      "refType"
    ],
    "responseFormat": "json"
  },
  "resource_agreements_create": {
    "method": "POST",
    "path": "/admin/v1/resources/agreements",
    "query": [],
    "responseFormat": "json"
  },
  "resource_agreements_update": {
    "method": "PATCH",
    "path": "/admin/v1/resources/agreements/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "resource_agreements_archive": {
    "method": "DELETE",
    "path": "/admin/v1/resources/agreements/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "resource_faqs_schema": {
    "method": "GET",
    "path": "/admin/v1/resources/faqs/schema",
    "query": [],
    "responseFormat": "json"
  },
  "resource_faqs_list": {
    "method": "GET",
    "path": "/admin/v1/resources/faqs",
    "query": [
      "merchantId",
      "provider",
      "siteId",
      "agentId",
      "from",
      "to",
      "q",
      "phone",
      "openid",
      "unionid",
      "status",
      "cursor",
      "channelId",
      "personId",
      "executionStatus",
      "view",
      "type",
      "direction",
      "refType"
    ],
    "responseFormat": "json"
  },
  "resource_faqs_create": {
    "method": "POST",
    "path": "/admin/v1/resources/faqs",
    "query": [],
    "responseFormat": "json"
  },
  "resource_faqs_update": {
    "method": "PATCH",
    "path": "/admin/v1/resources/faqs/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "resource_faqs_archive": {
    "method": "DELETE",
    "path": "/admin/v1/resources/faqs/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "adminLogin": {
    "method": "POST",
    "path": "/admin/v1/auth/login",
    "query": [],
    "responseFormat": "json"
  },
  "merchantSummary": {
    "method": "GET",
    "path": "/admin/v1/merchants/{id}/summary",
    "query": [],
    "responseFormat": "json"
  },
  "merchantActivity": {
    "method": "GET",
    "path": "/admin/v1/merchants/{id}/activity",
    "query": [
      "cursor"
    ],
    "responseFormat": "json"
  },
  "adminMe": {
    "method": "GET",
    "path": "/admin/v1/me",
    "query": [],
    "responseFormat": "json"
  },
  "adminChangePassword": {
    "method": "POST",
    "path": "/admin/v1/auth/change-password",
    "query": [],
    "responseFormat": "json"
  },
  "rbacPermissions": {
    "method": "GET",
    "path": "/admin/v1/rbac/permissions",
    "query": [],
    "responseFormat": "json"
  },
  "rbacSites": {
    "method": "GET",
    "path": "/admin/v1/rbac/sites",
    "query": [],
    "responseFormat": "json"
  },
  "rbacRoles": {
    "method": "GET",
    "path": "/admin/v1/rbac/roles",
    "query": [],
    "responseFormat": "json"
  },
  "rbacCreateRole": {
    "method": "POST",
    "path": "/admin/v1/rbac/roles",
    "query": [],
    "responseFormat": "json"
  },
  "rbacUpdateRole": {
    "method": "PATCH",
    "path": "/admin/v1/rbac/roles/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "rbacAccounts": {
    "method": "GET",
    "path": "/admin/v1/rbac/accounts",
    "query": [],
    "responseFormat": "json"
  },
  "rbacCreateAccount": {
    "method": "POST",
    "path": "/admin/v1/rbac/accounts",
    "query": [],
    "responseFormat": "json"
  },
  "rbacUpdateAccount": {
    "method": "PATCH",
    "path": "/admin/v1/rbac/accounts/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "rbacResetPassword": {
    "method": "POST",
    "path": "/admin/v1/rbac/accounts/{id}/reset-password",
    "query": [],
    "responseFormat": "json"
  },
  "rbacRevokeSessions": {
    "method": "POST",
    "path": "/admin/v1/rbac/accounts/{id}/revoke-sessions",
    "query": [],
    "responseFormat": "json"
  },
  "adminList_orders": {
    "method": "GET",
    "path": "/admin/v1/orders",
    "query": [
      "merchantId",
      "provider",
      "siteId",
      "agentId",
      "from",
      "to",
      "q",
      "phone",
      "openid",
      "unionid",
      "status",
      "cursor",
      "channelId",
      "personId",
      "executionStatus",
      "view",
      "type",
      "direction",
      "refType"
    ],
    "responseFormat": "json"
  },
  "adminList_ledger": {
    "method": "GET",
    "path": "/admin/v1/ledger",
    "query": [
      "merchantId",
      "provider",
      "siteId",
      "agentId",
      "from",
      "to",
      "q",
      "phone",
      "openid",
      "unionid",
      "status",
      "cursor",
      "channelId",
      "personId",
      "executionStatus",
      "view",
      "type",
      "direction",
      "refType"
    ],
    "responseFormat": "json"
  },
  "adminList_people": {
    "method": "GET",
    "path": "/admin/v1/people",
    "query": [
      "merchantId",
      "provider",
      "siteId",
      "agentId",
      "from",
      "to",
      "q",
      "phone",
      "openid",
      "unionid",
      "status",
      "cursor",
      "channelId",
      "personId",
      "executionStatus",
      "view",
      "type",
      "direction",
      "refType"
    ],
    "responseFormat": "json"
  },
  "adminList_tickets": {
    "method": "GET",
    "path": "/admin/v1/tickets",
    "query": [
      "merchantId",
      "provider",
      "siteId",
      "agentId",
      "from",
      "to",
      "q",
      "phone",
      "openid",
      "unionid",
      "status",
      "cursor",
      "channelId",
      "personId",
      "executionStatus",
      "view",
      "type",
      "direction",
      "refType"
    ],
    "responseFormat": "json"
  },
  "adminList_audit-logs": {
    "method": "GET",
    "path": "/admin/v1/audit-logs",
    "query": [
      "merchantId",
      "provider",
      "siteId",
      "agentId",
      "from",
      "to",
      "q",
      "phone",
      "openid",
      "unionid",
      "status",
      "cursor",
      "channelId",
      "personId",
      "executionStatus",
      "view",
      "type",
      "direction",
      "refType"
    ],
    "responseFormat": "json"
  },
  "adminList_approvals": {
    "method": "GET",
    "path": "/admin/v1/approvals",
    "query": [
      "merchantId",
      "provider",
      "siteId",
      "agentId",
      "from",
      "to",
      "q",
      "phone",
      "openid",
      "unionid",
      "status",
      "cursor",
      "channelId",
      "personId",
      "executionStatus",
      "view",
      "type",
      "direction",
      "refType"
    ],
    "responseFormat": "json"
  },
  "adminList_reports": {
    "method": "GET",
    "path": "/admin/v1/reports",
    "query": [
      "merchantId",
      "provider",
      "siteId",
      "agentId",
      "from",
      "to",
      "q",
      "phone",
      "openid",
      "unionid",
      "status",
      "cursor",
      "channelId",
      "personId",
      "executionStatus",
      "view",
      "type",
      "direction",
      "refType"
    ],
    "responseFormat": "json"
  },
  "adminList_entry-logs": {
    "method": "GET",
    "path": "/admin/v1/entry-logs",
    "query": [
      "siteId",
      "agentId",
      "personId",
      "publicUserId",
      "face",
      "reason",
      "from",
      "to",
      "cursor"
    ],
    "responseFormat": "json"
  },
  "person360": {
    "method": "GET",
    "path": "/admin/v1/people/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "orderDetail": {
    "method": "GET",
    "path": "/admin/v1/orders/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "entryLogSites": {
    "method": "GET",
    "path": "/admin/v1/entry-log-sites",
    "query": [],
    "responseFormat": "json"
  },
  "entryLogDetail": {
    "method": "GET",
    "path": "/admin/v1/entry-logs/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "ledgerDetail": {
    "method": "GET",
    "path": "/admin/v1/ledger/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "ticketRefundableOrders": {
    "method": "GET",
    "path": "/admin/v1/tickets/{id}/refundable-orders",
    "query": [
      "cursor"
    ],
    "responseFormat": "json"
  },
  "ticketDetail": {
    "method": "GET",
    "path": "/admin/v1/tickets/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "replyTicket": {
    "method": "PATCH",
    "path": "/admin/v1/tickets/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "approvalDetail": {
    "method": "GET",
    "path": "/admin/v1/approvals/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "promotionMaterial": {
    "method": "GET",
    "path": "/admin/v1/promo-links/{id}/material",
    "query": [],
    "responseFormat": "json"
  },
  "generatePromotionMaterial": {
    "method": "POST",
    "path": "/admin/v1/promo-links/{id}/material",
    "query": [],
    "responseFormat": "json"
  },
  "behaviorEvents": {
    "method": "GET",
    "path": "/admin/v1/analytics/events",
    "query": [
      "siteId",
      "from",
      "to",
      "name",
      "pageName",
      "dramaId",
      "personId",
      "orderNo",
      "clientType",
      "cursor"
    ],
    "responseFormat": "json"
  },
  "operationsOverview": {
    "method": "GET",
    "path": "/admin/v1/reports/overview",
    "query": [
      "siteId",
      "from",
      "to",
      "all",
      "page",
      "pageSize"
    ],
    "responseFormat": "json"
  },
  "promotionStats": {
    "method": "GET",
    "path": "/admin/v1/promo-links/{id}/stats",
    "query": [
      "from",
      "to"
    ],
    "responseFormat": "json"
  },
  "promotionMedia": {
    "method": "GET",
    "path": "/admin/v1/promotion-media",
    "query": [
      "siteId",
      "cursor"
    ],
    "responseFormat": "json"
  },
  "uploadPromotionMedia": {
    "method": "POST",
    "path": "/admin/v1/promotion-media",
    "query": [],
    "responseFormat": "json"
  },
  "checkOrder": {
    "method": "POST",
    "path": "/admin/v1/orders/{id}/check",
    "query": [],
    "responseFormat": "json"
  },
  "requestOrderRefund": {
    "method": "POST",
    "path": "/admin/v1/orders/{id}/refund-request",
    "query": [],
    "responseFormat": "json"
  },
  "requestAdjustment": {
    "method": "POST",
    "path": "/admin/v1/people/{id}/adjust-request",
    "query": [],
    "responseFormat": "json"
  },
  "personCompensations": {
    "method": "GET",
    "path": "/admin/v1/people/{id}/compensations",
    "query": [
      "cursor"
    ],
    "responseFormat": "json"
  },
  "requestCoinGrant": {
    "method": "POST",
    "path": "/admin/v1/people/{id}/coin-grant-request",
    "query": [],
    "responseFormat": "json"
  },
  "requestMemberGrant": {
    "method": "POST",
    "path": "/admin/v1/people/{id}/member-grant-request",
    "query": [],
    "responseFormat": "json"
  },
  "updateQualification": {
    "method": "POST",
    "path": "/admin/v1/people/{id}/qualification",
    "query": [],
    "responseFormat": "json"
  },
  "decideApproval": {
    "method": "POST",
    "path": "/admin/v1/approvals/{id}/decide",
    "query": [],
    "responseFormat": "json"
  },
  "batchSiteDramas": {
    "method": "POST",
    "path": "/admin/v1/site-dramas/batch",
    "query": [],
    "responseFormat": "json"
  },
  "siteSalesOptions": {
    "method": "GET",
    "path": "/admin/v1/sites/{id}/sales-options",
    "query": [],
    "responseFormat": "json"
  },
  "productUsage": {
    "method": "GET",
    "path": "/admin/v1/products/{id}/usage",
    "query": [],
    "responseFormat": "json"
  },
  "siteRecommendations": {
    "method": "GET",
    "path": "/admin/v1/sites/{id}/recommendations",
    "query": [],
    "responseFormat": "json"
  },
  "siteWorkspace": {
    "method": "GET",
    "path": "/admin/v1/sites/{id}/workspace",
    "query": [],
    "responseFormat": "json"
  },
  "saveSiteWorkspace": {
    "method": "POST",
    "path": "/admin/v1/sites/{id}/workspace",
    "query": [],
    "responseFormat": "json"
  },
  "unpublishSite": {
    "method": "POST",
    "path": "/admin/v1/sites/{id}/unpublish",
    "query": [],
    "responseFormat": "json"
  },
  "publishSite": {
    "method": "POST",
    "path": "/admin/v1/sites/{id}/publish",
    "query": [],
    "responseFormat": "json"
  },
  "copySite": {
    "method": "POST",
    "path": "/admin/v1/sites/{id}/copy",
    "query": [],
    "responseFormat": "json"
  },
  "siteTemplates": {
    "method": "GET",
    "path": "/admin/v1/site-templates",
    "query": [],
    "responseFormat": "json"
  },
  "previewSite": {
    "method": "GET",
    "path": "/admin/v1/sites/{id}/preview",
    "query": [],
    "responseFormat": "json"
  },
  "siteRevisions": {
    "method": "GET",
    "path": "/admin/v1/sites/{id}/revisions",
    "query": [],
    "responseFormat": "json"
  },
  "rollbackSite": {
    "method": "POST",
    "path": "/admin/v1/sites/{id}/rollback",
    "query": [],
    "responseFormat": "json"
  },
  "exportOperations": {
    "method": "GET",
    "path": "/admin/v1/reports/export",
    "query": [
      "siteId",
      "from",
      "to",
      "all"
    ],
    "responseFormat": "text"
  },
  "exportOrders": {
    "method": "GET",
    "path": "/admin/v1/exports/orders",
    "query": [
      "merchantId",
      "provider",
      "siteId",
      "agentId",
      "from",
      "to",
      "q",
      "phone",
      "openid",
      "unionid",
      "status",
      "cursor",
      "channelId",
      "personId",
      "executionStatus",
      "view",
      "type",
      "direction",
      "refType"
    ],
    "responseFormat": "text"
  },
  "list_analytics_dramas": {
    "method": "GET",
    "path": "/admin/v1/analytics/dramas",
    "query": [
      "merchantId",
      "provider",
      "siteId",
      "agentId",
      "from",
      "to",
      "q",
      "phone",
      "openid",
      "unionid",
      "status",
      "cursor",
      "channelId",
      "personId",
      "executionStatus",
      "view",
      "type",
      "direction",
      "refType"
    ],
    "responseFormat": "json"
  },
  "list_analytics_channels": {
    "method": "GET",
    "path": "/admin/v1/analytics/channels",
    "query": [
      "merchantId",
      "provider",
      "siteId",
      "agentId",
      "from",
      "to",
      "q",
      "phone",
      "openid",
      "unionid",
      "status",
      "cursor",
      "channelId",
      "personId",
      "executionStatus",
      "view",
      "type",
      "direction",
      "refType"
    ],
    "responseFormat": "json"
  },
  "list_conversions": {
    "method": "GET",
    "path": "/admin/v1/conversions",
    "query": [
      "merchantId",
      "provider",
      "siteId",
      "agentId",
      "from",
      "to",
      "q",
      "phone",
      "openid",
      "unionid",
      "status",
      "cursor",
      "channelId",
      "personId",
      "executionStatus",
      "view",
      "type",
      "direction",
      "refType"
    ],
    "responseFormat": "json"
  },
  "list_channel-spend": {
    "method": "GET",
    "path": "/admin/v1/channel-spend",
    "query": [
      "merchantId",
      "provider",
      "siteId",
      "agentId",
      "from",
      "to",
      "q",
      "phone",
      "openid",
      "unionid",
      "status",
      "cursor",
      "channelId",
      "personId",
      "executionStatus",
      "view",
      "type",
      "direction",
      "refType"
    ],
    "responseFormat": "json"
  },
  "setChannelSpend": {
    "method": "PUT",
    "path": "/admin/v1/channel-spend",
    "query": [],
    "responseFormat": "json"
  },
  "prepareVod": {
    "method": "POST",
    "path": "/admin/v1/media/uploads",
    "query": [],
    "responseFormat": "json"
  },
  "vodUpload": {
    "method": "GET",
    "path": "/admin/v1/media/uploads/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "requestPreheat": {
    "method": "POST",
    "path": "/admin/v1/dramas/{id}/preheat",
    "query": [],
    "responseFormat": "json"
  },
  "retryPreheat": {
    "method": "POST",
    "path": "/admin/v1/media/preheats/{id}/retry",
    "query": [],
    "responseFormat": "json"
  },
  "preheatStatus": {
    "method": "GET",
    "path": "/admin/v1/media/preheats/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "discardPendingVod": {
    "method": "POST",
    "path": "/admin/v1/media/uploads/{id}/discard-pending",
    "query": [],
    "responseFormat": "json"
  },
  "completeVod": {
    "method": "POST",
    "path": "/admin/v1/media/uploads/{id}/complete",
    "query": [],
    "responseFormat": "json"
  },
  "studioOptions": {
    "method": "GET",
    "path": "/admin/v1/studio/options",
    "query": [],
    "responseFormat": "json"
  },
  "studioList": {
    "method": "GET",
    "path": "/admin/v1/studio/dramas",
    "query": [
      "q",
      "status",
      "page",
      "pageSize"
    ],
    "responseFormat": "json"
  },
  "studioCreate": {
    "method": "POST",
    "path": "/admin/v1/studio/dramas",
    "query": [],
    "responseFormat": "json"
  },
  "studioDetail": {
    "method": "GET",
    "path": "/admin/v1/studio/dramas/{id}",
    "query": [
      "siteId"
    ],
    "responseFormat": "json"
  },
  "studioUpdate": {
    "method": "PATCH",
    "path": "/admin/v1/studio/dramas/{id}",
    "query": [],
    "responseFormat": "json"
  },
  "studioStartDraft": {
    "method": "POST",
    "path": "/admin/v1/studio/dramas/{id}/draft",
    "query": [],
    "responseFormat": "json"
  },
  "studioDiscardDraft": {
    "method": "POST",
    "path": "/admin/v1/studio/dramas/{id}/draft/discard",
    "query": [],
    "responseFormat": "json"
  },
  "siteDetail": {
    "method": "GET",
    "path": "/admin/v1/sites/{id}/detail",
    "query": [],
    "responseFormat": "json"
  },
  "studioEpisodePublication": {
    "method": "POST",
    "path": "/admin/v1/studio/dramas/{id}/episodes/{episodeId}/publication",
    "query": [],
    "responseFormat": "json"
  },
  "studioEpisodeSettings": {
    "method": "POST",
    "path": "/admin/v1/studio/dramas/{id}/episode-settings",
    "query": [],
    "responseFormat": "json"
  },
  "studioPublish": {
    "method": "POST",
    "path": "/admin/v1/studio/dramas/{id}/publish",
    "query": [],
    "responseFormat": "json"
  },
  "studioArchive": {
    "method": "POST",
    "path": "/admin/v1/studio/dramas/{id}/archive",
    "query": [],
    "responseFormat": "json"
  },
  "studioDistributions": {
    "method": "POST",
    "path": "/admin/v1/studio/dramas/{id}/distributions",
    "query": [],
    "responseFormat": "json"
  },
  "studioPromotion": {
    "method": "POST",
    "path": "/admin/v1/studio/dramas/{id}/promotions",
    "query": [],
    "responseFormat": "json"
  },
  "uploadSiteLogo": {
    "method": "POST",
    "path": "/admin/v1/site-logos",
    "query": [],
    "responseFormat": "json"
  },
  "uploadSiteImage": {
    "method": "POST",
    "path": "/admin/v1/site-images",
    "query": [],
    "responseFormat": "json"
  },
  "studioCover": {
    "method": "POST",
    "path": "/admin/v1/studio/covers",
    "query": [],
    "responseFormat": "json"
  }
} as const;
export type AdminOperationName=keyof operations;
type Body<K extends AdminOperationName>=operations[K] extends {requestBody:{content:{'application/json':infer B}}}?{body:B}:{body?:never};
type Path<K extends AdminOperationName>=operations[K]['parameters'] extends {path:infer P}?{params:P}:{params?:never};
type Query<K extends AdminOperationName>=NonNullable<operations[K]['parameters']['query']>;
export type AdminOperationRequest<K extends AdminOperationName>=Body<K>&Path<K>&([Query<K>] extends [never]?{query?:never}:{query?:Query<K>});
export type AdminOperationResponse<K extends AdminOperationName>=operations[K]['responses'] extends {200:{content:{'application/json':infer R}}}?R:operations[K]['responses'] extends {200:{content:{'text/csv':infer R}}}?R:never;
export type AdminTransportRequest={method:'GET'|'POST'|'PUT'|'PATCH'|'DELETE';path:string;body?:unknown;responseFormat:'json'|'text'};
export type AdminTransport=(request:AdminTransportRequest)=>Promise<unknown>;
type RuntimeInput={body?:unknown;params?:Record<string,string>;query?:Record<string,unknown>};
export function createAdminClient(transport:AdminTransport){
 async function dispatch(method:string,path:string,body?:unknown):Promise<unknown>{
  if(!path.startsWith('/')||path.startsWith('//'))throw new Error('Admin path must be relative');
  const url=new URL(path,'https://admin-contract.invalid');
  const metadata=Object.values(adminOperationMetadata).find(operation=>operation.method===method&&new RegExp('^'+operation.path.split('/').map(segment=>/^\{\w+\}$/.test(segment)?'[^/]+':segment.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('/')+'$').test(url.pathname));
  if(!metadata)throw new Error(`Unregistered admin operation: ${method} ${url.pathname}`);
  for(const key of url.searchParams.keys())if(!(metadata.query as readonly string[]).includes(key))throw new Error(`Unknown admin query parameter ${key}`);
  if(metadata.method==='GET'&&body!==undefined)throw new Error('GET cannot contain a body');
  return transport({method:metadata.method,path:url.pathname+url.search,...(body===undefined?{}:{body}),responseFormat:metadata.responseFormat});
 }
 return{dispatch,async call<K extends AdminOperationName>(name:K,...args:{} extends AdminOperationRequest<K>?[input?:AdminOperationRequest<K>]:[input:AdminOperationRequest<K>]):Promise<AdminOperationResponse<K>>{
  const input=(args[0]??{}) as RuntimeInput,operation=adminOperationMetadata[name];
  let path:string=operation.path.replace(/\{(\w+)\}/g,(_match,key:string)=>{const value=input.params?.[key];if(value===undefined)throw new Error(`Missing path parameter ${key}`);return encodeURIComponent(value);});
  const query=new URLSearchParams();for(const[key,value]of Object.entries(input.query??{}))if(value!==undefined)query.set(key,String(value));if(query.size)path+=`?${query}`;
  return await dispatch(operation.method,path,input.body) as AdminOperationResponse<K>;
 }};
}
export type AdminJsonValue=JsonValue;
