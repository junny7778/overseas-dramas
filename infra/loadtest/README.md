# 混合负载与本地smoke

`node infra/loadtest/run.mjs smoke`实际运行固定Grafana k6镜像(1.3.0)，2请求/秒、12秒，按确定比例覆盖首页25%/进度35%/权益35%/订单5%。这是功能smoke，不能作为5000QPS性能通过证据。

必需环境：API_BASE、SITE_HOST、APP_ID、DRAMA_ID、FREE_EPISODE_ID、PRODUCT_ID、LOAD_USERS_FILE(绝对JSON文件，0600；数组含token、deviceId、phoneBound:true、paymentConfirmed:true)。身份必须是目标压测站点内已真实登录/授权确认的隔离测试身份；k6不注入假生产登录，不绕过手机号/协议/额度/限流。订单只建单不模拟支付，结束后由测试环境正常关单。LOAD_OUTPUT_DIR保存真实summary.json；LOAD_DOCKER_NETWORK默认host供Linux，Mac或隔离测试可指定container:受控网络容器，API_BASE由该网络可达的地址决定。

`acceptance5000`固定5000QPS持续3分钟，独立scenario阈值P99<=200ms/失败率<0.1%/无dropped iteration；`survival10000`独立10000QPS持续3分钟，仅存活错误率和无丢迭代检查，不将它混进5000延迟阈值。两者都要求LOAD_CONFIRM_CAPACITY=I_OWN_THIS_TEST_ENVIRONMENT，且至少ceil(rate*60/250)个身份和不同LOAD_SOURCE_IPS(逗号分隔，实际绑定本机接口的IP，k6 localIPs，不是伪造HTTP头)。此保守预算防单IP/单人300次/分钟限流污染容量测量，不能把429吞掉。分布式压测应每个generator分配真实IP/身份并汇总报告，禁止共用单token直接打5000QPS。公网CLB/WAF和数据库容量、3分钟ASG扩容需在授权隔离云环境另验。

数据依据：[k6场景](https://grafana.com/docs/k6/latest/using-k6/scenarios/)、[thresholds和scenario标签](https://grafana.com/docs/k6/latest/using-k6/thresholds/)、[真实源IP分配](https://grafana.com/docs/k6/latest/using-k6/k6-options/reference/#local-ips)。

容量profile还必须配置私有绝对路径LOAD_ASG_CONFIG，参考asg.example.json(替换资源ID/CAM只读角色)。run.mjs先启动watch-asg.py，实际TC3 DescribeAutoScalingInstances分页读取、每个CLB规则DescribeTargetHealth，至少2个现有实例IN_SERVICE/HEALTHY且健康权重>0才baseline_ready；随后START握手与真实k6启动相邻，记录pressure_started/new_instance/expansion_ready时刻。只有新实例每条api/ingest规则HealthStatus=true且Weight>0、可服务实例总数净增长，并在<=180秒时才PASS。创建CVM/生命周期等待中/权重0均不算容量。任一observer或k6失败会终止本轮并清理自己的generator容器，保存asg-events.json。手动调用watch-asg.py时仅在真正开始加压时向stdin写START，不把人工空跑当扩容证据。本地协议测试证明判据，不代表真实5000/10000容量、180秒云扩容通过。

API依据：[ASG实例状态字段](https://cloud.tencent.com/document/api/377/20437)、[CLB健康状态和权重](https://cloud.tencent.com/document/product/214/30694)。
