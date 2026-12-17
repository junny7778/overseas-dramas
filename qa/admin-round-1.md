# 后台浏览器验收第1轮

时间：2026-10-15 18:13（Asia/Singapore）。入口：http://127.0.0.1:5174。使用系统 Google Chrome + 项目 @playwright/test，实际Vite页面与实际代理，不mock后端/会话。

执行：`node qa/admin.acceptance.mjs`。关卡：REJECT（2项）；真实登录及后台CRUD/审批/RBAC等待后端，不计通过。

| 测试 | 结果 | 证据 |
| --- | --- | --- |
| 初始登录页与标题 | PASS | evidence/admin/report.json |
| 1365宽布局 | PASS | evidence/admin/login-1365.png，卡宽440，左右462.5/902.5，无水平溢出 |
| 375宽布局 | PASS | evidence/admin/login-375.png，卡宽343，左右16/359，无水平溢出，已人工查看 |
| JS运行异常 | PASS | pageerror=[] |
| 空账号/密码必填 | REJECT | evidence/admin/login-empty.png；空表单点击“登录”仍POST /admin/v1/auth/login，没有本地必填拦截 |
| 服务异常提示 | REJECT | evidence/admin/login-error.png；无后端时代理返回500空响应，页面展示英文JSON解析异常而非可操作提示 |

## 返工要求

1. App.vue登录提交前验证非空账号和密码，展示“请输入账号/密码”等具体提示；登录仅提交账号和密码，不再要求动态口令。
2. api.ts处理非JSON、空响应及网络不可达，中文说明服务暂不可用/请稍后重试，不将JS解析错误原文呈现给用户；保持页面/输入和可重试按钮。
3. 修复后重跑同脚本。报告只覆盖登录与布局，不能声明后台功能完整。

## 返工重测

2026-10-15 18:14（Asia/Singapore）重新以同一系统Chrome执行脚本：6项全部PASS。空表单显示“请填写账号和密码”且不发HTTP；代理500空响应显示“服务暂时不可用，请稍后重试”。测试消息匹配修正为接受“请填写”这一等价必填提示，其余断言不变。最新JSON/截图已更新。此PASS严格限定登录页与布局，未包含真实后台登录及业务工作流。
