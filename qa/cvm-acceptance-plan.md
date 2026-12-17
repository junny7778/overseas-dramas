# 一期CVM部署纠偏验收计划

权威：用户当前06技术方案§3、§12、§14。一期为CVM + ASG + CLB，K8s仅在§14.2阈值满足后迁移。第10轮原本地关卡的SHA与结论保留，不将新增部署变更伪装成同一冻结产物。

后端公开脚本/参数契约已交付。新增 `qa/cvm.acceptance.test.mjs` 独立14/14 PASS、`qa/health.acceptance.test.ts` 4/4 PASS，证据见 `qa/evidence/cvm.tap`、`qa/evidence/cvm/snapshots.json`、`qa/evidence/health.tap`。QA测试源已冻结，已在新增变更后的冻结整链 `verify-1792068040965-89249` 同轮全部通过。真实云仍BLOCKED。

| 范围 | 有意义的本地验证 | 不能替代的正式外验 |
| --- | --- | --- |
| 容器定义 | 使用真实Docker Compose命令解析配置，不只grep。验证同镜像api/ingest/worker角色、端口边界、api+ingest每机独立CPU/内存约束、worker未暴露公网、密钥环境注入而非镜像内置；不打印解析后的敏感值 | 云上进程启动/真实CLB健康、资源争用及性能 |
| ASG/CLB规划 | 检查实际结构中的min2、CPU60扩/30且15min缩、worker固定2台；真实上报路径优先于通配/api路由，TLS在CLB | 真正ASG扩容、缩容、定时预扩、WAF、TLS及云权限 |
| 发布成功 | 在明确标记的受控Docker/CLB执行器中调用真实发布脚本，核命令与状态记录顺序、健康通过后才挂流、分批逐台操作 | 真实负载下无损发布、连接排空/超时 |
| 新版失败 | 让新版真实脚本的健康/启动命令失败，验证脚本失败退出、自动拉起旧版本并恢复旧状态；未将失败新版本写成当前成功版本 | 真实镜像/外部依赖故障恢复时长 |
| 流量hook失败 | 摘流失败时停止破坏性替换；挂流失败时不得报告发布成功，需恢复旧版并明确无法恢复流量时的失败状态 | 腾讯云CLB实际摘挂流、权限/超时及连接排空 |
| 批次中断与回滚 | 若有fleet入口，第一节点失败则后续节点不执行；手动rollback运行真实脚本并校验版本/健康/挂流结果 | 两台及以上真实CVM与CLB实操 |

替身执行器只能证明控制流，不把假Docker的健康值或假CLB调用认作真实云就绪。容器可解析、既有真实镜像导入与本地服务证据也不能授云部署PASS。新增源的冻结整链已实际执行且PASS，最终关卡详见 `qa/final-gate.md`。


已验证的替身控制流包括：成功发布/固定环境快照回滚；新版健康失败自动恢复旧版；第一次摘流失败即使后续hook成功也绝不stop/up；挂流失败恢复旧版且不报成功；pull失败不摘流；恢复失败保留journal，后续recover恢复；env权限/符号链接/非digest镜像拒绝；worker不调用CLB；fleet首台或第二台失败停止后续、顺序rollback及非法重复inventory拒绝。Linux容器实际root与0600/0700检查保留，假的是Docker/CLB/health/SSH执行器，不是假部署脚本。

健康测试另验证真实API四个路径，以及实际buildApp在受控SQL/Redis/ClickHouse失败时live200、ready503；独立随机端口运行真实编译ingest入口，SIGTERM/SIGINT后exit0且停止监听。此项未模拟成正式云排空或故障恢复性能。


云前工程待办：当前Fastify `trustProxy=false`，需在真实CLB网段/主机代理链明确后完成可信代理配置及伪造XFF边界验证，避免全站用户按代理IP聚合限流；KMS provisioner实现、ASG启动/终止lifecycle绑定与真实扩缩演练仍未完成。以上另见remaining-local-gaps的D节，不归入配置/控制流PASS。
