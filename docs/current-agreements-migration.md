# 当前协议迁移

053_current_agreements.sql 在业务数据库执行。执行前使用 MYSQL_URL 指向业务库并运行 `pnpm exec tsx scripts/audit-current-agreements.ts`。审计只读，只输出聚合数量和重复协议 ID，不输出正文、用户信息或连接配置。

迁移为 agreement 添加 retired_at 与生成列 current_scope。每个范围和类型保留一条当前记录，优先 active，其次 created_at 和 id 降序；minor 全部退役。其余记录保留正文及原版本，设为 inactive 并记录退役时间。唯一索引约束当前记录，包括全局范围，避免并发创建重复协议。version_name 默认 current、is_major 默认 false 用于兼容旧存储，不作为当前业务版本管理。

只清理 site.config（当前草稿）和 site.published_config 四个消费保护字段。site_revision 历史快照不修改；当前历史恢复接口已返回410，不重新开放。配置复制和发布经 activeSiteConfig 过滤。历史同意和购买确认表保留，不迁移订单、资产或权益。

迁移采用 information_schema 检查和 PREPARE 防止重复添加列及索引，数据清理也可重复执行，符合现有分号逐语句迁移执行器。DDL 隐式提交，因此应用失败后修复原因并重跑，不依赖事务回滚。上线窗口应停止协议编辑并先备份业务库；本次开发不会部署。

验证应在临时数据库执行两次迁移，检查重复、minor、全局唯一性、旧配置清理和历史记录保留。域拆分映射中 site 属于 identity，agreement 与 agreement_acceptance 属于 admin。现有统一迁移入口使用默认连接；若使用物理分库，必须按实际迁移流程将 agreement DDL／数据语句应用到 admin，将 site 清理应用到 identity，不能直接把整份脚本投到单个域库。当前审计脚本适用于统一库；物理分库应按表归属分别执行其中只读查询。
