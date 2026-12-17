# 一期 CVM / Docker / CLB 交付

本目录对应当前06方案：API和Ingest共用弹性伸缩组，初始两台4核8GB，每台各跑一个独立限额容器；Worker两台固定2核4GB，同一镜像以ROLE切换。云账号、地域、网络、镜像仓库、供应商资料尚未提供；这里交付可执行主机发布流程和待填云API请求体，不表示已经部署云资源。生产供应商校验会拒绝缺失配置，禁止用DEV_ADAPTERS绕过宣称成功。

## 主机与网络

使用审核后的Ubuntu24.04 LTS私有镜像，预装Docker Engine、Compose v2.30或更新（env_file raw格式防止$密钥被插值）、Python3、systemd、CA证书；App主机另装nginx。镜像里的本目录复制到`/opt/drama-cvm`，执行`sudo ./bootstrap-host.sh app`；Worker执行`worker`。包应通过发布制品SHA256校验，目录由root拥有且非root不可写。不把密钥烘入镜像。运行文件在`/etc/drama`和`/var/lib/drama`（0700），所有env/JSON为root:root0600。

|主机|容器|CPU|内存|仅本机端口|
|---|---|---:|---:|---|
|4c8g App|api|2|3584MiB|3000|
|4c8g App|ingest|1.5|2560MiB|3001|
|2c4g Worker|worker|1.5|3072MiB|3002|

App主机nginx是交付的一部分：8080转api，8081转ingest。CLB后端到8080/8081，安全组仅放行CLB网段/安全组；Docker端口仅绑定127.0.0.1。Worker无公网入口，管理探针走内网主机代理或SSH。宿主监控/日志和OS预留剩余资源。容器只读文件系统、去capabilities、进程数限制、日志轮转、90/120秒停止宽限期；共享MySQL/Redis/ClickHouse/COS状态，不依赖容器本地持久文件。

## CLB规则和管理端

TLS在CLB终止，证书、备案域名和真实站点Host须先配好。各合法业务域名配置以下规则（优先级从上到下），health path均为`/readyz`，探测间隔5秒、超时3秒、健康阈值2/异常阈值2：

1. `/api/v1/ingest/*` → 每台App的8081。
2. 精确`/api/v1/client/errors` → 8081。
3. `/ingest/*` → 8081，nginx兼容重写到`/api/v1/ingest/*`。
4. `/api/*`、`/admin/v1/*`及其它明确开放的业务路径 → 8080。

可选择不开放兼容规则3；如果开放，每条规则必须加入clb.json targets。不得仅配`/ingest/*`遗漏客户端实际路径。`/metrics`不对公网开放（nginx404），从专用内网监控访问。管理端静态站点/CDN独立部署，`/admin/v1/*`仅指向api，CORS白名单为实际HTTPS管理域名；用公司VPN/WAF/IP规则限制后台入口，不能只依赖前端路由。nginx保留业务Host，不能统一改成CVM IP，否则站点鉴权拒绝。

以`clb.example.json`准备待加密CLB配置，替换每条真实listener/location ID（instanceId会由metadata覆盖）；不要直接编辑current generation。全部API和Ingest规则都要列出（2..8条）。手动兼容流程的`/etc/drama/tencentcloud.json`结构为`{"secretId":"…","secretKey":"…","token":"可选STS token"}`，0600，不写入git、user-data或argv。自动KMS流程会写入generation内部凭据，并配置camRole让CLB直接刷新metadata；仅授权指定CLB所需DescribeTargets/DescribeTargetHealth/DescribeTaskStatus/RegisterTargets/DeregisterTargets/ModifyTargetWeight。

`clb-hook.py ACTION CONFIG`是真实腾讯CLB API v2018-03-17 TC3签名适配器，HTTPS POST `/` 到`clb.tencentcloudapi.com`。validate只检查本地配置；check-capacity要求每条规则另有健康且weight>0目标；detach等待异步任务完成、复查已解绑，再等默认60秒排空；attach幂等注册/改权重并等待健康；verify确认所有规则均健康且权重大于0。缺字段、超时或部分失败均非零退出。单台摘流后必须仍有另一台健康App。

