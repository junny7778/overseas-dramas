# 后端本地开发

Node 24、pnpm 10；Fastify 5 + TypeScript，数据库为真实MySQL 8，Redis与ClickHouse分别处理会话/缓存/进度和事件。金额分、币整数、ID字符串。对外HTTP合同见根docs/api-contract.md。

从工程根运行：

```sh
set -a
source .env.example
set +a
export QA_SECRET=local-development-qa-secret-2026
pnpm --filter @drama/server migrate
pnpm --filter @drama/server seed
pnpm --filter @drama/server dev
```

`pnpm --filter @drama/server build` 编译；`typecheck` 静态检查；`test` 运行边界及安全测试。可额外设置 `QA_API_URL=http://127.0.0.1:3000` 运行真实HTTP健康检查。根 `qa` 有独立测试人员维护的真实HTTP与数据库资产断言。

连接变量与根.env.example一致，支持DATABASE_URL（或MYSQL_URL）、REDIS_URL、CLICKHOUSE_URL、CLICKHOUSE_DATABASE、CLICKHOUSE_USER、CLICKHOUSE_PASSWORD、PHONE_ENCRYPTION_KEY、PHONE_HASH_KEY、CDN_SIGNING_KEY、ADMIN_PASSWORD。所有密钥至少32字符，后台密码8～32位，必须包含大写字母、小写字母、数字和特殊符号。生产禁止DEV_ADAPTERS，HTTP/微信支付需HTTPS，正式密钥经部署注入。

开发seed有两个站点：

| Host | AppID | agent |
| --- | --- | --- |
| localhost | wx-development-site-a | 1 |
| site-b.localhost | wx-development-site-b | 1 |

请求必须以对应Host访问；小程序Referer存在时必须匹配站点AppID，生产要求Referer。开发自动身份仅 `DEV_ADAPTERS=true` 且非production允许：POST `/api/v1/auth/login` `{"code":"dev:qa:唯一身份"}`；手机号 `{"code":"dev:13800138000","agreementVersion":"2026-10-v1","sharedConsent":true}`。接口从Host识别站点，不接受任意客户端siteId。登录使用不可猜测token，服务端Redis滑动7天；自动合并后返回新token并吊销来源会话。

seed ID：剧1001；免费集1101、付费集1102/1103（每集10K币）；币包2001（600付费币+60赠币），会员2002（30天）；有效推广链接4001；开发商户3001。测试媒资不代表版权/生产视频；根UI seed和媒体服务可追加原型素材与签名Range视频。

后台账号 `admin` / `operations` / `support` / `finance` 共用开发ADMIN_PASSWORD。权限由服务端独立Bearer会话校验，角色默认拒绝；后台数据查询、操作均检查授权站点。后台登录只校验账号和密码；历史不合规密码验证通过后必须先修改密码。密码scrypt；后台审计记录不含密码、支付私钥。敏感写入走审批，发起人与审批人必须不同；worker执行批准的退款/身份合并。直接改商户和站点价格覆盖会返回 `{id,status:'pending',approvalRequired:true}`。

## 开发验收接口

只在非production、DEV_ADAPTERS=true时注册。全部要求 `X-QA-Secret` 精确匹配环境QA_SECRET；生产没有这些路由。

- POST `/dev/qa/pay` `{orderNo,status:'PAID'|'UNPAID'|'CLOSED'|'REFUNDED',notify:boolean,amountFen?:number,merchantId?:string}`：开发供应商状态，返回 `{ok,body,signature,notifyPath}`。`notify:false`只写供应商状态，后续真实订单check主动查询；`notify:true`通过应用实际验签回调路由注入。交易号对同单固定，适合重复通知与并发查单。可以用错误金额/商户验证拒绝入账。
- POST `/pay/notify/:merchantId`：开发供应商要求 `X-Pay-Signature=HMAC-SHA256(JSON.stringify(body),开发商户notifySecret)`；正式微信要求微信完整签名头与原始请求体；回调独立于用户站点鉴权。仅可信支付结果统一调用同一个幂等资产入账事务。
- GET `/dev/qa/snapshot/:personId`：返回wallet/lots/ledger/entitlements/orders真实SQL快照，供勾稽。
- POST `/dev/qa/fixture` `{personId,lots:[{kind:'paid'|'bonus'|'reward'|'adjust'|'merge',amount,expiresAt?:ISO}],memberDays?:number}`：经正式资产credit接口在MySQL事务准备独立验收身份，含过期赠币、扣减顺序、会员测试。

请只用独立qa身份，不把开发fixture作为生产操作入口。

## 事务与恢复

资产域按Person钱包行锁串行；扣币、批次消费、流水、永久权益、outbox同事务。即将过期批次优先，永久币最后；过期在消费前及worker清理。供应商回调与查单共用applyPayment；金额、商户、渠道号在服务端验证；闭单迟到真实支付可补偿。幂等键限定Person，键复用不同商品/站点409。

退款原商户快照；仅供应商退款成功后扣回来源批次及会员来源有效期，已消费币形成debt并冻结消费。会员观看不写永久单集权益。身份冲突审批后先冻结、异步资产事务搬移、退回重复单集实际有效批次，再切换锚点/会话；任务重试幂等。流水历史不可改写。

## 当前明确限制

