# 秒图 AI 数据库升级与性能核验

本次升级适用于单机 SQLite 和 Docker Compose 中的 MySQL 8.4。部署前备份数据库和持久化配置，确认备份可以恢复。建议低峰期先启动一个实例，等迁移完成再放量。避免旧版和新版同时处理兑换订单。

## 首次启动

首次访问数据库时，应用创建 `studio_schema_migrations`。核心步骤依次补齐缺列、整理旧任务的幂等标识、创建索引。历史上同一用户重复的请求标识保留最新记录的值，其余标识置空，不删除生成记录。旧兑换订单在首次访问兑换或邀请功能时补齐。

MySQL 要求应用账号有建表、加列、建索引及读写权限。实例通过同一连接上的 `GET_LOCK` 串行升级，等待上限 60 秒。新索引要求 InnoDB 支持 `ALGORITHM=INPLACE, LOCK=NONE`，建索引仍消耗磁盘和 I/O，开始和结束时可能等待元数据锁。旧表缺列或类型升级还可能触发表重建。

MySQL 的 DDL 可能单独提交。失败时保留已完成步骤，排除原因后重试，未完成的步骤会重新检查已有列、索引和数据。SQLite 在写事务内执行迁移，失败会回滚。遇到同名异构索引，应先核对列与唯一性，不要删除线上索引或手动填入迁移版本。

## 上线核验

在测试实例访问首页、登录、图片创作、历史和兑换页面。首次日志应包含对应版本的升级耗时。重启后访问相同页面不应重复执行升级。以下查询仅供 MySQL 只读核验。

```sql
SELECT version, applied_at FROM studio_schema_migrations ORDER BY version;
SHOW INDEX FROM generations;
SHOW INDEX FROM generation_jobs;
EXPLAIN SELECT id FROM generations
WHERE user_id = 'fixture-user' ORDER BY created_at DESC LIMIT 48;
EXPLAIN SELECT id FROM generation_jobs
WHERE status = 'running' AND locked_until < 1800000000000
ORDER BY locked_until, created_at LIMIT 16;
```

关注登录、历史和生成列表接口的 P95、队列领取耗时、数据库连接数与进程常驻内存。普通用户前台每 30 秒刷新余额，管理员每 5 秒刷新任务数和余额。提交、完成、失败、充值到账和兑换触发额外刷新。慢查询日志默认阈值为 250 毫秒，`DB_SLOW_QUERY_MS=0` 可关闭，日志只包含操作类别、表名、时长和内存指标。

## 隔离回归

默认用例使用内存 SQLite 和 MySQL 模拟连接。以下 PowerShell 命令先检查常规回归，再串行启动临时 MySQL 8.4 容器。每个容器只绑定本机随机端口，使用临时凭据和内存数据目录，结束时自动移除。使用项目部署的字符集与排序规则。支付用例使用测试密钥和模拟回调，不会发起真实扣款。

```powershell
node --test --test-concurrency=1 scripts/campaign.test.cjs scripts/history-library.test.cjs scripts/payments.test.cjs scripts/performance.test.cjs scripts/video-timeout.test.cjs scripts/workspace-video.test.cjs
$env:STUDIO_TEST_MYSQL = '1'
$env:STUDIO_TEST_BENCH = '1'
$env:STUDIO_TEST_STANDALONE = (Resolve-Path '.next/standalone').Path
node --test --test-concurrency=1 scripts/payments.test.cjs scripts/performance.test.cjs
```

`STUDIO_TEST_STANDALONE` 指向与当前代码匹配、无生产环境配置的独立构建目录。其中应有 `server.js`。省略该变量时跳过 HTTP 验证。测试覆盖访客、普通用户和管理员的页面响应、登录后旧链接跳转、余额和任务统计。它不覆盖浏览器内的交互、外部生成或真实支付网关。

`STUDIO_TEST_BENCH` 启用 75,303 条生成记录及 78,060 条队列记录的模拟工作负载。基线包含原有单列索引和请求幂等索引。对照组在同一容器中增加新索引，逐项比较结果，输出执行计划、预热后 20 次查询的中位数和 P95，以及 8 并发下 100 次混合读取的总时长。建库阶段日志包含造数和基线采样时间，不宜用作生产升级时长。队列数据均已结束，过期扫描仅代表空闲场景。