正式流量接入前还须核对客户端IP传递与限流：当前Fastify `trustProxy=false`，经nginx后按 `req.ip` 限流会聚合为代理地址。必须在已知CLB私网网段就绪后配置可信代理链并验证伪造X-Forwarded-For不能绕过限流，再进行容量验收；当前不得把这套未完成云联调的配置直接作为公网生产已就绪版本。

## 单机发布与恢复

先按根infra/Dockerfile构建并推送镜像，用仓库返回的`registry/path@sha256:<64小写hex>`，禁止mutable tag。运行env包含真实域账号URL和生产配置；MYSQL_URL使用最低权限运行账号，迁移账号不能出现在运行env。Env内容不经shell source，不在输出显示。脚本将env复制为只读操作约束下的0600历史快照，回滚使用旧快照，原env更新不会改变已提交版本。

```sh
sudo /opt/drama-cvm/deploy.sh --role app --image REGISTRY/IMAGE@sha256:DIGEST --env-file /etc/drama/provisioned/current/runtime.env --clb-config /etc/drama/provisioned/current/clb.json
sudo /opt/drama-cvm/deploy.sh --role worker --image REGISTRY/IMAGE@sha256:DIGEST --env-file /etc/drama/provisioned/current/runtime.env
sudo /opt/drama-cvm/rollback.sh --clb-config /etc/drama/provisioned/current/clb.json
sudo /opt/drama-cvm/recover.sh --clb-config /etc/drama/provisioned/current/clb.json
```

Worker回滚/恢复不传CLB配置。可指定`--state-dir`绝对路径；health-timeout默认150秒，允许5..600。系统服务重启从current.json恢复角色和env。首次发布手动执行后存在current才会开机恢复。

流程：校验/pull候选 → 检查剩余容量 → CLB摘流并排空 → 停旧容器 → 启候选 → Docker容器全部真实readiness健康 → CLB挂流并确认健康 → 原子提交current/previous。宿主nginx保持运行。worker同流程但不操作CLB。无候选成功证明前不提交。

- 摘流阶段失败且尚未停旧：仅确认旧服务健康、恢复挂流；绝不stop/up旧服务。
- 替换后失败：再次解绑可能部分挂流的候选，停止候选，以旧digest和旧env重建，健康后挂流。首次部署无旧版本则清理候选。
- 恢复失败：保留journal，输出RECOVERY_REQUIRED，阻止后续deploy；运维处理故障后显式recover。目标可能部分挂流，不能把提示理解为全部已安全摘流；应查询真实CLB状态。
- SIGTERM/INT触发恢复；断电/SIGKILL靠持久journal恢复。锁阻止同机并发发布。数据库迁移不得依赖应用回滚自动撤销。

发布日志仅输出阶段和安全错误类别，子命令输出不转发，避免凭证泄漏。容器应用结构化日志由受控采集链路收集。release历史含密钥：按审计保留期管理，不上传普通CI产物。

## Fleet分批与数据库

`fleet-release.sh deploy INVENTORY app|worker DIGEST`；回滚为`fleet-release.sh rollback INVENTORY app|worker unused`。inventory为SSH主机每行一台，至少2台且不重复，首行放金丝雀。SSH host key必须预先可信登记，BatchMode/StrictHostKeyChecking开启，远端sudo需明确授权固定脚本。每批一台；任一失败立即停止，不访问后续主机。成功主机保留新版本，失败主机按上述规则恢复。运维决定继续还是对已更新子集调用rollback；不要盲目把从未更新的主机回滚到更老版本。观察错误率、p95、readiness、支付到账延迟/积压后再继续；需要暂停时拆分inventory。

迁移仅在维护机：先备份/确认兼容窗口，再`sudo /opt/drama-cvm/migrate.sh DIGEST /etc/drama/migration.env`。迁移容器显式ROLE=worker以避开仅API/Ingest需要的代理配置（只执行migrate.js，不启动worker循环）。专用文件配置DDL维护账号/ClickHouse建表权限及所需运行配置（含既有PHONE/签名密钥结构、HTTPS PUBLIC_API_URL、ADMIN_ORIGINS），不能将此文件用作runtime.env；脚本不保存到release目录。先加兼容字段再发布，破坏性删列等全部旧版本退出后另做。迁移失败停止发布；SQL审计保存在受控维护系统。此脚本只打印完成标志，诊断需安全操作渠道。

