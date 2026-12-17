# 后台体验重构独立验收矩阵

2026-10-16：本轮本地独立最终关卡PASS；正式外部总关卡BLOCKED。唯一当前完整证据`verify-1792086326139-11980`：98阶段、42套件257测试、服务端23测试、24浏览器126场景PASS，0失败/0跳过；575文件首尾及当前指纹一致，清理完成。详见[current-verification.md](current-verification.md)。旧失败历史不拼接为新通过。

## 用户新目标与逐项关卡

| 编号 | 真实操作及断言 | 独立证据与负例 | 当前 |
| --- | --- | --- | --- |
| UX01 | 内容与站点菜单只保留短剧管理/站点管理/代理商 | 真实DOM顺序与3项；原剧集/媒资/上传/站点池/首页榜单能力在相应详情中仍可用，权限不扩张 | PASS（本轮本地） |
| UX02 | 默认短剧列表完整分页，搜索/状态筛选可组合 | 多于一页真实数据，跨页无缺重；ready/total、免费集、价格、分发数、更新时间核SQL/HTTP，金额单位/日期中文可读 | PASS（本轮本地） |
| UX03 | 真空库为el-empty并显示“暂无短剧资源，点击创建” | 使用实际空数据环境/合法作用域，无响应mock；非空库搜不到显示搜索无结果，不冒充空库；无创建权无越权按钮 | PASS（本轮本地） |
| UX04 | list/detail/edit/create/distribute各独立URL二级页 | fresh context直达、刷新、浏览器back/forward；返回保留q/status/page，连续切不同剧不串数据；页面不依赖上一步内存选择 | PASS（本轮本地） |
| UX05 | 从空白UI上传真实封面与3个独立MP4，批量识别/调序/失败项重试/刷新恢复/预览 | 继承STUDIO01–05真实文件/散列/时长与owner/superseded/CAS负例；仅适配导航，不用API代建目标，不弱化原断言 | PASS（本轮本地） |
| UX06 | 已发布内容可编辑并保存草稿，用户端保持旧内容 | 两站先热缓存，修改标题/封面/免费/价格/剧集媒资等后仅草稿变；老签名/新鉴权/列表/详情都保持线上版本；保存后刷新编辑仍恢复草稿 | PASS（本轮本地） |
| UX07 | 明确确认更新才原子生效 | 真实双页陈旧CAS409、同key并发重复成功一次；确认后两站新版本一致、缓存立即失效；失败不部分更新，既有永久权益/订单快照不变 | PASS（本轮本地） |
| UX08 | 全局发布/独立多站分发/全局与单站下架语义保持 | 原STUDIO06–15断言：不泄漏其它草稿、不提前授资格归因/权益、不建渠道、后续整站publish/rollback兼容；新二级分发URL刷新可用 | PASS（本轮本地） |
| UX09 | 站点detail/edit/本站短剧/home榜单/preview/history均独立页 | 每页不同URL与刷新/直达/back；无modal/drawer承载这些主流程；A→B切换与越权站直达真实403，不继承A数据 | PASS（本轮本地） |
| UX10 | 站点基础/外观/商品渠道/首页榜单等原配置功能仍可编辑发布 | 从UI配真实内容/顺序，草稿预览不污染live，CAS版本、历史、回滚原子性及只读角色沿用原测试 | PASS（本轮本地） |
| UX11 | 全后台用户可见字段/关联/价格时间布尔可理解 | 逐个导航和表单实际DOM检查，不显示raw snake_case字段名、active/null、JSON字符串；关联使用名称，错误/空值/状态均有中文；必要用户业务标识值不误当字段label | PASS（本轮本地） |
| UX12 | 登录/RBAC/站点授权及旧功能回归 | admin/operations/support/finance真实登录，UI能力与HTTP403一致；订单/退款/审批/工单/财务/CSV原断言继续，不只审首页截图 | PASS（本轮本地） |
| UX13 | 用户端购买/首手势/断网及多站隔离不退化 | 原首手势4、购买5、清晰度3、网络7、播放事件2等继续；尤其最近完整CI真实Feed网络REJECT须复现闭环 | PASS（本轮本地） |
| UX14 | 新空库完整隔离CI同轮通过 | 新动态清单、0skip、实际构建/媒体工具、源首尾与当前hash一致、本轮资源清理0；由root统一运行 | PASS（本轮本地） |