- 第三方半屏供应商未选择，正式adapter明确503，禁止自动退回开发支付；官方微信v3备用adapter已有签名/验签/解密/查单/退款实现，须正式配置并真机验证。
- 工单附件开发模式已通过真实HTTP签名PUT/GET及文件内容校验；正式配置COS_BASE_URL/COS_SECRET_ID/COS_SECRET_KEY后签发腾讯COS PUT/GET，外部COS权限与正式上传尚待联调。未配置正式存储明确503。
- 正式版权媒资、CDN签名协议、AppID、商户、订阅模板和主体协议仍需部署资料。默认协议仅开发初稿。
- 微信订阅消息已有正式API适配和开发可观察回执；授权次数、日限额和发送幂等已由本地真实域账号验证，正式模板和微信真机发送仍待联调。渠道成本/报表、真实CSV账单导入与幂等核对已有本地数据库验收，正式供应商账单获取待接。5000QPS、真实生产进程崩溃恢复和真机支付退款尚未验收。

health/live检查进程；health/ready实际探测MySQL、Redis、ClickHouse。API/ingest/worker按ROLE独立运行；日志有requestId，错误响应 `{code,message,requestId}`。

## 严格域数据库运行

迁移、seed使用独立维护凭证。先以MYSQL_ADMIN_URL配置拥有授权权限的本地账号，再运行 `pnpm --filter @drama/server provision:domains`；程序将七个域账号URL写入权限0600的 `apps/server/var/domain-env.sh`，不在日志打印密码。随后source该文件再启动API/worker。文件将MYSQL_URL设为job低权限账号，ENFORCE_DOMAIN_DB=true，七个域连接不得回落维护账号。production还禁止MYSQL_MAINTENANCE_URL；开发只有X-QA-Secret保护的fixture能使用维护连接。

域矩阵见src/platform/domain-db.ts：跨域业务调用只能经公开模块API；analytics只读必要v_analytics_*视图，账本/消费/冲销记录仅SELECT与INSERT。修改表后重新provision，权限修改期间应暂停验收。资源退出统一closeResources，关闭全部连接池。

## 持久对象和协议

头像和反馈图片存储稳定对象URL；返回给客户端/后台时按对象key重新生成短期阅读签名。上传凭证依旧15分钟，仅本人对象允许关联。正式COS读取链接到期后客户端重新获取资料，服务端重签。协议五类开发草稿和官方来源说明见docs/agreement-draft-sources.md，默认seed不覆盖已存在版本。

API的48个小程序操作在请求/成功响应处运行共享schema验证，启动时检查路由清单覆盖。错误保持code/message/requestId。新增接口须同步contracts操作清单并重生OpenAPI及客户端，不能绕过边界校验。

### 视频清晰度与点播模板

一期 MP4 档位为 720p H.264（视频上限 1,200,000bps）/H.265（800,000bps）以及弱网 540p H.264（900,000bps）/H.265（600,000bps）。540p 的码率是本项目低于 720p 上限的工程配置；06 仅规定其分辨率。使用腾讯 `ResolutionAdaptive=open, Width=0, Height=720/540`，Height 表示短边最大值；低分辨率源不虚构实际尺寸。模板 CBR、AAC64kbps、MP4，H.265 使用官方 hvc1 标签。

```sh
# 无云调用，预览完整四档模板
pnpm --filter @drama/server exec tsx src/prepare-vod-templates.ts --plan
# 需已授权的腾讯配置；真实创建/复用模板和任务流，输出0600私有配置文件
pnpm --filter @drama/server exec tsx src/prepare-vod-templates.ts --apply --output /absolute/private/vod.env
```

调用账号需要对应 VOD 模板查询/创建权限。已有同名模板或任务流与目标配置不符时拒绝覆盖；重复运行复用已验证 Definition。将生成的 `VOD_PROCEDURE`、`VOD_PROFILE_DEFINITIONS` 合入生产 KMS 配置，不能把云密钥提交仓库。`TENCENT_SESSION_TOKEN`（兼容 `TENCENT_TOKEN`）随临时凭据传递。模板准备成功并不代表真实视频已经完成转码；正式账号、地域业务开通、真实上传/任务流产物仍须云端验收。

上传完成和 VOD 事件通过 `DescribeMediaInfos` 的 Definition、MP4 封装、视频流 Codec/Width/Height/Bitrate 选择档位，按实际视频码率 bps 校验（不把含音频的总码率误作视频码率）。四档齐备才发布新云媒资；尚未齐备保持 processing，worker 后续重查。`media_asset.renditions` 保存实际档位；旧 h264/h265 URL 和本地开发上传仍可用，未知档位明确返回 `quality:null`、`availableQualities:[]`，不声称本地单编码文件已有云端四档。

`GET /api/v1/episodes/:id/access?quality=540p&codec=h265` 返回已授权的对应签名 URL；`quality` 默认720p，codec默认h264。POST unlock 接收相同可选 body 字段。优先请求档位和编码，其次同档 H.264，再其他已存在档位；返回 playback.quality 始终表示实际选择，availableQualities 列出实际可选档位。切清晰度应重新 GET access，不重新解锁；locked 的 playback 始终 null。

官方依据：[创建转码模板](https://cloud.tencent.com/document/api/266/33773)、[创建任务流模板](https://cloud.tencent.com/document/api/266/33897)、[查询转码模板](https://cloud.tencent.com/document/api/266/33769)、[官方 SDK VideoTemplateInfo / MediaVideoStreamItem](https://github.com/TencentCloud/tencentcloud-sdk-python/blob/master/tencentcloud/vod/v20180717/models.py)。
