# 一期通用工程补齐独立审计

2026-10-16：本轮本地独立最终关卡PASS；正式外部总关卡BLOCKED。唯一当前完整证据`verify-1792086326139-11980`：98阶段、42套件257测试、服务端23测试、24浏览器126场景PASS，0失败/0跳过；575文件首尾及当前指纹一致，清理完成。详见[current-verification.md](current-verification.md)。旧失败历史不拼接为新通过。

## 原始要求及独立证据

| 要求与此前缺口 | 现在实际实现与独立验证 | 当前边界 |
|---|---|---|
| 06 §3/§12/§14 一期 CVM、ASG、CLB，而非 K8s | `infra/cvm` 三角色 Compose、发布回滚、摘挂流、批次停止；`cvm` suite 原 14 项及本轮加强 raw env/tmpfs/真实容器验证；`cloud-protocol` suite 实际 Linux root CLI + 本地 HTTP 独立校验 CAM/TC3/KMS/ASG/CLB | 云实例规格、路由、扩缩、故障恢复须真实资源验证；本地执行器替身不证明云部署 |
| 可信代理与 IP 限流 | `proxy` 6 项 + `proxy-nginx` 2 项：实际 Fastify/Redis、真实 nginx；不可信 socket 忽略伪造头、可信多跳从右扫描、IPv4/IPv6/映射 CIDR、恶意左侧 XFF 不绕限流 | 信任网段的真实值及部署链仍须云侧核验 |
| 06 §9 Person + IP 双限流 | `security`：真实已认证 Person 换 IP/换集仍第 301 次被拒；微信可信解析后 login 按 Person 限制；无效 token 在鉴权前计 IP | 300/min 为本项目配置规则，不等同原文固定阈值或性能证明 |
| 06 §9 设备异常领奖 | `security`：实际 MySQL 三个 Person 同安装 ID 成功领奖后产生唯一 HMAC 风险标志；重复签到不重复 claim；不存原始 ID、不自动拒第三人奖励；生产缺 ID 拒绝 | 安装随机 ID 不是硬件指纹，不声称识别重装/跨设备真人 |
| 06 §10 日志、支付回调与首帧/云资源报警 | 原请求完成日志包含 request/site/person/client IP；`security` 实际事件/失败回调检查计数；`cloud-protocol` 真实 Monitor TC3、同小时 7 日均值及缺样本原子保旧；`observability` 实际 promtool + Prometheus→Alertmanager→生产 webhook firing/resolved | 真实云资源指标 ID/权限、长期告警通知接收需配置；加速本地告警时序不代替生产时间窗 |
| 06 §9 每日完整备份 + binlog 至少 7 日及恢复 | `backup` 实际自有隔离 MySQL：加密完整备份恢复 1 行；后续 binlog/PITR 恢复 2 行且不受另一库写入干扰；篡改拒绝、原库不变；7 日保留前锚点及链 | 本地 Docker 真实恢复不证明异地存储耐久性或生产 RPO/RTO |
| 06 读写分离 | `replica` 8 项（含真实独立滞后 reader 旧 revision 不得污染新缓存 key、追平后使用 reader）：真正 SELECT-only 两域账号拒写/越域、目录和剧集列表真实走读池、钱包及播放鉴权走主库、刚 flush 历史强制主库、删除墓碑优先、危险 SELECT 拒绝 | 本地读池接同数据库，不宣称复制延迟/云故障切换已验 |
| 04 播放断网后保持原集续播 | `network-recovery.browser` 7 项实际 Chromium 离线暂停/上线重新签 URL、原秒数恢复且 unlock 不增加；主播放器与 Feed 均手动暂停不抢播、销毁/离开 Tab 后不恢复 | 真机视频解码/微信后台行为另验；已发现并推动修复真实 H5 navigator.connection 分支缺陷 |
| 06 §14 5000 QPS 验收与 10000 QPS 生存标准 | `load-smoke` 实际 k6 四类业务 2 次/秒 12 秒全成功；两种高压 profile 无授权/身份/IP 池均在发压前拒绝 | 低压通过只证明工具和业务线路，绝不授予 5k/10k 性能 PASS；真实容量为外部部署验收 |
| 云配置和生命周期缺少可运行接入 | `cloud-protocol`：真实 CAM 临时凭证与 KMS Encrypt/Decrypt 多块往返，生成文件 root 0600、代际原子切换，错误/过期保旧；持久加密/哈希 key 改变拒切，等值别名允许；ASG 完成回执需要同实例同 hook 确证；CMQ 签名→TAT 隐藏参数→确认成功才 ACK，失败不 ACK | HTTP 服务为独立协议夹具，不能代替供应商账号实际授权、实例事件投递 |
| 启动就绪及微信 token 合并 | `startup-database` 3 项实际迁移/域权限检查；私有事务缺迁移时 live 200 / ready 503，回滚不影响共享库。`wechat-token` 3 项实际 Redis + HTTP，40 调用/两 client 仅 1 取 token、失败释放、过期旧 owner 不写旧 token/不删新锁 | 微信供应商 seam 为 loopback HTTP，不是真实微信发 token |
| 外观缓存与发布入口预检 | `appearance-cache` 纯 5 项 + 浏览器 4 项，真实缓存先显示、真实响应随后刷新，只保存展示字段，跨 AppID/TTL/异常时钟拒绝。`release-preflight` 3 项实际 HTTPS/受信 CA/SNI/Referer/运行时合同，错 AppID、证书、HTTP、跳转拒绝 | `wechatUploadPermission=not_verified` 始终明确；未进行真实 preview/upload |

