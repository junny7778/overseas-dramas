# 短剧管理工作台独立验收

2026-10-16：本轮本地独立最终关卡PASS；正式外部总关卡BLOCKED。唯一当前完整证据`verify-1792086326139-11980`：98阶段、42套件257测试、服务端23测试、24浏览器126场景PASS，0失败/0跳过；575文件首尾及当前指纹一致，清理完成。详见[current-verification.md](current-verification.md)。旧失败历史不拼接为新通过。

## 最新目标（覆盖旧“当前站一键上架自动关联”目标）

内容工作流是全局创建→图片与批量视频上传→预览→确认全局发布，到此结束；创建不选站，全局发布不写任何站点pool/channel/配置。站点分发在独立页面多选站点；推广在详情独立操作。不得继续按旧自动关联目标验收。

## 权威结果与测试数据

真实浏览器从新建表单创建自有剧目，禁止先用API/SQL创建目标剧目。可使用API/SQL准备独立站点、授权账号与不相关草稿，并用于独立核对结果。所有目标剧目、封面、上传任务、集号映射、全局发布、站点分发及推广必须由实际UI创建。浏览器不可伪造成功登录/上传/处理/播放响应。

使用ffmpeg实际生成至少3个H264/AAC MP4，分别红/绿/蓝画面、2/3/4秒、不同SHA256；记录源散列、ffprobe和上传存储文件散列。文件顺序故意混乱，名称包括第03集、EP01、02等；另准备重复集、缺集、无集号、非MP4和损坏MP4。失败用一次真实请求网络中断/服务端真实处理失败，不以假ready响应替代。

