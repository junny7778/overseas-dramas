# ADR-001：模块所有权与分析读模型

状态：本地实施与独立授权验收通过，2026-10-15；正式云账号仍待配置。

按06按域组织模块，资产域将wallet/entitlement/commerce放入同一事务模块apps/server/src/modules/assets，保证扣币+权益、订单+入账可原子提交；拆成三个独立数据库账号会破坏事务，故域账号是最小授权单位。跨域只通过index.ts公开函数。禁止跨apps import。类型引用不构成运行时循环依赖。

analytics拥有ClickHouse events/entry_logs、report_daily与Redis统计读模型。T+1汇总允许只读查询资产/身份/内容域的报表字段，分析域账号仅对明确的v_analytics_*最小字段视图拥有SELECT，不拥有业务基表SELECT；不得修改源域表，不得把分析读库结果用于权益或余额判定。该显式例外避免将大批导出HTTP调用引入夜间聚合。worker只调各域公开函数，job表归调度器所有。

本地已创建identity、assets、catalog、engagement、admin、job、analytics七个独立MySQL账号和连接池。`ENFORCE_DOMAIN_DB=true`要求域连接齐全且不同；普通开发可显式使用统一连接便于调试，完整回归使用七账号。维护账号仅用于迁移与开发QA初始化，业务路径不降级使用它。

资产账本、消费和冲销表的域账号不拥有UPDATE/DELETE；跨域业务通过公开模块入口和幂等outbox执行，审批决议与业务执行状态分别记录。分析通过最小视图读取必要报表字段，源码边界检查与MySQL真实拒绝测试共同证明本地隔离，证据见`qa/evidence/domain-db.tap`。云环境仍须实际注入七账号、验证授权和备份恢复。


发布快照以`(site_id,id)`为主键。站点资源从A移到B时，两站草稿版本均增加；B可以先发布，A的旧有效快照只在A发布后清除。运行时所有快照关联必须包含site_id，不能仅凭同资源编号跨站关联。站点资源写入与发布均先锁站点，跨站按编号排序取锁，减少互相等待和死锁。

回滚历史版本若发现对应草稿资源已归属另一站点，会返回409 `REVISION_RESOURCE_MOVED`且不修改任一站点。需先处理跨站资源归属，避免一次站点回滚夺取另一个站点的资源。一般同站配置回滚仍自动恢复并发布为新版本。