详细输出均在 `qa/evidence/<suite>.tap` 或对应浏览器 `report.json`。最终结果以新整链 manifest 动态发现的套件/断言、源码首尾 hash 和清理结果为准；表中局部 PASS 不是整体一期交付通过。

## 分类结论

- **已实现且本地独立有行为证据**：上表所列通用工程能力，局部测试证据已落盘，仍需最终整链合并关卡。
- **可本地开发的已确认缺口**：集中复核的 L1–L6 六项现均已实现并局部独立 PASS，下表保留旧行为与新证据。当前没有仍未关闭的已确证一期本地编码缺口；已通过本轮新空库整链，不沿用旧SHA。
- **只有外部条件才能验证**：真实微信 AppID/UnionID 与真机、正式第三方支付供应商协议/实单/退款、真实云 CAM/KMS/CVM/CLB/ASG/通知投递与网络、正式监控资源与通知接收、生产备份异地与恢复指标、授权部署容量 5k/10k 测量、真实媒体插件与防护、渠道投放实际回传及合规材料/审核。

账号只决定真实接入值和外部验证，不再作为通用工程未实现的理由。

## 本轮最后返工记录（均已局部独立 PASS）

- **CLS**：`cloud-protocol` 总 20 项，新增四项实际生产 CLI/TC3 协议。用实际 Pino 完成日志包成 Docker json-file 外壳，运行安全字段桥、checkpoint、inode 轮转和符号链接拒绝；真实 prepare 输出 0600、request/site/person 索引映射；topic/logset 错配不写，创建后索引失败重试复用 ConfigId，新主题索引不存在时仅对应错误码走 CreateIndex。实际腾讯 CLS 投递依然 `not_verified`。独立核对 [腾讯官方 CreateConfig](https://www.tencentcloud.com/zh/document/api/614/42813) 的 Path 含文件名、JSON 文件日志与 Output 主题参数；本地协议夹具不替代服务端授权/投递。
- **目录缓存**：`replica` 8 项（含真实独立滞后 reader 旧 revision 不得污染新缓存 key、追平后使用 reader），实际只读池冷查询与暖缓存 0 SQL、30 并发仅 1 条回源、TTL 300、不含资产；管理改名即时新 epoch、receipt 重放不再次 bump、归档唯一就绪集使公共入口 404、播放主库 410。`site-cache` 3 项，20 并发完整站点行只读一次、每请求版本探测、返回值隔离、发布立即失效、暖缓存仍验证 Referer/禁用状态。
- **首页缓存**：`appearance-cache` 纯 5/浏览器 4，包括按 AppID namespace/published version/5 分钟隔离；真实延迟 `/home` 响应时 11 项完整网格先显示，随后真实响应刷新，个人信息未缓存。
- **设备隐私**：`assets-edge` 新增 EDGE10，总 10 项。来源/目标/第三人各有同设备 claim，合并后目标完整注销仅清来源与目标，第三人原记录保留。
- **凭证文件**：`domain-provision` 3 项，真实专属 MySQL 与 9 个账号。已有 0644 文件收紧为 0600、符号链接及可写父目录拒绝；被拒输出不能先 ALTER 账号；强密码含 `$/'/!()` 时 dotenv URL 与真实 shell source 两条路径都能连接。后两项曾实际 RED，生产修复后同断言 PASS。
- **备份 DEFINER**：真实缺失来源 definer 账号的 view/function/trigger 经恢复声明重绑定，完整备份四对象均 1 行，STATEMENT binlog 后 sample/audit/函数过滤视图均 2 行，DEFINER 字面数据仍精确匹配。输出明确 `aclRestored:false`，不宣称生产 ACL 已恢复。

## 一次性全优先级复核后确认的最后六项

2026-10-15 再核 04/06 全部条目后，以下属于一期内明确技术或体验要求，已由 root 接纳返工；它们不能因缺账号记为外部 BLOCKED。04 §20 明确在一期后的 P1/P2（任务、活动、广告真正解锁、算法推荐等）仍不纳入。

| 编号 | 明文与实证 | 独立关卡 |
|---|---|---|
| L1 | 06 §6.8a 启动 login/匿名起始集信息/bootstrap 并行及 30 秒播放器预取。旧 index.launch 串行等待 bootstrap→session→me→entry，无预取 | 局部 PASS：CAT04/05 匿名无副作用与跨站；landing 浏览器5项含三请求响应前并发、access仅1次、零unlock、30秒/单消费/错集/真实身份切换隔离 |
| L2 | 04 §18 登录失败静默重试 2 次。旧 ensureSession 仅单次 loginCode/login | 局部 PASS：landing 实际前2次网络失败第3次成功；3次失败终止，明确手动第4次成功且回原集 |
| L3 | 04 §18 支付取消/失败/不明分开。旧 platform 原始 uni error 抛出，埋点统一 failed_or_cancelled；页面同 toast→poll | 局部 PASS：CLIENT01/02 原生错误对象明确 cancelled/failed/unknown 和各自受控文案；源码核对页面继续查原订单，既有支付链验证服务端到账权威。正式原生取消/失败回调另验 |
| L4 | 06 §7.2 封面按需 152/218px×2 缩放 WebP 与列表懒加载。旧所有 coverUrl 直接绑定 image，无转换/懒加载 | 局部 PASS：CLIENT03/04 精确304/436 WebP、签名和不可信源不改；cover-dom.json 实际列表 CoverImage width218→uni Image lazyLoad=true，榜单152复用同封装。未宣称 H5 prop 证明真机网络节流，真实 COS 处理另验 |
| L5 | 06 §7.1 投放/上线前预热前 10 集 CDN。旧后台/worker/平台适配器没有预热入口 | 局部 PASS：cdn-preheat 6API+1浏览器项，前10集40去重URL、1连接worker、20并发1任务1job、第二批失败receipt续传、stale/签名URL拒绝、终态重排/RBAC和真实后台重试/明确新计划；公共 vodApi 的TC3/STS实际HTTP协议另由QUALITY04验证。受理不是实际边缘命中 |
| L6 | 06 §7.1 720p H264≤1.2Mbps/H265≤0.8Mbps、弱网540p。旧仅依赖外部 procedure 名，回调任取编码结果，无 quality/弱网切换 | 局部 PASS：video-quality 4项，四档真实HTTP/已购切换不扣款/legacy不误报，码率和尺寸/Definition验证；真实loopback TC3模板创建、复用、漂移拒绝；CLIENT05网络选择；quality-player 浏览器3项同秒换档、暂停不抢/手动换档保暂停；实际编码画质及真机另验 |

三槽邻集边界也已本地补齐：`video-head` 3项通过实际 HTTP 流验证有限前缀206（H264总预算551536B、H265401536B）、忽略Range的200在完整发送前取消、精确Content-Range/length/非整集及主动取消；`quality-player` 实际三槽仅当前槽绑定完整播放URL，邻槽不绑定完整MP4。该预算包含视频约3秒码率上界加音频/元数据余量，不宣称精确可播3秒或微信原生缓存复用。

站点缓存原文存在06§6.8b与§7.3时长差异。统一实际约定为：resolveSite完整配置进程60秒，每请求主库薄version/status探测，返回隔离副本，Referer每次独立验证；/home Redis60秒+进程5秒；公共目录Redis300秒并按主库published version/catalog revision分代，reader revision未追平时由主库填充。没有把bootstrap DTO声称Redis缓存。

上述新增源已向协调者提交正式 READY；当前总本地关卡已由下述新完整隔离verify授予PASS。真正外部清单保持上文边界。

整链失败记录：`verify-1792072480976-12276` 在 API 阶段执行混合 CDN07 UI 时，后台尚未启动，page.goto5274 连接拒绝；CDN01–06均通过。该轮整体 FAIL 保留，未计作产品成功。独立QA已将完整CDN07断言移入 `cdn-preheat.browser.mjs`（实际TS helper），保持原分阶段runner；拆分后6API及1UI均实际局部通过，再次提交READY等待全新完整运行。

后续整链 `verify-1792072695939-17280` 在 LOAD02 因旧文案正则误判 FAIL：实际高压guard已在发压前拒绝，LOAD01真实低负载全部通过。QA现将断言改为授权/私有ASG配置的语义，并增加两profile均目标HTTP0次、受控docker sentinel0次的实际证明，保留业务阈值和完整新整链要求。

## 当前完整独立总关卡

`verify-1792072939565-22906` 为唯一当前权威，同轮89阶段全部PASS；39套件243用例/0skip，19浏览器85PASS；另unit14/0skip。独立QA已实际读取78份阶段日志、重新遍历533文件集合及内容并计算hash与首尾一致 `c2dddfd30c49f505d0bd17ae5489bc1c283aeea728faec8f8b1d9dd05573907b`、核latest指向与清理资源0。先前两次整链FAIL保留不拼接。本地工程总关卡PASS，正式实云/真机/实单/投放与法律审核总关卡仍BLOCKED。完整计数和来源见 `qa/current-verification.md`、`qa/final-gate.md`。
