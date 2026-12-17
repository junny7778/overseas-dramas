import type {FastifyInstance} from 'fastify';
import {fail} from '../core.js';
import {canPermission} from './admin-authorization.js';

// Dynamic policies resolve the actual resource or approval kind inside the handler.
type Policy = 'public' | 'session' | 'resource' | 'approval' | readonly string[];
export const adminRoutePolicies: Record<string, Policy> = {
  'POST /auth/login': 'public',
  'GET /me': 'session',
  'GET /merchants/:id/summary': ['merchant.read'],
  'GET /merchants/:id/activity': ['merchant.read'],
  'POST /auth/change-password': 'session',
  'GET /resources/:resource/schema': 'resource',
  'GET /resources/:resource': 'resource',
  'POST /resources/:resource': 'resource',
  'PATCH /resources/:resource/:id': 'resource',
  'DELETE /resources/:resource/:id': 'resource',
  'GET /rbac/permissions': ['rbac.roles.read', 'rbac.accounts.read'],
  'GET /rbac/sites': ['rbac.accounts.read', 'rbac.assign'],
  'GET /rbac/roles': ['rbac.roles.read', 'rbac.accounts.read'],
  'POST /rbac/roles': ['rbac.roles.write'],
  'PATCH /rbac/roles/:id': ['rbac.roles.write'],
  'GET /rbac/accounts': ['rbac.accounts.read'],
  'POST /rbac/accounts': ['rbac.accounts.write'],
  'PATCH /rbac/accounts/:id': ['rbac.accounts.write', 'rbac.assign'],
  'POST /rbac/accounts/:id/reset-password': ['rbac.password.reset'],
  'POST /rbac/accounts/:id/revoke-sessions': ['rbac.sessions.revoke'],
  'GET /sites/:id/sales-options': ['site.config.read','channel.read'],
  'GET /products/:id/usage': ['product.read'],
  'GET /sites/:id/recommendations': ['site.config.read'],
  'GET /sites/:id/workspace': ['site.read'],
  'POST /sites/:id/workspace': ['site.read'],
  'GET /sites/:id/detail': ['site.config.read'],
  'GET /site-templates': ['site.config.read'],
  'GET /sites/:id/preview': ['site.config.preview'],
  'GET /sites/:id/revisions': ['site.config.read'],
  'POST /sites/:id/publish': ['site.config.publish'],
  'POST /sites/:id/unpublish': ['site.config.publish'],
  'POST /sites/:id/rollback': ['site.config.rollback'],
  'POST /sites/:id/copy': ['site.config.copy'],
  'POST /site-dramas/batch': ['site.drama.write'],
  'GET /studio/options': ['catalog.read'],
  'GET /studio/dramas': ['catalog.read'],
  'GET /studio/dramas/:id': ['catalog.read'],
  'POST /studio/dramas': ['catalog.edit'],
  'PATCH /studio/dramas/:id': ['catalog.edit'],
  'POST /studio/dramas/:id/draft': ['catalog.edit'],
  'POST /studio/dramas/:id/draft/discard': ['catalog.edit'],
  'POST /studio/dramas/:id/episode-settings': ['catalog.edit'],
  'POST /studio/dramas/:id/episodes/:episodeId/publication': ['catalog.publish', 'catalog.archive'],
  'POST /studio/dramas/:id/publish': ['catalog.publish'],
  'POST /studio/dramas/:id/archive': ['catalog.archive'],
  'POST /studio/dramas/:id/distributions': ['site.drama.write'],
  'POST /studio/dramas/:id/promotions': ['promotion.write'],
  'POST /site-images': ['site.create','site.config.edit'],
  'POST /site-logos': ['site.create','site.update'],
  'POST /studio/covers': ['media.upload'],
  'POST /media/uploads': ['media.upload'],
  'GET /media/uploads/:id': ['media.upload'],
  'POST /media/uploads/:id/discard-pending': ['media.upload'],
  'POST /media/uploads/:id/complete': ['media.upload'],
  'POST /dramas/:id/preheat': ['media.preheat'],
  'GET /media/preheats/:id': ['media.preheat'],
  'POST /media/preheats/:id/retry': ['media.preheat'],
  'GET /analytics/dramas': ['report.read'],
  'GET /analytics/channels': ['report.read'],
  'GET /conversions': ['report.read'],
  'GET /reports/export': ['report.read'],
  'GET /analytics/events': ['report.read'],
  'GET /reports/overview': ['report.read'],
  'GET /reports': ['report.read'],
  'GET /channel-spend': ['finance.read'],
  'PUT /channel-spend': ['finance.spend.write'],
  'GET /tickets/:id/refundable-orders': ['ticket.read','order.refund.request'],
  'GET /tickets/:id': ['ticket.read'],
  'GET /approvals/:id': 'approval',
  'GET /promo-links/:id/material': ['promotion.read'],
  'POST /promo-links/:id/material': ['promotion.write'],
  'GET /promo-links/:id/stats': ['promotion.read'],
  'POST /promotion-media': ['promotion.write'],
  'GET /promotion-media': ['promotion.read'],
  'GET /ledger': ['finance.read'],
  'GET /ledger/:id': ['finance.read'],
  'GET /orders/:id': ['order.read'],
  'GET /orders': ['order.read'],
  'POST /orders/:id/check': ['order.check'],
  'POST /orders/:id/refund-request': ['order.refund.request'],
  'GET /exports/orders': ['order.export'],
  'GET /people': ['person.read'],
  'GET /people/:id': ['person.read'],
  'POST /people/:id/coin-grant-request': ['person.coin-grant.request'],
  'POST /people/:id/member-grant-request': ['person.member-grant.request'],
  'GET /people/:id/compensations': ['person.read'],
  'POST /people/:id/adjust-request': ['person.adjust.request'],
  'POST /people/:id/qualification': ['person.qualification.write'],
  'GET /tickets': ['ticket.read'],
  'PATCH /tickets/:id': ['ticket.write'],
  'GET /approvals': 'approval',
  'POST /approvals/:id/decide': 'approval',
  'GET /audit-logs': ['audit.read'],
  'GET /entry-log-sites': ['report.read'],
  'GET /entry-logs': ['report.read'],
  'GET /entry-logs/:id': ['report.read'],
};

export function registerAdminRoutePolicies(app: FastifyInstance) {
  app.addHook('onRoute', route => {
    if (!route.url.startsWith('/admin/v1/')) return;
    for (const method of Array.isArray(route.method) ? route.method : [route.method]) {
      const effectiveMethod = method === 'HEAD' ? 'GET' : method;
      const key = `${effectiveMethod} ${route.url.slice('/admin/v1'.length)}`;
      const policy = adminRoutePolicies[key];
      if (!policy) throw new Error(`Admin route has no authorization policy: ${key}`);
      if (policy === 'public') continue;
      const previous = route.preHandler
        ? Array.isArray(route.preHandler) ? route.preHandler : [route.preHandler]
        : [];
      route.preHandler = [async req => {
        if (!req.admin) fail(401, 'ADMIN_LOGIN_REQUIRED', '请先登录');
        if (policy === 'session') return;
        if (req.admin.mustChangePassword) fail(403, 'PASSWORD_CHANGE_REQUIRED', '请先修改初始密码');
        if (Array.isArray(policy) && !policy.some(permission => canPermission(req, permission))) {
          fail(403, 'FORBIDDEN', '没有执行此操作的权限');
        }
      }, ...previous];
    }
  });
}
