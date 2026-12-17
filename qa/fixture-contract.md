# QA 黑盒测试 fixture 合同

测试只使用隔离数据库与开发适配器。生产不得接受 dev 身份、模拟付款或 fixture API；缺实际执行条件记录 BLOCKED，不能跳过后汇总全PASS。

## 最小可执行配置

`QA_FIXTURE_FILE` 指向 qa 目录中不提交密钥的 JSON，结构如下。baseUrl可由QA_BASE_URL覆盖。

```json
{
  "baseUrl": "http://127.0.0.1:3000",
  "siteA": {"host":"待后端确认", "appId":"待后端确认"},
  "siteB": {"host":"待后端确认", "appId":"待后端确认"},
  "dramaId":"待确认",
  "freeEpisodeId":"待确认",
  "paidEpisodeId":"待确认",
  "otherPaidEpisodeId":"待确认",
  "coinProductId":"待确认",
  "admin": {"username":"待确认", "password":"通过环境或本地文件注入"},
  "operator": {"username":"待确认", "password":"通过环境或本地文件注入"},
  "support": {"username":"待确认", "password":"通过环境或本地文件注入"},
  "finance": {"username":"待确认", "password":"通过环境或本地文件注入"}
}
```

## 需要的受控准备能力

可使用明确开发路由或后端提供的独立fixture命令，均不得在生产运行。测试用公共HTTP完成行为操作，真实数据库快照用于独立验证持久状态。

- 给独立 `qa:<runId>:<case>` 身份绑定测试手机号（/phone/bind的dev code已有合同）。
- 一人两个站点经手机号或跳转令牌绑定，同一Person；两用户token不可互读订单。
- 充值商品足够至少1000币；支付适配器可“供应商已付款待通知”，然后HTTP回调与主动check并发。
- 支付模拟必须复用生产入账函数与真实MySQL事务，不能直接改余额。提供正确回调生成方式、错误签名/金额/商户的请求格式。
- 过期顺序专用用户：付费永久100、近期过期赠币100、远期赠币100、已过期赠币100；单集价格150；预期扣完近期100+远期50，永久100未动，余额150。可由真实DB seed设置时间，不需要全局改系统时间。
- snapshot含person、wallet、coin_lot、coin_ledger、episode_entitlement、member_period、order、job，输出仅测试用户并脱敏。
- 并发50同集必须是真HTTP与真实DB，不用app.inject或mock repo代替。
- 后台operator仅授权siteA；support不能改商品/商户；finance不可自批退款/调账；匿名和前台token不能调用后台写接口。

实际路由与fixture命令以后端README为准。QA脚本不发明未实现路由作为通过依据。
