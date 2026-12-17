# 后台HTTP合同

`pnpm contracts:generate` 同时从小程序操作清单与 `scripts/export-admin-openapi.ts` 生成 `openapi/core.json`、`openapi/admin.json`、OpenAPI TypeScript及客户端。`pnpm contracts:check` 重算并拒绝文档、类型或客户端漂移。

后台合同目前109个操作：14类资源分别展开schema/list/create/update/archive共70个，另39个真实业务操作。资源输入直接取server/platform/resource-contract定义；后台业务明确建模身份、审批、账本、工单、配置版本、成本、报表、账单和点播任务。配置与动态指标扩展仅使用递归JsonValue；外部点播SDK签名明确为供应商opaque字符串，二进制直传不伪装为本后台JSON接口。

`createAdminClient(transport)` 提供编译期按操作名约束参数/响应的 `call()`，以及适配现有动态资源页面的 `dispatch()`。dispatch仅允许生成清单中的方法和路径，拒绝外部URL与未声明query参数。网络适配在admin-web/src/api.ts；鉴权、401会话失效、API错误和页面Zod视图解析仍集中在该适配边界。CSV导出亦经生成客户端。

客户端不替代服务端权限及业务校验。后台敏感命令仍由服务端校验站点、权限、审批和幂等凭据；动态dispatch的body必须经服务端严格schema验证。新增后台路径需要补exporter相应明确模型，重新生成后调用。
