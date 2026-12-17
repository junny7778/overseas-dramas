> 2026-10-23 更新：协议已简化为当前内容；未成年人购买确认及按版本同意接口仅保留旧客户端兼容，新客户端不调用。下文为此前审计记录，当前行为以 current-agreements-migration.md 为准。

# 06 接口契约交付核对

2026-10-15 独立核对，包含审计后实际修复结果。

原始实现未满足 06 第 744 行“由后端 OpenAPI 描述自动生成的请求、响应类型与调用客户端”：当时 OpenAPI 仅 19 项，类型与通用客户端均手写。审计后，小程序的 48 项 JSON 操作已补齐，并建立 `operation registry → OpenAPI 3.1 → openapi-typescript 7.13.0 类型 + 生成客户端` 的可重复链路。小程序调用点已完成迁移；管理端另有109项独立生成合同；供应商回调及二进制上传不能用这两组JSON操作来代表。

## 实际交付证据

| 项目 | 当前证据 | 核对结果 |
| --- | --- | --- |
| 小程序请求/响应/参数 schema | `packages/contracts/src/operations.ts`，48 项明确 DTO | 每项声明 method/path/body/response/query/params，原生兼容操作额外声明 header |
| OpenAPI | `packages/contracts/openapi/core.json` | 48 项，非原始 19 项；JSON Schema 的递归定义已搬到 components，未将 $defs 错当业务参数 |
| 生成类型 | `src/generated/openapi.ts` | 由固定版本 openapi-typescript 读取 OpenAPI；包含请求、响应、参数、递归 JsonValue |
| 生成客户端 | `src/generated/client.ts` | 从 OpenAPI operationId/path/method 生成 metadata，`call(name,{params,query,body})` 由生成类型约束，运行时仍在边界 parse |
| 小程序调用者 | `apps/miniapp/src` | 原 113 处路径+schema调用和登录已迁移按 operation 名调用；清除了 get/post/put/patch/remove 通配包装、页面/服务重复接口 DTO |
| 原生资料修改 | `updateMeNative` | 从合同发送 POST /me 与 `X-HTTP-Method-Override: PATCH`，不是页面自己拼路径 |
| 后端合同边界 | `apps/server/src/platform/operation-contracts.ts` | onRoute 安装请求/成功响应验证，并记录 expected/registered；新增运行时校验仍需全量回归通过 |
| HTTP 运行时 | `services/api.ts` | 仅负责 uni.request、基址、共享登录 Promise、401 一次重登重放、结构化错误和 token 更新 |
| 操作集合 | `apps/miniapp/evidence/contract-coverage.json` | literal 后端注册 48、映射 48、OpenAPI 48；missing/extra 均空 |

`node --import tsx apps/miniapp/scripts/audit-contract-inventory.ts` 可重复核对静态差集。它仅匹配 literal 路由；动态管理资源、别名和插件注册仍需服务器运行时注册表核对，不能以静态计数替代完整证明。

代码调用边界已由生成 operation 约束，保留的局部 Zod 仅处理本地缓存、待支付状态、微信返回参数及组件事件等界面边界。核心共享 DTO 可供内容缓存 parse；事件持久化直接复用 operation 输入 schema。没有用 unknown 通配响应填满操作数；分析事件属性是明确递归 JSON，支付 extraData 是供应商扩展字段，不能代替业务 DTO。

## 已修复的审计发现

- 原 core `PATCH /me` 昵称上限 20，与后端 80 不一致，且头像未声明 URL/长度；新合同与实际服务端校验一致。
- 原 core 建单 idempotencyKey 最小 1，与后端 8～100 不一致；已修正。
- 搜索 q/cursor、access codec、原生方法覆盖 header 已补入参数合同。products 读取首充状态需 Person，已从公开 security 集合移除。
- 手机绑定、重新认证、注销、协议版本同意、未成年人购买确认、真实互动状态、福利/订阅、收藏、反馈、上传预签名、进度及错误上报等原缺失 29 项已补齐。
- 请求 schema 使用 input 模式，不能把服务端有默认值的 imageUrls 当作客户端必填；递归 JSON 的 $defs 不能生成 required 业务字段。迁移类型检查暴露的这两项生成错误已在根生成器修复。
- 客户端快速投诉残留写死协议版本，已改取当前隐私协议真实版本；视频错误类型与后端补偿规则不一致，已统一 video_error。
- 付费确认路由在后端域拆分中一度缺失，集合检查已检出并恢复，最终静态差集为零。

## 验收边界和剩余工作

