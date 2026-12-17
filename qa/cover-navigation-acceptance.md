# 封面与统一返回：本轮定向独立验收

2026-10-16，**定向PASS**。本轮未重跑完整98阶段；历史完整CI `verify-1792086326139-11980` 不覆盖此后源码变化。正式微信、支付与云上线外部关卡仍BLOCKED。

| 实际执行 | 结果与证据 |
| --- | --- |
| 主工作台与封面 | `qa-studio-1792122642094`，24/24 PASS，JS错误0，进程实际exit0；[report](evidence/drama-workbench/report.json)、[完整日志](evidence/cover-workbench-final-scope.log) |
| 列表、状态与返回 | `qa-cover-nav-1792122714359`，7/7 PASS，JS错误0，进程实际exit0；[report](evidence/cover-navigation/report.json)、[完整日志](evidence/cover-navigation-final-r2.log) |
| 严格域真实数据库 | 受影响草稿/完整资源3/3 PASS、0skip，ENFORCE_DOMAIN_DB=true；[日志](evidence/cover-studio-db-scope.log) |

主链从空白UI上传实际PNG及3个不同H264 MP4，保留识别调序、失败项重试、刷新恢复、真实预览、全局发布、多站分发、已发布草稿隔离/CAS/权益保留等原断言。新增缺封面前端阻止请求；实际HTTP缺失/空白创建与显式空白保存均400 COVER_REQUIRED，数据库不变。历史空封面只在新建自有fixture上模拟，仍可读取，省略封面的保存也拒绝；真实上传后保存、刷新与图片散列回显通过。已有有效封面的部分更新可省略字段并保留原值，不把此合法语义误判为绕过必填。

列表真实拆成封面与短剧名称两列，移除单集价；历史空图和破图均为44×62统一“暂无封面”。状态只有草稿/已发布/已下架，实际最终文字色分别为rgb(144,147,153)、rgb(103,194,58)、rgb(245,108,108)，按CSS过渡完成后核验。只创建并清理自有25条列表fixture，未修改共享历史内容。

统一返回实际只有一个可访问名称“返回”的按钮，含SVG，位于全局h1上方；详情页Enter键返回保留q/page/pageSize。主列表无返回，新建页必填封面标记、通用表单返回其主模块、站点嵌套新建返回本站home列表、本站home返回站点主列表均通过。旧测试中的“返回列表”选择器已适配“返回”，业务断言保持。

两个测试进程均正常收尾：page/browser关闭与SQL池关闭返回、report落盘，exit0；独立检查其进程均已消失，没有强杀用户浏览器或共享服务。前轮用户中断造成未写report的执行不计完整通过，旧报告未被冒用；本表只引用本轮最终新report。

1440像素实际截图：[列表两列与状态色](evidence/cover-navigation/list-cover-title-status.png)、[标题上方SVG返回与封面必填](evidence/cover-navigation/new-cover-required-top-back.png)。
