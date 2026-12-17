# MySQL备份与隔离恢复

入口 `node infra/backup/backup.mjs create|archive|prune|drill <full-id>`。Node24、Docker及MySQL8客户端必需。`node infra/backup/selftest.mjs`用自建临时MySQL证明全量1行、写入后binlog恢复2行，finally销毁源和目标，不使用项目共享库。

配置绝对路径环境变量 `BACKUP_DIR`、`BACKUP_KEY_FILE`(>=32随机字节、0600/0400)、`BACKUP_MYSQL_CNF`(0600 MySQL客户端配置，含host/user/password和TLS选项)、`BACKUP_DB`，以及可选 `BACKUP_NETWORK`(本地可用container:自建源容器，云库用bridge)、`BACKUP_RETENTION_DAYS`(>=7)。密钥应从KMS注入私有文件，单独备份密钥；丢失密钥无法恢复。备份目录需独立持久盘，并定期复制加密产物到异地存储。

create拒绝非InnoDB表或不足7天的服务端binlog保留期，使用single-transaction/source-data=2/flush-logs；备份期间禁止并发DDL。账号需SELECT、SHOW VIEW、TRIGGER、EVENT、RELOAD、REPLICATION CLIENT、REPLICATION SLAVE及对应例程查看权限。数据库binlog_expire_logs_seconds须>=604800或0，备份账号不静默修改服务端策略。source-data记录一致性坐标。gzip流经AES-256-GCM，随机salt/IV，manifest含ciphertext SHA256、认证tag和HMAC；验证完整性后才恢复，错误密钥/篡改拒绝。

archive轮转当前日志，下载已关闭raw binlog并加密，按server UUID和文件名去重。官方mysql8最小镜像不含mysqlbinlog，工具默认单独使用固定digest的官方mysql:8.0-debian(amd64)，Mac ARM用Docker模拟；可配BACKUP_BINLOG_IMAGE/PLATFORM替换为已验的同版本原生工具镜像。数据库服务器和恢复目标仍为原生mysql:8.0。

`drill <full-id>`只会创建无端口、无共享卷、随机凭证的独立tmpfs MySQL容器，恢复原库名，输出每表行数。没有可指定生产/共享库目标的恢复参数。设置 `BACKUP_REPLAY_BINLOGS=true`按全量坐标回放同server的连续binlog链；仅目标database被筛选，缺开头/缺段拒绝。`BACKUP_STOP_DATETIME='YYYY-MM-DD HH:mm:ss'`可止于指定UTC时刻(工具默认UTC环境)，结果仍是独立演练库。误设停止时间不可当完整恢复证据。结束后销毁目标，业务数据不落共享卷。

prune保留最近>=7天全量、窗口前最近全量锚点、从最老锚点坐标起的binlog；没有可用全量的binlog不删除。每日full timer和每5分钟archive timer已提供，需按安装路径启用并监控非0退出；每季度人工触发隔离drill并留存结果。5分钟归档存在最多5分钟远程归档RPO，不等同于零丢失；云MySQL自身binlog/备份保留仍需启用。

依据：[MySQL一致性备份](https://dev.mysql.com/doc/refman/8.0/en/mysqldump.html)、[raw binlog归档](https://dev.mysql.com/doc/refman/8.0/en/mysqlbinlog-backup.html)、[时间点恢复](https://dev.mysql.com/doc/refman/8.0/en/point-in-time-recovery.html)。本地演练不替代云端权限、异地持久盘与季度恢复实操。

隔离 `drill` 另外将 dump 声明中的来源 `DEFINER` 重绑定到演练容器当前用户，使缺少来源账号的视图、存储函数与触发器可以实际执行。只对 SQL 声明位置处理，字符串内同名文本不改；原始加密 dump 不修改。结果明确输出 `rebasedDefiners` 和 `aclRestored:false`：此演练证明结构、数据和 PITR，不恢复生产账户、授权或 definer 安全边界。正式灾备的账号/授权恢复须独立按最小权限执行。