## 实现前确定问题（源码证据，尚不授新行为PASS）

1. App.vue sections当前内容组9项，包含旧全局剧库/剧集与媒资/媒资管理/上传剧集/站点池/首页与榜单，不符合新3菜单结构。
2. App.vue current与DramaStudio tab/creating/detail使用ref状态；当前页面导航不具备新的list/detail/edit/create/distribute URL合同，刷新/返回不能仅靠ref保证。
3. DramaStudio.loadList仅studioList无分页query，页面本地名称过滤；必须后端分页+筛选合同与真实统计字段，不能前端只截前50条伪分页。
4. catalog/studio.ts studioUpdateDraft明确对published返回409 DRAMA_ALREADY_PUBLISHED，现UI同样禁编辑。新的已发布编辑草稿需正式工作副本/媒资指针与确认更新机制，不能先改线上行或先全局下架冒充草稿隔离。
5. App.vue columns从Object.keys生成，pretty对object直接JSON.stringify，未映射字段回退原key；现存raw标签/JSON泄漏，不能只润色新工作台。
6. 当前站点配置编辑/发布预览及工作台分发使用dialog/drawer；新二级页面要求必须实际迁移原能力，不能隐藏菜单后失去入口。

## 所需生产合同

- 明确路由表（含q/status/page编码、返回地址规则）及权限默认页；测试只按公开URL/可见交互操作。
- 列表分页响应（total/page或cursor的明确语义）与ready/total/free/price/distributionCount/updatedAt的已校验DTO；空库与搜索无结果可区分。
- 发布中内容draft读取/保存/确认更新合同、draft版本与线上版本、媒体替换owner/epoch/CAS/幂等键；失败事务边界。
- 站点详情/子页初始获取及发布预览/历史/回滚合同保留，关联名称由可靠DTO或授权查询提供。

真实云、微信实单/真机/版权等原外部边界保持；上述新体验与数据隔离均是可本地实现及验证的工程，未完成不得外推为账号阻塞。

## 首批真实局部结果（完整新关卡尚未授予）

`qa/evidence/admin-experience/report.json`6项PASS：内容菜单3项、125条真实SQL自有数据7页无缺重并可搜索最后条目、搜索无结果、详情独立URL刷新/back保留参数、6个站点子页刷新无modal、JS0。分页测试等待实际对应page/q响应和DOM同值，不用相同20行count误认完成换页。`qa/evidence/admin-empty/report.json`1项PASS：真实MySQL会话临时空drama表、真实Fastify与前端网络，total0/items[]及精确el-empty文案，无响应stub，连接/随机监听均清理。

已发布草稿/视频/确认原子性与原20工作台链正在新路由下验收；不得以以上局部结果提前授予UX05–14全部通过。4个旧导航脚本已由root明确转交UI agent迁移保留原断言，QA须独立复核其真实结果。

## 本地源冻结候选结果

2026-10-16，`admin-experience/report.json`11/11、`admin-empty/report.json`1/1、`admin-forms/report.json`3/3、`drama-workbench/report.json`21/21、`replica-independent-ux.log`8/8/0skip、`admin-resource-draft-db-independent.log`3/3/0skip。四个旧导航迁移4+4+2+1条结果已读取实物和源，不以producer自评替代；最终完整同轮仍待root新CI。

已闭环真实REJECT：nullable切自定义后ARIA滞留（按输入生命周期同步修）；UTF8 BOM被fetch text剥除导致实际下载缺失（Blob补单BOM）；旧Person详情和channel编辑晚响应跨模块写新UI（实际HTTP响应延迟回归）；>100关联选项/旧详情截断（服务端cursor及客户端遍历刷新）；Person四字段和报表六字段兜底无语义（实际详情/全模块逐页DOM检查）。页面等待采用URL/heading/busy/实际数据语义条件，不强制点击隐藏输入、不用sleep掩盖。

泛表单0/2覆盖使用自有站关联全局免费5的8001，严格保留“不扩大免费范围”与双人审批规则；HTTP形状、审批completed、SQL0/2与恢复真正null均已核。旧1001免费1不允许覆盖2被正确blocked，不是产品缺陷。

原04§2.4.3–2.4.4规定单站下架仍允许永久已购用户由历史/追剧观看，故分测新未购Person拒绝、已购可播但发现隐藏；用户后补全局下架则所有站已购/未购均不可播且永久权益保留。未放松原文规则。
