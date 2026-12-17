# RBAC verification

验收结果：PASS（2026-10-20）。后端 RBAC 验收 21/21，通过三项关联数据库回归；浏览器 8/8；主负责人另行执行授权、路由策略、模板与导出专项单测 16/16。服务端、管理端类型检查，模块依赖边界与生成接口契约检查均通过。问题修复后已重测，无已知阻塞项。

当前本地开发库已应用迁移 037，新增六张授权表的访问权仅授予现有 admin 域账号。旧账号保留指定站点语义，未自动扩大为全部未来站点。开发服务已复用并确认账号页正常读取；本地只读烟测截图为 `qa/evidence/rbac/local-accounts.png`。未部署，未执行用户端全量回归。

测试服务、独立测试库和临时数据库用户已清理，未删除既有开发数据。

末轮界面检查补充通过：角色成员与生效范围展示、新建账号不提供未实现的状态选项、切换角色默认收敛为指定站点并清空旧范围。此轮只读操作没有保存业务数据，证据见 `qa/evidence/rbac/ui-final-smoke.json`。

## Reproducible acceptance

`qa/rbac.acceptance.test.ts` runs real Fastify routes with an isolated MySQL database, an isolated database account per business domain, and the normal RBAC/domain code. It never seeds or changes the development database. The uniquely named `rbac_qa_*` database and generated accounts are removed in `finally`.

```sh
RBAC_QA_ADMIN_URL='<test-maintenance-connection-url>' pnpm exec tsx --test qa/rbac.acceptance.test.ts
```

The local Docker mapping at verification time is port 23306; environments using the compose default should use 13306. `RBAC_QA_REDIS_URL` can select the Redis endpoint; the default is local DB 14. No Redis flush is performed. The test initializes only MySQL migrations, not external service schema or development fixture scripts.

Output: Node TAP and `qa/evidence/rbac/acceptance.json`. A passing result requires all assertions to pass; an empty evidence list is not success.

## Acceptance matrix

| Scenario | Expected result | Mechanism |
|---|---|---|
| Site editor on A, finance reader on B | Cannot edit B or read finance A | HTTP + per-domain MySQL |
| All-site viewer; create later site C | C visible without modifying binding; edit C forbidden | HTTP + fixture insert |
| Ordinary user directly calls RBAC/legacy account APIs | Forbidden | HTTP |
| Order reader A, exporter B (export implies read B) | List contains A/B; CSV only B | HTTP + real orders |
| Refund request against foreign order | Forbidden using stored ownership | HTTP |
| Refund approver A attempts other type, B, self request | Forbidden; allowed same-type A request succeeds | HTTP + approval persistence |
| Disable role/edit permissions | Existing token loses rights on next request | HTTP |
| Force sign-out | All old sessions invalid, unchanged password still authenticates | HTTP |
| Reset password | Old sessions/password invalid; reset token gated until own password changed | HTTP |
| Modify own protected administrator | Denied; management remains reachable | HTTP |
| Unknown permission/invalid site/platform-only scope/stale version | Rejected without partial writes | HTTP |
| Authorization audit | Operations persist; raw passwords/tokens absent | Database audit read |

## Limits

This suite exercises backend permission behavior, not visual UI acceptance, production deployment, or consumer playback/payment journeys. Those should not be reported as passed from this suite. Some setup fixtures intentionally use maintenance access to establish known states; all tested API calls use restricted domain pools. Worker replay is verified in a second isolated zero-site database: a merchant change is requested/approved through HTTP, a simulated domain database outage leaves it approved and retrying, the reviewer is disabled through HTTP, and replay completes exactly once after the database is restored. Concurrent protected administrators attempting to disable each other are covered: exactly one succeeds and an active protected administrator remains.

Additional verified cases cover person-detail asset masking and nested scope intersection, separate configuration/basic metadata permissions, publication and rollback, copy source/target grants, atomic mixed-site batch denial, media upload denial, full merchant bill coverage, migration initialization idempotency, and concurrent last-administrator protection.

The existing agent numbering/pagination, site draft/publication/rollback, and drama-resource pagination database tests now use the same isolated harness and explicit RBAC fixture roles. Run with `STUDIO_DB_TEST=true` plus `RBAC_QA_ADMIN_URL`; they no longer create incomplete temporary tables in the development database.

The inactive-role case also removes all role permissions: disabling an existing account with its unchanged inactive binding succeeds; assigning that inactive role to a new account or expanding its old scope fails. Explicit legacy migration tests preserve old administrator site selections, restrict migrated operations platform capabilities, and verify restart cannot recreate removed account grants.

Final backend transcript: `qa/evidence/rbac/backend-final.log`. Browser acceptance is maintained independently in `qa/rbac-ui.browser.mjs` and `qa/evidence/rbac/browser.json`.