## ASG请求模板与扩缩容

`asg/*.json`是腾讯AS v2018-04-19实际请求参数体模板。用API Explorer/正式SDK替换REPLACE值，不直接提交占位符。顺序CreateLaunchConfiguration → CreateAutoScalingGroup → 两次CreateScalingPolicy。按地域查询可售规格，明确选4c8g；初始/最小2，示例最大6（容量预算可调整）。CPU>60持续1个60秒周期扩1；CPU<30连续15个60秒周期缩1。固定2台worker不加入这个ASG。多可用区子网，公网带宽0，通过NAT/私有端点拉取镜像和调用供应商。

`asg-user-data.sh`经base64填UserData，调用本目录CAM→KMS下发器，不再依赖外部组织脚本。基础镜像预置root0600的`/etc/drama/provision.json`（参考provision.example.json；只有密文与SHA256，不含明文）、`/etc/drama/lifecycle.json`，并安装TAT agent。输出固定在`/etc/drama/provisioned/current`。启动及定时刷新只提交配置；生命周期通知才触发部署和CONTINUE，避免user-data与通知重复部署。

### CAM与KMS原子下发

```sh
sudo python3 -B /opt/drama-cvm/provision.py --config /etc/drama/provision.json --output-dir /etc/drama/provisioned
sudo systemctl start drama-provision.timer
```

Manifest指定role(app/worker)、region、camRole与files。每个文件由1..32个KMS ciphertext chunks顺序解密拼接，附精确EncryptionContext和可选KeyId；文件SHA256必须匹配。将较大配置切成单次KMS支持大小的块后加密；明文从不写入manifest或user-data。文件固定为runtime.env、desired-release.json(app与worker均需)、clb.json(仅app)。release仅含digest image。KMS账号/密文/Context/实例role等是部署参数，不是需要另写代码的占位适配器。

下发器从官方metadata获取当前instance-id/region和CAM临时凭据，检查Code、Token和TTL至少120秒，再用STS Token进行TC3 KMS Decrypt。禁止代理和重定向；KMS/metadata错误不打印云端message。runtime.env验证production/禁开发适配器/严格域模式、MYSQL_URL与7域URL、Redis/ClickHouse、手机号加密hex64/哈希/CDN密钥、HTTPS公有地址/管理来源，拒绝任何MAINTENANCE字段。App必须有非空TRUSTED_PROXY_CIDRS，数字IP/CIDR且禁止/0；应包含Docker桥真实gateway以及实际CLB代理网段，不能填全网。最终server startup仍负责数据库/供应商有效性校验。

全部文件和0600凭据先写入root0700不可变generation目录，校验CLB结构后才一次os.replace切换current symlink，并fsync。失败保留旧current；并发锁拒绝同时刷新，旧generation保留供审计/回滚。配置明文与密钥不输出。CLB的instanceId和camRole从metadata/可信manifest覆盖，云API每次重新取得有效角色凭据，避免读取历史过期STS。定时器5分钟刷新；这不自动重启业务容器，数据库密钥轮换应保持双版本有效并通过fleet发布新env，不能只更改current后马上撤旧数据库密码。

### 通知、启动和终止完整链

ASG请求模板不配ForwardLoadBalancers，成功主机由CLB适配器确认挂流。`asg/launch-hook.json`与terminate-hook.json调用CreateLifecycleHook，选TDMQ_QUEUE、HeartbeatTimeout900、DefaultResult ABANDON。创建queue时visibilityTimeout至少960秒并配置死信/积压告警，限制SendMessage权限只允许AS服务相关角色；控制器只有Receive/Delete，不能接受任意外部消息。两个固定worker或专用私网控制器安装bridge服务（复制drama-lifecycle-bridge.service、配置0600 `/etc/drama/bridge.json`，enable --now）；队列endpoint使用控制台真实HTTPS地址。

```sh
sudo python3 -B /opt/drama-cvm/notification-bridge.py --config /etc/drama/bridge.json --state-dir /var/lib/drama/bridge --once
sudo python3 -B /opt/drama-cvm/lifecycle.py --config /etc/drama/lifecycle.json --event /var/lib/drama/events/EVENT.json --state-dir /var/lib/drama/lifecycle
```

