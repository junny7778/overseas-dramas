# 投放前的点播 CDN 预热

全局管理员在剧目列表选择「预热前十集」，确认后提交后台任务，任务弹窗可刷新状态。剧目可以尚未上线，但不能归档，版权须有效且备案完整；只选集号1至10内已发布、媒资ready的视频。默认包含已准备好的720p/540p与双编码版本，按实际原地址去重，不请求未购用户的播放接口、不创建权益或扣币。

配置 `VOD_PREHEAT_HOSTS` 为已登记点播域名的逗号列表。只接受这些域的HTTPS原始MP4地址，不接受用户名、端口、现有签名或其他query/hash。点播密钥与应用ID使用既有受控配置；签名Key已配置时，worker为云预热请求临时签名，不向客户端发送原地址或签名地址。

`POST /admin/v1/dramas/{id}/preheat` 接受8至100字符的 `idempotencyKey`；同管理员/剧目/key复用同一记录，若媒体计划变化则409。`GET /admin/v1/media/preheats/{id}` 只返回任务进度、RequestId和错误，不返回视频URL。失败任务可调用 `POST /admin/v1/media/preheats/{id}/retry` 重排未确认批次，保留已确认receipt；pending/processing/submitted重试不再次排队，旧worker后续恢复也会按同一任务锁和receipt跳过。若媒资已变化，旧任务重试409，后台提供「重新提交新计划」明确创建新任务并重新确认配额。三接口要求全局管理员，限制共享云额度的使用范围。

worker通过腾讯云点播 [PushUrlCache](https://cloud.tencent.com/document/api/266/35481) 提交，每批最多20个地址。该API只回RequestId；每批确认后单独持久保存，失败重试继续未确认批次，完成后重放不再次调用云API。响应丢失存在供应商已接受但本地未确认的窗口，重复预热不改变用户资产，但可能再次消耗云配额；不承诺云端恰好一次。

状态 `submitted` 只表示云接口接受全部批次，`deliveryVerified=false` 始终保留。正式上线仍需检查云端预热结果、边缘命中和回源流量；本地协议夹具只证明筛选、批次、失败恢复与幂等流程。