生成链路从显式 operation registry 导出后端 OpenAPI，再由 OpenAPI 生成类型和客户端；并非人工在生成客户端里维护另一份路径。registry 是 schema 权威源，OpenAPI 是代码生成的输入，需在架构记录中写明此方向及责任人。后端已新增统一运行时 hook 检查请求和成功响应；原各模块局部请求 schema 仍应逐步替换为同一生成版本，处理器内部也须使用这些类型。静态 DTO 与运行时 schema 不是二选一。

最终还需核对：

1. 服务器注册时导出实际 operation 表，CI 与 OpenAPI 比较；覆盖动态路由。每个响应经过合同校验，处理器 request/response 类型来自同一生成版本，并在处理逻辑使用该类型。
2. security 按真实服务端 Person 要求逐项审核，products 已更正为需 Person。Host/AppID/Referer 解析站点，任何客户端 siteId 均不能替代这一边界。
3. 错误体 `{code,message,requestId}` 已显式建模，但统一列出一组错误 HTTP 状态仍不等于逐操作错误语义齐全。须依据处理器补齐实际 405 等状态及业务错误码，并用集成路径验证。
4. `EpisodeSchema` 的 access/price/watched 仍 optional；选集操作实际上批量返回这些字段。后续宜为该操作收紧必填结构，避免服务端漏字段仍被兼容 DTO 接受。`orders`、`wallet/ledger` 当前最大 100 条且 nextCursor:null，不应生成不存在的游标请求能力。
5. 管理端已建立下述独立合同；支付/VOD/对象存储回调、二进制上传仍按各自供应商及短期签名合同核对。鉴权分别为角色/供应商签名/短期签名，不能强塞 Person bearer，不能以 `Record<string,unknown>` 返回宣称覆盖。
6. 固定 CI 顺序：OpenAPI lint → 生成 → 生成文件无差异 → 实际路由集合一致 → 双端类型检查 → 主要成功/错误响应合同测试。管理员越站、并发建单/扣币、手机号合并、过期协议、支付通知重放沿用真实集成测试。

本次小程序侧迁移 typecheck 已通过；H5/mp 构建、真实购买与工具回归结果见相应 QA 报告。生成文件存在或 48/48 操作集合相等，只能证明对应层面的交付，不能据此宣布整个产品的所有契约、设备能力和外部支付已验收。

## 管理端109项合同与实际SDK验证

管理端生成链现为 `server/platform/resource-contract.ts定义 + scripts/export-admin-openapi.ts真实业务模型 → openapi/admin.json → openapi-typescript类型 + generated/admin-client.ts`。14类资源分别展开form schema、list、create、update、archive，共70项；鉴权、用户360、审批、配置发布/回滚、财务/对账/转化、CSV导出和VOD任务等39项，共109项。每类资源都有具体请求与响应结构；配置和动态报表指标的扩展使用递归JsonValue。外部VOD browser SDK签名明确是opaque供应商字符串，未伪造二进制直传为后台JSON操作。

| 检查 | 实际结果 | 证据入口 |
| --- | --- | --- |
| 生成与漂移 | PASS | `pnpm contracts:generate` / `pnpm contracts:check` 同时覆盖core与admin文档、类型、客户端 |
| 后端注册路由覆盖 | PASS | exporter扫描server/src下admin字面量方法/路径，并展开`:resource`及admin listing表；遗漏描述直接失败 |
| 管理端调用迁移 | 完成 | `apps/admin-web/src/api.ts` JSON请求及CSV导出均通过`createAdminClient`，本地view Zod、token及401处理保留 |
| 强类型SDK真实HTTP | PASS | 严格域账号3002：typed login、me、站点list、动态剧目schema及CSV返回成功 |
| 白名单边界 | PASS | 未声明operation路径、绝对外部URL均在transport之前被拒绝，不发网络请求 |
| 类型和构建 | PASS | contracts build、server build、admin-web typecheck/build、contracts:check |

可重复命令（先配置本地ADMIN_PASSWORD，且服务已启动）：

```sh
QA_ADMIN_API_URL=http://127.0.0.1:3002 node --import tsx scripts/verify-admin-sdk.ts
```

最近实际输出为 `operations:109`、`typedLoginMeResourceCSV:PASS`、`unregisteredAndAbsolutePathsRejected:PASS`。该脚本仅登录及读取资料/CSV，不修改运营资源。

`call(operation,{params,query,body})` 使用生成类型约束；既有动态资源页面经`dispatch(method,path,body)`适配，dispatch按生成的109项方法/路径及声明query白名单匹配。动态dispatch不取代服务端请求schema、RBAC、站点授权与审批。扫描覆盖当前直接注册和已知资源/listing展开形式，不能替代将来插件任意动态注册的运行时核对。后台独立浏览器完整操作及隔离空库CI结果以QA最终报告为准，SDK smoke不等于所有业务路径完成验收。
