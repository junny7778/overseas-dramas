# 身份合并与域权限迁移设计

本文描述已实现的域连接和合并协议。严格本地实例使用七个真实MySQL域账号，默认运行连接为job低权限账号；开发故障注入才另持维护连接，production禁止该连接。独立QA已在严格实例完成29项HTTP、资产/worker/通知/报表/转化公开入口回归；具体证据见根qa/evidence。外部生产联调仍单独验收。

## 事件状态转换

| 状态 | 所有者/动作 | 下个事件 | 幂等凭据 |
| --- | --- | --- | --- |
| pending | 身份冲突登记，保持来源身份不切换 | 审批同意 | merge ID |
| approved / freezing | 身份域将双方person置merging，吊销会话；资产域收到冻结指令锁双方wallet并置frozen | 同资产事务完成冻结和搬移 | asset_merge_receipt(mergeId,phase) |
| frozen | 资产域在自己的同一事务搬批次、钱包、订单、会员周期与已购；重复购写消费冲销与退款流水 | merge.assets.applied | 同receipt，资产事务+outbox |
| assets_applied | 互动域复制追剧、历史、授权和偏好；金融签到/赠币claim随资产域迁移，保持最新进度和授权次数规则 | merge.engagement.applied | engagement_merge_receipt(mergeId) |
| engagement_applied | 身份域迁openid/unionid/phone alias/B资格/首触当前归因，源person置merged；目标仍merging，吊销原会话 | assets.merge.release | person_merge.phase identity_applied |
| releasing | 资产域按debt决定目标frozen，来源保持冻结；不改person | assets.merge.released | asset receipt released |
| completed | 身份域开放目标person、merge记completed，客户端重新登录发新会话 | identity.merged | person_merge终态条件更新 |

- 每步本域事务同时写业务状态和outbox，至少一次执行。
- 上游状态未满足返回可重试错误；同phase重复执行返回已有结果。
- 来源在首步后不能继续产生资产写；账户merging时login返回IDENTITY_MERGING，不签发可用会话。
- 自动无资产合并仍执行相同协议，但可在单体请求内按顺序驱动各域公开命令，期间没有嵌套跨域事务；资产域冻结后再次确认来源无余额、未过期会员、已购、订单、债务、币批次。任何冲突转审批。
- 来源无资产自动并入已识别目标；不允许把有资产来源自动并入新空目标。
- 失败保持冻结及可重试phase，禁止先删除来源person再搬资产。
- 单集冲销保留原coin_consumption，以不可变reversal记录有效消费，避免后续订单退款重复计债。

## 数据库账号与服务边界

身份域：agent/site/phone/anchors/entry/promo/qualification/attribution/config版本；资产域：wallet/lot/ledger/消费冲销/权益/商品/订单/退款/对账；内容域：drama/episode/media；互动域：follow/like/progress/subscription/notification；金融签到与reward_grant归资产域，首页/站点剧库及全部发布快照归身份域；服务域ticket/faq/agreement由admin账号所有，公开support模块提供操作；后台域：admin/session/approval/audit；job域：job租约；analytics：ClickHouse/report。

每域独立连接账号，只授权本域读写表和job的受限追加接口，不授全库SELECT或跨域写。事务内禁止调用会重新获取其他pool连接的查询；必须使用事务前得到的配置与业务快照，或本域镜像/事件投影。资产一致性判定走资产主库。跨域查询只走公开index接口；后台CRUD转发所属域公开命令而不直写表；跨域报表只由analytics的只读视图执行。

首次钱包改为资产域lazy初始化；身份域只建Person/锚点。资产接口walletLock先查锁现有行，仅不存在时在本域初始化再锁行，避免身份域获wallet INSERT权限。

## 验收门槛

1. 原有26组HTTP及资产退款/冲销/会员周期用例全部复过。
2. 对每个phase，重复执行、进程中断、worker重启后正确收敛，来源冻结不可消费。
3. 模拟双方资产冲突，重复单集退回一次；后续来源订单退款无phantom debt。
4. 使用每个域实际MySQL账号，对自己的表写成功、对其他域写/未授权读SQL报权限错误。
5. admin内容、支付、身份、服务真实浏览器路径不依赖拥有全库权限的运行账号。
6. CI数据库权限测试和代码依赖检查均通过；不能用静态lint代替真实GRANT拒绝测试。

## 并发与待落库进度

登录以identity_anchor_guard的openid/开放平台unionid摘要按字典序加排他行锁；未命中的site_user普通读不持间隙锁。公开数字ID由identity_sequence独立行分配，不依赖随机截断或历史Person主键。合并冻结双方会话后先flush双方Redis待落库进度，再运行互动迁移；receipt重试保留同一来源。

## 归因冻结与已合并身份注销

站点来源按Person×站点保存于site_acquisition。新站点身份先标为pending，在首次入口解析事务中确认为promotion或direct，后续入口不能覆盖。049迁移把旧推广记录标为legacy_promotion，其余旧用户标为unknown；这些记录不能证明首次获客，不计入确认渠道新客。首次推广记录与最新推广记录仍保存在attribution，触达历史保存在attribution_touch，不再设站点归因过期天数。事件按发生时间选择最后一个不晚于该时间的触达，并冻结后入队。

每次外部进入生成绑定Person×站点的site_visit，客户端仅在内存保存visitToken，商品列表和下单通过X-Visit-Token使用同一上下文。技术访问凭据有效期为7天，与渠道统计无关。站内跳转复用上下文，重新直接进入使用站点商品；停用渠道回退到站点配置。新订单冻结version=2、acquisition、first（首次推广）、current（最近推广）、visit（本次入口）和paymentTemplate；旧订单快照不重写。内部质量统计按acquisition，广告回传按下单时实际生效的visit，不能将首次渠道的终身消费直接回传为广告点击转化。

账号合并选择更早的有效首次进入事实（pending不覆盖已确认事实），最近触达选择时间较晚者。双方访问凭据清除，来源变更触发受影响获客日期的报表重算。注销删除来源事实和访问凭据。024迁移前未记录的中间触达无法恢复。

合并目标已有手机号时，源手机仅保留指向目标的哈希别名并立即删除源phone_binding密文。后续合并把既有别名统一改指最终目标。注销沿status=completed的merge关系，且仅纳入source Person状态merged的祖先，逐个清理头像/工单及未关联本地上传、互动记录、ClickHouse个人事件和转换标识；身份事务再删除祖先残留手机号并匿名化昵称/头像。不纳入pending合并或独立第三人。所有步骤成功后才将注销请求标为completed；中途失败由同一请求重试。
