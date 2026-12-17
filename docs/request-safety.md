# 请求身份、限流与只读边界

## 客户端IP

Fastify保持trustProxy=false，Host与协议不取自客户端转发头。platform/client-ip.ts单独解析用于限流与审计的request.clientIp：默认TRUSTED_PROXY_CIDRS为空时仅用socket地址；非空时按数字IP/CIDR从右向左剥离可信代理，到第一个不可信地址停止。IPv4-mapped地址归一IPv4，IPv6归一标准表示；拒绝/0、别名、非法地址及过长链。可信socket携带非法XFF返回400；不可信直连的XFF被忽略。

CVM nginx以proxy_add_x_forwarded_for追加真实socket地址，保留原Host，覆写X-Forwarded-Host并清理Forwarded/X-Real-IP。配置必须准确包含Docker宿主网关及CLB真实代理网段，禁止信任整个互联网。生产API与ingest缺少显式可信代理配置时拒绝启动。这样无需把站点识别也交给转发头；相比开启全局trustProxy，Host边界与IP边界保持独立。

## 请求控制

Redis Lua原子INCR+TTL。一般请求每IP/路径每分钟300次；登录、下单、解锁、签到、订阅领奖与绑定手机使用操作组，避免换集号绕过。同一Person/操作组每分钟300次，跨站跨IP共用；登录Person必须来自可信微信code换取结果。IP检查先于站点/会话认证，错误token也消耗配额；健康接口不经过Redis限流。

每个完成请求记录request_id/site_id/person_id/client_ip/status，未鉴权字段为null。后台登录审计也使用canonical clientIp。原始凭证、手机号、支付密钥不进入请求日志。

## 领奖风险

小程序生成随机安装标识，持久存于本机并通过X-Device-Id传送；不读取硬件指纹。生产领奖必须提供标识，开发兼容旧测试客户端。服务端只保留带用途前缀的HMAC，不存原文；成功发奖同一事务记录device/day/Person，UTC+8同日3个不同Person触发唯一疑似风控标记。幂等重放不增加人数，0奖励不计。标记不自动冻结或拒奖，避免把可重置的客户端标识当强身份。注销清Person关联记录，定时任务清理30天前记录。

## 数据库读取

provision-domains生成7个域账号及catalog_read、engagement_read两个只有各自域SELECT权限的账号。MYSQL_CATALOG_READ_URL/MYSQL_ENGAGEMENT_READ_URL可指向真实只读副本，本地指向同库不同账号用于权限测试；未配置时回主库，不隐藏已配置副本的连接错误。

目录/剧目详情/剧集列表与历史只读路径经readRows，只接受静态SELECT并拒绝锁定读/导出语句。钱包、订单、账本、权益、站点发布配置和播放鉴权保持主库。历史先落Redis待写进度，该次读取强制主库；其他历史读取副本仍用主库删除墓碑防复活。副本延迟对非资产列表的实际影响需真实云环境验收。

## 启动与就绪

生产启动与就绪检查读取全部SQL迁移记录，并用7域各自账号读取所属表，缺迁移/权限不授ready；随后检查MySQL/Redis/ClickHouse。job账号仅额外得到迁移元数据SELECT，不得到DDL权限。

微信stable_token刷新在进程内合并同AppID请求，并用Redis owner锁协调多个进程。只有仍持有锁的请求能提交token，释放也校验owner；失败可重试，等待有上限，不能覆盖较新token。对外provider函数允许测试替换为本地HTTP协议服务，不开放任意生产代理地址。

参考：[nginx代理请求头行为](https://nginx.org/en/docs/http/ngx_http_proxy_module.html)、[ipaddr.js地址解析](https://github.com/whitequark/ipaddr.js/)。真实CLB网段与转发行为仍须云端核对，通用解析实现和本地链路验收已经可以独立完成。

## 目录缓存与凭证输出复核

公开目录行、剧目详情与剧集配置走Redis 300秒缓存，并合并同进程并发回源。键包含站点ID、主库已发布版本、主库catalog revision及查询/池ID摘要；不存Person权益、钱包或签名播放地址。冷缓存填充先探测只读连接的catalog revision，仅与主库键版本完全一致时才读副本；滞后或缺失时从主库填充，避免把旧内容固定到新缓存键。已配置副本的连接错误仍直接暴露。目录CRUD与媒资ready在所属SQL事务内增加revision，不能发生业务提交成功却未失效的窗口；首页缓存也带同一版本。站点发布改publishedVersion，其他全局变更改catalog revision。过期版权、当前可见池还会在消费缓存时检查；正式播放鉴权仍读主库。

站点进程缓存为60秒，每次请求仍从身份主库检查active及草稿/发布版本；新发布、停用或元数据改动立即绕过旧缓存。返回深拷贝避免跨请求修改污染，AppID来源验证每次执行。

域账号生成在任何数据库账号变更之前验证输出路径；写入提交时再次校验。生成连接串的凭证使用RFC3986编码，防止shell加载时将特殊密码解释为命令；移除不参与数据库连接的query/hash。凭证输出使用同目录0600临时文件、文件fsync、原子rename与目录fsync，既有0644文件会被600新文件替换。拒绝符号链接、硬链接、非所属文件和其他人可写目录。合并账号注销沿已完成祖先调用资产域设备清理，只删除相应Person关联，不删除其他人的记录。
