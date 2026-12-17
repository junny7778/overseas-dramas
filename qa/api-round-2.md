# HTTP黑盒首次有效轮

时间：2026-10-15（Asia/Singapore）。真实API http://127.0.0.1:3000、真实MySQL/Redis；开发微信/支付适配器明确隔离，不作为真实微信或付款验收。

执行：`QA_FIXTURE_FILE=qa/fixture.local.json QA_SECRET=<开发测试密钥> node --test --test-reporter=tap qa/api.acceptance.test.mjs`。

关卡：REJECT。原始证据 `qa/evidence/api-round-2.tap`：19组11通过、8失败。8个失败并不代表8个独立根因。

| 结论 | 实际行为/复现 | 处理 |
| --- | --- | --- |
| REJECT SITE01 | 未知Host返回404而非403；独立curl错误AppID Referer返回200 | 后端已收到，需同开发站点也拒绝错误AppID |
| REJECT ACC01/ACC02/SITE03/ID03前置 | 免费1101/access、付费1102/access及unlock全部400 VALIDATION_ERROR；导致并发与跨站未进入实际行为 | 源码Date传str()解析器疑为根因；正式以重测结果确认 |
| REJECT TOOL02 | 保存dedupe/uuid收藏被400拒绝，服务端enum却是calculator/date/bmi等非本产品功能 | 需统一6实际工具ID；不能改测试去收藏错误产品工具 |
| REJECT SUP02 | 201字投诉返回200和真实工单号 | 需200字及5类内容/付费/播放/侵权/其他，协议门禁继续测试 |
| BLOCKED ADM05 | 后台路由尚未注册404 | 已知后台仍实现，不标成鉴权通过 |
| PASS ORD03 | 10次开发支付通知与主动check并发仅1份币到账 | 内部入账幂等通过；不代表供应商真实验签/支付通过 |
| PASS 其余 | 伪造身份拒绝、缺token/伪token401、新人A、ad方式拒绝、签到重复只奖一次、订单幂等/越权、跨站token隔离、令牌重放不再次链接、有效推广持久B、共享不同意拒绝 | 详细断言见脚本，仍有后续边界需补 |

最初 `api-round-1.tap` 的19失败来自测试harness：Node24 fetch忽略Host头，全部请求走IP Host。QA用curl交叉确认后将harness改为node:http，实际Host准确传递，再执行本轮。该首跑不作为产品故障或通过证据。

已新增待运行：赠币顺序与过期+快照勾稽、会员不生成永久权、坏签名/错金额不入账，共22组。后端修复后将重跑；不能以修改断言规避真实差异。
