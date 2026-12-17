# 一期监控接线

`node infra/observability/validate.mjs`运行真实Prometheus promtool校验规则、配置与带输入序列的firing测试。`infra/alerts.yaml`含API错误/延迟、到账延迟、队列、对账、支付回调、首帧、CDN、MySQL/Redis资源与数据缺失告警。

Linux CVM先以root运行`infra/observability/prepare-host.sh`，创建随机Grafana口令并赋予容器UID472只读权限(0400)，不会自动启动服务；再运行 `OBS_TEXTFILE_DIR=/var/lib/drama/textfile OBS_GRAFANA_PASSWORD_FILE=/etc/drama/grafana-password docker compose -f infra/observability/compose.yaml up -d`。可自定义路径，但必须保持Grafana UID472可读且其他用户不可读。采用hostnetwork以访问CVM自身127.0.0.1应用端口，所有Web监听限制loopback；Grafana无匿名访问。此Compose是Linux部署入口，Mac不能把hostnetwork语义当CVM实证；Mac可运行promtool和隔离网络协议测试。

Prometheus通过targets.json file discovery采集api/ingest的/metrics；worker所在私网需单独配置采集入口，不能只保留本机两端口即宣称全fleet采集。多台CVM用内网安全组限定监控访问，或每机Prometheus远程写集中托管实例。已提供Grafana datasource和请求速率/P99/资金任务面板。新增目标后实际检查Prometheus /targets，应用指标不可达会告警。

`python3 infra/observability/cloud-metrics.py /etc/drama/cloud-monitor.json`使用同一cloud.py TC3签名和CAM metadata短期凭证调用Monitor GetMonitorData，固定2018-07-24。配置须绝对私有文件，可camRole或私有credentialsFile；例子cloud-series.example.json的资源/角色必须替换，并按所购产品版本核对Namespace/MetricName/Dimensions/单位。Redis内存版、CKV版维度和指标不同，不能复制示例后假设采集正常。scale用于供应商单位→Bytes；8种指标全部取到有效样本才原子发布新textfile。当前小时使用上一个已完成小时，7日均值要求过去7天同一完整小时；缺点、不新鲜、接口失败不会以0代替，也不会更新时间戳，Prometheus会告警缺失或超过10分钟陈旧。MySQL慢查询基线按历史同一小时平均，阈值为2倍。云采集timer每分钟执行。

Alertmanager默认将firing/resolved webhook发送到本机127.0.0.1:19094。启用drama-alert-journal.service持续写0600 NDJSON，保留状态/标签/指纹时间，用于证明通知投递。通知路径不假装已发短信或邮件；选定外部值班渠道后修改alertmanager receiver，需实际告警和恢复通知验收。期望webhook无服务时发送失败留重试，不授告警投递PASS。日志轮转配置见alerts.logrotate(每日轮转14份)且不可公开代理该端口。服务仅接受<=1MiB JSON POST /alerts。

资料：[Prometheus规则验证](https://prometheus.io/docs/prometheus/latest/command-line/promtool/)、[规则单测](https://prometheus.io/docs/prometheus/latest/configuration/unit_testing_rules/)、[Tencent Monitor API](https://cloud.tencent.com/document/product/248/31014)、[MySQL指标](https://www.tencentcloud.com/document/product/248/11006)、[Redis内存版指标](https://cloud.tencent.com/document/product/248/49729)、[CDN指标](https://cloud.tencent.com/document/product/248/50386)。

CLS 容器日志采集的可执行准备、字段脱敏验证、官方 LogListener 配置与机器组绑定入口见 [logging/README.md](logging/README.md)。本地只验证 JSON 字段、权限与 TC3 协议，未冒充真实 CLS 接收日志。