| 编号 | 浏览器行为/边界 | 独立HTTP/数据库及媒体证据 | 关卡 |
| --- | --- | --- | --- |
| WB01 | 登录→短剧管理→空白全局新建，填写标题/简介/备案版权/标称集数/免费规则，直接上传真实封面图；无需选择站点、填写URL或任何ID | 真实create响应与新SQL记录一致；draft；封面实际上传存储/回显，拒非图片/过大/越权；全部site草稿/live和版本均不变，无pool/channel/资格/权益/归因副作用 | PASS：STUDIO01/01B：真实空白表单+PNG存储SHA；size/MIME/magic400、finance403、同bytes200/同签名异validPNG同size409，原文件不变 |
| WB02 | 一次选3个真实MP4；文件名识别集号、明确展示映射；上/下移或改集号后预览映射再上传 | 每个请求filename/episodeNo对应当前UI；最终3个唯一episode及3个独立media，时长/散列分别对应源，不复用旧共享片 | PASS：STUDIO03/05/09：一次乱序选择3文件、识别1/2/3、上下移映射、实际每集不同SHA和2/3/4秒，后台+两站视频currentTime及截图 |
| WB03 | 重复集、缺集、未识别名称、超总集号、损坏/非MP4 | 明确中文阻止/标注；不静默覆盖；缺集不允许不完整全局发布；文件失败不让整批假ready | PASS：STUDIO02/04B/04C：重复/缺集实际UI拒绝且0上传请求；已有集无确认/旧版本409；out-of-range400；损坏MP4修复后400且原集不变 |
| WB04 | 其中1个上传中断，其余可完成；仅失败项重试 | 成功任务/媒资ID/源散列不变；重试不重复上传成功项，不额外生成episode，迟到旧请求不能覆盖新选择 | PASS：STUDIO03/04/04D：一项真实PUT中断、2成功保留，刷新只重试失败项；实际严格7域HTTP+ffmpeg旧处理延迟2秒，新完成后旧finalize409，superseded不能重放 |
| WB05 | 处理中/部分失败后刷新，回到同剧详情；恢复服务器任务状态，失去File对象时明确要求重选失败项 | 不使用伪造File持久化或把pending当成功；任务列表真实reload；重新选择映射不串集 | PASS：STUDIO04：刷新查真实任务，ready恢复，pending明确需重新选择；成功两项各仅1次PUT，失败项2次 |
| WB06 | 管理页逐集实际播放、能切第1/2/3集 | 实际video.currentTime递增、画面截图/像素及实际媒体响应/源散列；3集不同duration和URL；无旧fixtureclip | PASS：STUDIO05：逐集真实HTML视频currentTime>0.2与截图，下载响应SHA逐一等于红/绿/蓝来源；时长2/3/4秒 |
| WB07 | 预览后确认发布，仅完成全局内容published，流程到此结束 | 全局drama/episode合规可用；全部site的draft/live/config/pool/channel/promo/版本/历史快照均与前一致；未分发的任何站均不可发现/播放；发布不授资格/权益/归因 | PASS：STUDIO06：确认globalpublished，3站全部draft/live/config/versions/revisions逐项完全不变，3站未分发不可见/不可获取播放，Person状态不变 |
| WB08 | 反复点击/刷新后重复全局发布/独立分发；两个页面并发编辑/上传/发布，旧版本冲突 | 仅200幂等或409明确冲突，无500/重复关联/重复episode/丢更；旧请求不能覆盖较新媒资；幂等重放无额外版本/副作用 | PASS：STUDIO07/14：重放UI同命令create20并发/publish20并发全200同结果，版本不额外增长；陈旧编辑409；同名两个全新UIintent生成不同ID |
| WB09 | 站点运营、只读/客服/财务等非全局内容权限不能全局创建/上传/发布；分发仍核每站授权；不能预览/完成他人上传任务 | 真实403/404，伪造body siteId/dramaId/uploadId不能绕过；站点作用域和任务owner双核 | PASS：STUDIO01B/04C/07：finance封面403，support/finance studio403，operations越权上传GET+complete403，未授权站分发403；单站stale使整批409且所有站状态不变 |
| WB10 | 独立站点分发多选A/B后，小程序两站可发现并播放每集，未选站C不可见 | 实际bootstrap/discover/episodes/access和video.currentTime/画面；不直接注入UI条目；全局published且本站active两条件缺一不可见；用户未购付费集仍locked，无分发授权益 | PASS：STUDIO08/09：独立多选A/B仅两站active，C不分发且不可发现；两个fresh站各3集真实播放，个人资格/归因/权益/转化未新增；locked另local-preview02验证 |
| WB11 | 详情单独生成推广，选已有渠道及具体集号，复制实际链接 | 创建/全局发布/分发均不自动新增channel/promo/qualification；显式推广创建才新增，关联当前站/当前剧/所选episode；推广生效发布边界明确且不带其它草稿 | PASS：STUDIO13：明确B/已有渠道/第2集生成推广，不多建渠道，不提前给用户资格；复制调试URL匹配站点/AppID；不冒充正式码 |
| WB12 | 单站停用A与全局下架分别操作 | A停用仅A不可发现/播放，B仍可播放；全局下架后A/B均不可发现/获取播放，即使已有站点pool active仍无效；其他剧不受影响 | PASS：STUDIO11/12：A停用只A拒绝、B播放和版本不变；预热两站目录缓存后globalarchive全两站3集拒绝，pool关联与个人记录不动 |
| WB13 | A/B各有其它草稿，独立分发本剧不泄漏；随后用户明确整站发布，再历史回滚 | 只本剧pool live改变；其它config/home/channel/promo/pool草稿仍草稿；新live revision不占未发布draft版本；后续整站publish成功，不出现REVISION_CONTENT_CONFLICT；rollback可用且不跨站污染 | PASS：STUDIO08/10：独立live/draft新版本分开、其它草稿不泄漏；实际后台整站publish后草稿生效，历史revision1回滚成功，重新分发可用 |
| WB14 | 开发多站链接A/B用fresh browser；同tab切站/刷新，生产尝试devPreview | site+AppID隔离token/entry/payment/pending-events/appearance/home/prefetch；零activation/归因/永久资格；锁集仍playback=null；production与native不启用开发header/preview。旧支付/缓存/登录原断言回归 | PASS：STUDIO15：同tab A→B→reloadB→A，实际不同session、LOCAL_PREVIEW、events、brand/home缓存隔离，真实A待支付订单只回A查询；development-site3/local-preview3另证生产/DEVfalse403和未购locked；旧支付/缓存/登录由全量CI回归 |
| WB15 | 执行新版完整隔离CI | 动态新套件被发现，空库迁移/编译/全API/后台与小程序回归同轮PASS，首尾与当前fingerprint相同，资源清理0；不沿用旧533文件 | PASS（本轮本地） |

