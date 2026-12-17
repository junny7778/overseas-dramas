# 运行设施

一期按最新06方案使用 **Docker + CVM + 弹性伸缩组 + CLB**。默认发布与回滚入口见 [CVM部署说明](cvm/README.md)，不要求安装或运行Kubernetes。

- `compose.yaml` 仅启动本地MySQL、Redis、ClickHouse，端口绑定127.0.0.1。开发口令不得用于云环境。
- `cvm/` 保存应用机与worker容器配置、主机初始化、发布与回滚脚本及CLB接入说明。API和ingest同组，每机两个容器分别限额，至少两台4核8G；worker固定两台2核4G，独立于弹性伸缩组。
- CLB终止TLS。现有SDK的上报路径为 `/api/v1/ingest/*`，必须优先转发到ingest，再将其余 `/api/*` 转发到API。后台与支付回调也需单独配置路由；健康和指标只走私网。
- 扩容阈值为CPU>60%，缩容为CPU<30%持续15分钟；活动前定时预扩容。启动2–3分钟及容量指标仍需真实云环境验证。
- 三角色使用同一不可变镜像摘要。部署时注入安全配置；数据库迁移用独立维护账号执行一次，业务容器启用七个域账号，内容/历史另有两个SELECT-only账号，均不持有维护账号。`/healthz`检查进程，`/readyz`检查数据库、Redis和ClickHouse；容器接收SIGTERM后停止接受请求并等待任务结束。

`k8s/`仅保留未来TKE迁移参考；不属于一期部署步骤。达到06§14.2的迁移条件并重新设计与验收后才能采用，不能混用两套工作负载。

MySQL主备/只读、Redis主从、ClickHouse、VOD/COS/CDN、CLB/WAF由云基础设施配置。`alerts.yaml`提供待接入告警规则，`loadtest.js`提供混合流量场景。发布前仍须执行数据库备份恢复、支付回调/退款/每日对账、实际告警接收与恢复、云上5000/10000QPS及扩容验证；本机配置和脚本测试不能代替云端验收。CAM/KMS配置打包与下发、CMQ/TAT通知递送、ASG启动/终止生命周期已有通用实现；真实账号权限、资源绑定与摘流排空仍须云端测试，不能以本地协议通过代替生产弹性验收。

本地构建镜像：`docker build -f infra/Dockerfile -t drama-local:phase1 .`。镜像先编译共享契约再编译服务，以非root用户启动；`.dockerignore`排除本地运行目录、环境文件、上传密钥和发布目录。`pnpm verify:local`会用独立镜像标签重复检查，并清理该轮镜像；不向镜像仓库推送。
