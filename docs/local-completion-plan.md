# 无外部账号工程补齐

目标：实现并独立验收现有04/06方案中所有可在本地开发的工程；仅把真实账号、第三方未公开协议、真实资源与真机证据列为外部条件。不能把可编写的通用适配器或运维流程留给外部团队。

| 范围 | 实现所有者 | 独立验收 | 本轮状态 |
| --- | --- | --- | --- |
| 可信代理链、IP/Person原子限流、请求日志、设备领奖风险 | 主Agent，server及nginx | QA真实Redis、Fastify与nginx链路 | 局部及新整链通过 |
| 内容与历史SELECT-only副本，资金和鉴权主库 | 主Agent，server | QA真实DB与读写走向 | 局部及新整链通过 |
| CAM/KMS配置下发、原子轮换、ASG通知/生命周期/恢复 | 后端Agent，infra/cvm（nginx除外） | QA本地协议服务、真实Linux root脚本 | 局部及新整链通过 |
| 备份/binlog归档/保留策略/隔离恢复演练 | 小程序Agent，infra/backup | QA真实隔离MySQL/加密篡改检测 | 局部及新整链通过 |
| Prometheus/Alertmanager/Grafana及告警测试、压测工具 | 小程序Agent，infra/observability与loadtest | QA真实promtool/本地低流量 | 局部及新整链通过 |
| 随机安装标识、网络恢复续播 | 小程序Agent，apps/miniapp | QA真实浏览器及HTTP | 局部及新整链通过 |
| 目录Redis配置缓存、首页先缓存渲染、CLS日志配置 | 主Agent与小程序Agent按目录所有权 | QA缓存失效/真实浏览器/官方采集配置协议 | 局部及新整链通过 |
| 推广落地并行预取、登录重试、支付结果分类、封面优化 | 小程序Agent（预览接口主Agent） | QA真实浏览器/HTTP | 局部及新整链通过 |
| 双编码720p/540p元数据与播放选择 | 后端Agent+小程序Agent | QA真实媒资协议/HTTP/弱网交互 | 局部及新整链通过 |
| 前十集CDN预热队列、权限、批次与后台入口 | 主Agent | QA真实DB及独立云协议夹具 | 局部及新整链通过 |
| 空库整链、容器、UI回归和资源清理 | 小程序Agent执行verifier，QA独立审计 | 新冻结源码首尾指纹、完整日志 | 89阶段PASS，独立QA总复核通过 |

开发者不修改QA测试；QA不修改生产代码。单个模块失败返工后重测，不以固定轮数停止。所有源码稳定后再运行最终整链，历史PASS只保留历史范围，不套用到新代码。

新冻结记录：`qa/evidence/ci/verify-1792072939565-22906/manifest.json`。39套件243项+服务端14项，均0跳过；19浏览器套件85PASS，533个源文件首尾一致；清理通过。