## 历史风险及已完成闭环

1. 旧 `MediaUploadPanel.vue` 只有一个File与单个drama-vod-task，目标剧目要先在其它菜单创建，没有多文件队列、调序、失败项状态恢复或逐集播放。原vod.browser先API建剧，不能充当WB01。
2. 旧media.finalize按(drama_id,episode_no)执行ON DUPLICATE覆盖媒资，没有请求版本或显式替换意图。并发同集上传/迟到完成可覆盖较新媒资，需新协议明确重试与替换。
3. 旧publishConfiguration对站点4张draft表整表复制并发布config。全局发布完全不应调用它；独立单剧分发若直接复用会把其它草稿一起发布。WB07/WB13必须实际比较所有草稿/live快照和后续整站发布/回滚兼容。
4. 旧上传状态GET限制owner（global admin例外），但complete只检查admin后按uploadId处理。新工作台不能保留跨操作者任务完成/文件绑定越权路径；新增批量接口也必须逐项核作用域。
5. 一次选多文件后刷新无法保留浏览器File本体。恢复目标应是服务器已有任务状态和明确重选失败文件，不能宣称自动续传未上传字节。

以上为新工作台实现前确认的问题，均已由WB01–14真实行为测试闭环；不再作为当前未实现项。单功能与WB15完整新版CI均本地PASS。正式VOD转码、微信真机、真实版权/供应商/云发布保持原外部边界；通用工作台与本地真实文件链路必须完成后才可本地PASS。

## 当前独立证据与限制

- `qa/evidence/drama-workbench/report.json`：最新同轮run `qa-studio-1792086589118`，22/22PASS、JS错误0，目标内容从UI创建。`late-finalize.log`是实际隔离Fastify监听+7域pool+真实ffmpeg，只对旧任务ffprobe加延时控制时序，不模拟成功处理。补充替换是同UI目标的HTTP并发边界，不替代前面的真人创建/上传链路。
- `qa/evidence/development-site.tap`3项、`studio-upload.tap`4项、`local-preview.tap`3项，最新原断言均PASS；Node无显式编译DEV标志时不启用客户端覆盖，生产入口guard403是实际Fastify路由受测配置，不冒充正式微信设备测试。
- 坏MP4曾真实500（req-j3/后续req-lh），已REJECT返工；新完整run明确400 INVALID_VIDEO、taskfailed且既有集版本/媒资不变。工具缺失/超时属于503，与无效输入分开。
- 持久共享本机体验内容副本在 `qa/evidence/drama-workbench-shared-demo/persistent-demo.json` 和 `workbench.png`。保持主剧全局published、Bactive；完整CI临时卷会照常清理，不以其临时URL作交付体验链接。
- WB15完整本地PASS：`verify-1792086326139-11980`，98阶段、575文件首尾/当前一致、0skip、媒体工具运行与清理均独立核验。正式云/微信/版权外验不在本地PASS范围。

## 首次播放体验回归

默认Chrome策略下，未静音、未调用DOM.play、未增加允许自动播放参数的fresh context曾复现：带声autoplay被拒绝后，UI错误显示已播放，第一次手势反向暂停。实际主播放器进度按钮/画布及Feed各单次点击现均启动真实视频，随后单次暂停/恢复正确；`qa/evidence/first-play/report.json`4项PASS。邻接播放器4、断网7、清晰度3、购买5项均保留业务断言通过。旧断网/清晰度setup中补偿旧缺陷的两次点击已改为依据真实paused状态单次点击并等待播放。最新完整运行`verify-1792086326139-11980`同轮重新通过；前述旧失败原样保留。
