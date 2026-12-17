import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import type {AdminActor} from '@drama/contracts';
import {permissionCatalog} from '@drama/contracts';
import {Fault} from '../src/core.js';
import {adminRoutePolicies,registerAdminRoutePolicies} from '../src/platform/admin-route-policy.js';

test('every static route gate references a configurable permission', () => {
  const keys = new Set(permissionCatalog.map(permission => permission.key));
  for (const [route, policy] of Object.entries(adminRoutePolicies)) {
    if (Array.isArray(policy)) for (const key of policy) assert.ok(keys.has(key), `${route}: ${key}`);
  }
});

test('new admin routes cannot be registered without an explicit authorization policy', async () => {
  const app = Fastify();
  registerAdminRoutePolicies(app);
  assert.throws(() => app.get('/admin/v1/unprotected', async () => ({secret: true})), /no authorization policy/);
  await app.close();
});

test('policy gate rejects unauthenticated and unprivileged direct requests before handlers run', async () => {
  const app = Fastify();
  let actor: AdminActor | null = null;
  let invoked = 0;
  app.decorateRequest('admin', null);
  app.setErrorHandler((error, _req, reply) => reply.code(error instanceof Fault ? error.status : 500).send({}));
  app.addHook('onRequest', async req => {req.admin = actor;});
  registerAdminRoutePolicies(app);
  app.get('/admin/v1/orders', async () => {invoked++; return {items: []};});
  try {
    assert.equal((await app.inject('/admin/v1/orders')).statusCode, 401);
    actor = {id:'1',username:'test',role:'',siteIds:[],permissions:[],grants:[],authVersion:1,mustChangePassword:false};
    assert.equal((await app.inject('/admin/v1/orders')).statusCode, 403);
    actor.grants = [{bindingId:'1',roleId:'1',roleName:'订单只读',scope:'sites',siteIds:['1'],permissions:['order.read']}];
    assert.equal((await app.inject('/admin/v1/orders')).statusCode, 200);
    actor.mustChangePassword = true;
    assert.equal((await app.inject('/admin/v1/orders')).statusCode, 403);
    assert.equal(invoked, 1);
  } finally {await app.close();}
});