bridge不传once时持续消费。它按CMQ数据流签名ReceiveMessage，校验AS服务/group/hook/instance，使用TAT RunCommand把base64通知作为隐藏参数写入目标root0600文件，再执行lifecycle.py。TAT仅运行固定脚本，消息字符串不拼接成shell。权限限指定业务CVM与队列；TAT要求目标agent在线。bridge保存InvocationId，重启后继续DescribeInvocationTasks；只有相同instance的SUCCESS且ExitCode=0才DeleteMessage。失败保留消息，过可见期以新receipt重试；已完成记录再次收到只ACK，不重跑。请求响应丢失可能重复下发命令，由目标锁与token journal收敛；成功状态必须实际查询，不能以RunCommand受理当完成。队列空7000为正常空闲，其他错误输出安全类别并重试。没有外部人工递送器占位。

目标lifecycle校验通知metadata id/group/region、显式launch/terminate hook、Time/Token。状态以hook+token哈希命名，跨进程flock并持久phase/lastHeartbeat，不在日志打印token。启动provision→恢复中断release journal→同digest/env已提交则resume，否则deploy→真实ready/CLB健康→持久completion_pending→CompleteLifecycleAction(CONTINUE)→completed。终止持有release锁，check-capacity→CLB解绑/排空→Docker graceful stop→Complete(CONTINUE)。每个阶段可重复恢复；已completed立即返回。

官方腾讯AS接口没有RecordLifecycleActionHeartbeat，不能调用AWS/Ali同名API。这里heartbeat是本地持久状态，云端使用真实固定HeartbeatTimeout；截止为通知Time+窗口-30秒。子进程被监督，超时/中断终止子进程，父进程死亡也向子进程发TERM，保留journal。失败实际调用DisableAutoScalingGroup防止后续自动活动、输出RECOVERY_REQUIRED并保持非零，不发送允许终止的CONTINUE/ABANDON。腾讯已进入终止中的实例仍可能在超时后被释放：Disable不能撤销当前动作，须按告警处理，不宣称永久保护。启动失败由ABANDON默认值释放失败新机。

Complete前先记意图；丢响应后重试若云返回ResultHasSet，只在DescribeAutoScalingActivities证明同activity/group/hook/instance/result且CALL_INTERFACE时确认，其他均告警保留。运行systemd日志与root状态目录应接入值班告警；Disable失败同样可观察。所需CAM权限：KMS Decrypt限CMK、CLB动作限该LB、AS Complete/DescribeActivities/Disable限该ASG；控制器另需指定CMQ Receive/Delete与TAT RunCommand/DescribeInvocationTasks。绑定这些真实资源权限、TAT在线状态、实际CLB/扩缩演练仍待云账号验证；通用工程实现已经提供，可在本地HTTP协议服务验证。

## 验证与执行器契约

本地可运行`docker compose --file compose.app.yaml config --quiet`（设置APP_IMAGE digest及APP_ENV_FILE）及worker版本；这只验证解析。真正production启动仍取决于外部参数。QA在Linux root容器运行真实deploy/rollback脚本，仅注入以下绝对可执行路径测试失败行为；不提供绕过root/0600检查的开关：

- DRAMA_DOCKER_BIN：收到正常docker argv；compose获得APP_IMAGE/APP_ENV_FILE。
- DRAMA_CLB_HOOK：两个argv为action/config绝对路径；action如上；任何非零均失败。
- DRAMA_HEALTH_HOOK：单argv app或worker，获得APP_IMAGE/APP_ENV_FILE；非零表示未就绪。
- DRAMA_SSH_BIN：fleet测试收到正常ssh argv；非零终止批次。
- DRAMA_METADATA_ENDPOINT：默认官方`http://metadata.tencentyun.com/latest/meta-data/`；测试可替换loopback HTTP。
- DRAMA_KMS_ENDPOINT/DRAMA_AS_ENDPOINT/DRAMA_CLB_ENDPOINT/DRAMA_TAT_ENDPOINT：测试loopback HTTP；签名Host仍是官方服务host。
- DRAMA_CMQ_ENDPOINT：测试loopback HTTP的`/v2/index.php`；签名Host为配置中的真实队列host。所有override只允许数字loopback，不放开任意HTTP/重定向/系统代理。

