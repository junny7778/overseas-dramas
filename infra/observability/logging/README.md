# CVM JSON 日志 → 腾讯 CLS

LogListener 是唯一上传客户端。本目录不实现 CLS Protobuf 或替代上传协议。桥接程序读取 Docker `json-file` 外壳中的 Pino JSON，输出单层 JSONL；CLS `json_log` 按 JSON 字段建立 `request_id/site_id/person_id/client_ip/role` 键值索引。只转发固定身份、状态、时间及数值字段；不会转发 msg、headers、body、原始 URL、堆栈或任意字符串。原始主机日志仍须使用服务端脱敏与磁盘权限策略。

## 离线准备与字段验证

复制两个 example 到主机私有配置，替换实际 ID、区域、CVM CAM 角色与应用容器日志路径，文件权限0600。只选择 `docker inspect --format '{{.LogPath}}' <应用容器>` 得到的应用容器路径，禁止把整个主机的容器通配进去。容器更新后必须更新路径，配置变更后重启 bridge；不自动发现其他容器。

```sh
python3 -B infra/observability/logging/collector.py normalize /absolute/docker-json-sample.jsonl
python3 -B infra/observability/logging/cls-config.py prepare /absolute/private-config.json --output /absolute/plan.json
python3 -B infra/observability/logging/collector.py run /absolute/private-collector.json --once
```

`normalize` 支持裸 Pino 或 Docker `{log:"<Pino JSON>\n",stream,time}`，非法 JSON/标识/数值拒绝。`run` 跳过非结构化记录并汇报 rejected 数；每条输出落盘后再原子保存 inode/offset 私有检查点，重启可能重复上一条，不能假称精确一次。文件轮转通过 inode 检测与显式 `.log*` 未压缩轮转文件路径读取，压缩历史文件不纳入源。输出与检查点必须分开，输出拒绝符号链接。输出是 JSONL 而非 Docker 包装，不含凭证。

## 主机发布与云绑定

在 Linux CVM 上由运维创建 `/var/log/drama-cls`、`/var/lib/drama-cls` 为 root0700，安装所附 service 和 logrotate（本地开发机不安装）。LogListener 必须以能读0600输出的受控账号运行。输出轮转后 bridge 会自动重新打开新文件，旧文件由 LogListener 保持采集检查点；保留7天并监视 CLS 接收延迟。

按[官方 LogListener 3.6.7 安装说明](https://cloud.tencent.com/document/product/614/122939)选择 x64/ARM 官方发行包与机器组，核验官方包，不执行仓库中的第三方安装脚本。安装账号、CAM 权限与网络出口必须由主机管理员配置。此仓库从未在用户机器安装 agent。

专用日志主题准备好后，`apply` 使用相同 TC3/CAM 实现执行真实 API。先检查主题属于指定日志集且状态开启、机器组存在，再创建采集规则、启用键值索引、绑定机器组。若 ModifyIndex 明确返回 ResourceNotFound.IndexNotExist 才调用 CreateIndex，其它错误直接保留 journal 失败。`dedicatedTopic=true` 是强制要求，因为 ModifyIndex 会写入整个索引规则，不能用于共用主题。凭证只来自 CAM Metadata 或0600 credentialsFile。需要权限 `cls:DescribeTopics/DescribeMachineGroups/CreateConfig/CreateIndex/ModifyIndex/ApplyConfigToMachineGroup`，按指定资源约束角色；未授权时失败且不报告部署成功。

```sh
python3 -B infra/observability/logging/cls-config.py apply /absolute/private-config.json \
  --output /absolute/private-binding-journal.json --confirm BIND_CLS_RESOURCES
```

这是外部资源写操作，提供入口但本项目本地验收只用 loopback TC3 协议夹具。journal 持久保存 ConfigId，索引/绑定失败后可重试同一计划；若 CreateConfig 响应丢失导致尚未记录 ConfigId，应先人工按名称核查云端配置，不能盲重试。没有真实日志集/主题/机器组时 `prepare` 只证明格式正确，`deliveryVerification=not_verified`；实际 CAM 权限、agent 注册以及 CLS 收到并可检索日志仍需在正式站点验收。

索引首次创建依据：[CreateIndex](https://cloud.tencent.com/document/product/614/56445)。

API依据：[CreateConfig（Output为TopicId，json_log，file）](https://cloud.tencent.com/document/product/614/58620)、[DescribeTopics](https://cloud.tencent.com/document/api/614/56454)、[DescribeMachineGroups（machineGroupId过滤）](https://cloud.tencent.com/document/api/614/56438)、[ModifyIndex](https://cloud.tencent.com/document/product/614/56442)、[ApplyConfigToMachineGroup](https://cloud.tencent.com/document/api/614/58621)。
