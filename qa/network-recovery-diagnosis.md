# Feed断网验收失败诊断

2026-10-16。旧完整CI `verify-1792078933183-5663`仍FAIL，不以共享环境局部PASS覆盖。

## 独立事实

- 共享3000/5175均真实200，原网络7项断言连续3次通过（未修改业务断言），实际Feed为200001，源`playback-test.mp4`，quality:null，12秒。access重签真实200约15ms，1.878秒恢复至1.895秒，无unlock；visibility始终visible，无ended。`network-diagnostic{,-repeat,-third}.log`及`network-recovery/shared-default-trace.json`。
- 旧CI失败截图时码00:00:00.000、中心播放图标，说明首个“开始实际播放”断言失败更吻合；旧日志没有phase，不能断言已跑至离线阶段。手动暂停的下一项依赖上一项正在播放，故可连带反转。
- 原初始化只等待video元素出现，再读paused，若true则点击toggle。独立受控实传复现（真实媒体延迟100ms，在读取paused与UI动作之间模拟250ms调度延迟）：读取paused=true/ready0/t0；点击前已autoplay，paused=false/ready4/t0.152869；该一次UI点击反而正确暂停到paused=true/t0.173624。证据`network-recovery/stale-paused-observation.json`。这证明旧测试初始化存在TOCTOU竞态；不能倒推出旧CI确切同一时序。应待metadata/实际播放状态稳定再决定是否需要手势，首手势业务另由first-play独立覆盖，不能盲目双击补偿。
- 前序quality-player使用自有站/剧/media，仅读取200001来源；未发现其改共享媒资。Feed配置指向8001而非新工作台2秒目标。12次默认真实进入Feed循环均已实际autoplay，未复现旧CI失败，证据`feed-start-race.json`。

## 确证产品邻接REJECT

`QA_NETWORK_MEDIA_DELAY_MS=500 node qa/network-recovery.browser.mjs`只将真实媒体HTTP请求延迟500ms，不伪造响应。6项行为通过，但pageerror两次未处理拒绝：`The play() request was interrupted by a call to pause()`。重连发play时readyState0，用户立即暂停/离页取消尚未完成play时发生。证据`network-diagnostic-slow.log`与`network-recovery/slow-500-trace.json`。这是可本地修复的异步播放取消处理问题，已提交root生产owner；QA不修改应用。

## 新增追踪边界

原网络断言不变。trace记录真实media play/pause/metadata/error/ended/seeking、UI click、visibility/pagehide/online/offline、每次setOffline前后src路径/秒数/paused/readyState/error与授权响应/quality/耗时。签名query被去除，不打印会话或凭证。trace可区分初始化、重连与主动暂停；仍不能将H5当微信真机通过。

## 修复后独立复测

root新增H5 play Promise处理后，500ms真实媒体延迟原套件7/7PASS（含JS0、重连/同秒/无unlock/主动暂停/离页），首手势3场景及JS共4/4PASS。证据network-after-safeplay-slow.log、network-recovery/after-safeplay-report.json、after-safeplay-slow-trace.json及first-play/after-safeplay-report.json。仅测试初始化等待Feed readyState≥2再依据真实paused决定一次手势，原断网业务断言不变。旧完整CI仍FAIL；新后台重构后的完整隔离关卡尚待统一执行。