测试运行设置PYTHONDONTWRITEBYTECODE=1或python -B，避免源码指纹因pycache漂移。控制流替身测试不能替代真实云API、真实供应商production启动或公网安全验收。

## 官方依据

- [CLB RegisterTargets与LocationId](https://cloud.tencent.com/document/api/214/30676)、[DescribeTaskStatus异步完成](https://cloud.tencent.com/document/api/214/30683)、[DescribeTargets过滤](https://cloud.tencent.com/document/product/214/30684)。
- [TargetHealth结构](https://cloud.tencent.com/document/product/214/30694)：包括TargetId、Port、HealthStatus、Weight；只有健康且权重大于0才转发。
- [CreateLaunchConfiguration](https://cloud.tencent.com/document/api/377/20447)、[CreateAutoScalingGroup](https://cloud.tencent.com/document/api/377/20440)、[CPU告警策略](https://cloud.tencent.com/document/api/377/33180)。
- [CreateLifecycleHook与失败语义](https://cloud.tencent.com/document/product/377/34454)。

新增协议依据：[CAM实例角色返回结构](https://cloud.tencent.com/document/product/213/47668)、[metadata字段](https://cloud.tencent.com/document/product/213/4934)、[KMS Decrypt2019-01-18](https://cloud.tencent.com/document/product/573/34429)、[CompleteLifecycleAction参数/已设置结果错误](https://cloud.tencent.com/document/product/377/34455)、[Disable范围](https://cloud.tencent.com/document/api/377/20435)、[CMQ Receive](https://cloud.tencent.com/document/product/1496/127321)/[Delete](https://cloud.tencent.com/document/product/1496/127317)、[官方CMQ签名SDK](https://github.com/TencentCloud/tencentcloud-cmq-sdk-go)、[TAT RunCommand隐藏参数](https://cloud.tencent.com/document/product/1340/52676)、[官方TAT/AS结果结构SDK](https://github.com/TencentCloud/tencentcloud-sdk-python)。

本地协议测试：`docker run --rm --network none -e PYTHONDONTWRITEBYTECODE=1 -v "$PWD/infra/cvm:/code:ro" python:3.12-slim python -B /code/tests/cloud-protocol.py`。它启动真实loopback HTTP服务，独立校验TC3/CMQ签名、STS Token，实际执行provision/lifecycle/bridge以及TAT生成脚本；Docker/CLB执行器替身只限定容器操作与云LB状态，绝不连接真实metadata或云资源。

配置加密打包器：在拥有KMS Encrypt权限的维护CVM准备root0600明文文件与config-pack.example.json对应的配置，执行`sudo python3 -B /opt/drama-cvm/config-pack.py --config /etc/drama/config-pack.json --output /etc/drama/provision.json`。读取CAM维护角色临时凭据，将每文件按原始4096字节分块，经真实KMS Encrypt（2019-01-18）绑定file/chunk/环境Context，所有成功后原子写0600密文manifest，失败不覆盖旧manifest。打包配置camRole是维护机身份，hostCamRole为目标主机身份（省略则沿用camRole），输出manifest自动使用hostCamRole，无需修改密文。明文不输出、不复制到制品，原明文文件由维护系统按密钥生命周期保管。官方[Encrypt输入/4K限制](https://cloud.tencent.cn/document/product/573/34420)。

持久数据密钥轮换门禁：PHONE_KEY（兼容PHONE_ENCRYPTION_KEY）及PHONE_HASH_KEY关联已存手机密文、索引和设备HMAC。provision对比旧current中的有效业务key，任一变化即拒绝提交并保留旧current，报persistent_data_key_change_requires_migration；更换别名但有效值相同允许。不得仅轮换env后撤销旧key；需先另行设计keyring/重加密与索引迁移，本轮不伪造该迁移已完成。CAM/STS自动刷新、AppSecret等可按发布流程轮换；KMS CMK重加密但解出的持久业务key保持相同也允许。已有数据key和CDN签名key/数据库账号等其它配置各有不同兼容窗口，后者须保持双版本有效直到旧实例退出。
