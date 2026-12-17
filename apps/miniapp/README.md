# 微信小程序开发与验收

此应用使用 uni-app Vue 3 + TypeScript，页面由原生 `view`、`swiper`、`video`、`button` 等组件组成。HTML 原型只提供布局、素材和交互基准。

## 本地启动

先在工程根目录启动 API、MySQL、Redis 和开发媒体服务，然后运行：

```sh
VITE_DEV_IDENTITY=miniapp-visual pnpm --filter @drama/miniapp dev
```

浏览器地址为 `http://127.0.0.1:5175/`。首次默认进入 A 面；`?promoLinkId=4001` 用开发推广链接落地 B 面。开发代理设置固定的本地站点 Host 和微信 Referer，只在 Vite 开发服务器生效。浏览器页面用于验收一期 UI，没有作为第二阶段 H5 站点发布。

`VITE_DEV_IDENTITY` 只在开发构建接受。开发手机号同样需要后端开启 `DEV_ADAPTERS`。生产小程序使用微信登录和手机号动态凭证。

## 构建和检查

```sh
pnpm --filter @drama/miniapp typecheck
pnpm --filter @drama/miniapp build
pnpm --filter @drama/miniapp build:mp-weixin
pnpm --filter @drama/miniapp check:package
```

小程序输出目录为 `dist/build/mp-weixin`。`check:package` 按实际文件字节数检查主包及各分包的 2 MiB 项目预算。AppID、合法域名和平台服务参数通过生产配置提供；本地编译通过不表示真机或微信提审通过。

## 代码位置

| 路径 | 责任 |
| --- | --- |
| `src/pages/index` | 启动分流、发现、搜索、排行榜、推荐、福利、我的 |
| `src/pkg-player` | 播放器、三槽切集、解锁、半屏购买与支付返回恢复 |
| `src/pkg-account` | 会员充值、追剧历史、账单、设置、客服工单、协议 |
| `src/pkg-tools` | 六个本地工具、收藏与关于 |
| `src/components` | 通用 PNG 图标、手机号授权、推荐预览 |
| `src/services/api.ts` | 共享登录 Promise、401 一次重登重放、合同 schema 校验 |
| `src/services/platform.ts` | 微信登录、支付、订阅、截图保护与浏览器开发适配 |
| `src/services/uploads.ts` | 图片类型与大小校验、签名 PUT 上传 |

客户端不维护钱包或剧集购买清单。播放地址只来自服务端 `access`；支付客户端返回后查单，服务端确认到账才重新判权播放。支付恢复上下文保留 30 分钟，处理优先于入口分流。

## 素材与证据

`python3 scripts/prepare-assets.py` 从只读 `prototypes/drama/assets/migration` 生成与显示尺寸匹配的透明 PNG，保留原始阴影；macOS 运行时使用系统 `sips`。照片内容由站点 API 返回，包内只保留头像占位图。

`evidence/*-375.jpg` 是 375×812 浏览器运行截图。独立验收记录在工程 `qa/evidence/miniapp`。本地视频是可实际播放的 12 秒测试素材，用于验证签名和播放器行为；正式版权媒资、AppID 和真实支付退款仍须在上线环境验收。

## 支付回流与账户敏感操作

`services/payment-return.ts` 保存建单返回的支付 AppID、requestId、source、原剧集位置和 30 分钟有效期。半屏支付打开时把 requestId 和 source 加入 extraData；供应商须原样返回这两个字段。来自其他 AppID、错误 requestId/source 或不同原集的回流不会恢复付款界面。普通前台恢复只继续当前上下文的查单，任何客户端成功标志都不用于到账。

`PaymentConsent` 从服务端读取当前协议版本、重大更新、消费提示与监护人要求，用户确认后记录真实协议接受与付款确认，再建单。已绑定手机号换绑先调用微信身份复核；注销页面必须经过本人勾选、微信复核和最终确认，页面加载只读取数据。

视频编码协商：微信端使用 `wx.createVideoDecoder` 对 `src/static/media/hevc-probe.mp4` 做最多 800ms 的实际解码探测；样本由本地 FFmpeg 生成（32×32 黑帧、HEVC/hvc1，无外部媒资），只取得有效原始帧后才请求 `?codec=h265`。缺接口、异常、超时和浏览器预览均上报 h264；H265 正片播放失败后本会话降级 H264 并重新申请签名 URL。探测成功不代表已完成所有分辨率/机型的真实设备验收。API 契约依据微信官方 [api-typings](https://github.com/wechat-miniprogram/api-typings/blob/master/types/wx/lib.wx.api.d.ts) 的 VideoDecoder/start/getFrameData/remove。

## 接口合同

页面只调用 `client.call(operationName, { params, query, body })`；请求和返回类型来自根工程生成的 OpenAPI 客户端。`services/api.ts` 负责微信传输、token 与并发重登，不提供可任意组合路径和 DTO 的业务包装。头像、自动解锁等资料更新调用 `updateMeNative`，原生兼容 header 由合同生成。生成命令在根工程运行 `pnpm contracts:generate`，一致性检查为 `pnpm contracts:check`。`node --import tsx apps/miniapp/scripts/audit-contract-inventory.ts` 比较小程序 JSON operation 与后端 literal 注册；完整审计见 `docs/contract-coverage-audit.md`。

## 埋点与防回退

`telemetry-buffer.ts` 是无网络的有界持久队列，统一补充 `clientType` 与 `source`；`telemetry.ts` 每 30 秒或满 20 条发送，失败批次保留，成功只删除该批次实际记录。`App.onHide` 主动发送。播放器在真实 play、首个有效 timeupdate、ended/error 时记录生命周期，首帧耗时从本集请求开始，观看秒数只累计连续播放增量。半屏授权、付费面板、选择套餐、建单、平台支付回调、追剧/点赞/分享/订阅/反馈均在真实用户操作或服务响应处接线。客户端从不生成 `order_credited`。

`pnpm --filter @drama/miniapp check:api-contracts` 会检查调用者没有恢复通配路径/schema API、没有在页面绕过传输层发网络请求。调用清单在 `evidence/api-callers.json`。独立真实操作事件验收见根工程 `qa/evidence/miniapp-purchase/real-events.json` 和 `qa/evidence/video-events`；浏览器验收不能代替真机首帧性能测量。

## 已发布站点外观与布局

`site-layout.ts` 将服务端布局映射到固定原型组件；显式空数组会隐藏对应所有区块或入口，不回退成全开。首页支持 banner、addHint/collect、must/hot/new/rank、dramas/all、welfare，并保留配置顺序；“我的”宫格按 myEntries 过滤排序。`defaultBTab` 仅决定没有明确分页参数和剧集落地时的 B 面起始分页，推广/支付恢复仍优先。

主题读取主辅色与可选渐变；分页图标只接受 HTTPS 或 `/static/`，不合法/缺失则使用原型独立 PNG。`copy` 覆盖钱包标题、付费须知和福利标题/浮层/规则，空文案回到原型默认。渠道模板 title 非空时显示在付费面板标题位置。推荐套餐优先匹配“推荐/推薦”标记，缺少标记再选当前可见首档。

封面列表通过 `CoverImage` 延迟加载。构建时可设置 `VITE_COS_IMAGE_ORIGINS=https://<已开通数据万象的受控COS或CDN域名>`（多个origin逗号分隔），仅对这些HTTPS来源的无查询参数原图追加 `imageMogr2/thumbnail/<CSS宽×2>x/format/webp`。榜单/网格目标152/218 CSS像素，行封面按72像素；本地静态、外部域、签名URL保持原样，处理失败退回原图。正式域名与COS图片服务权限需运营配置，不能把任意URL当数据万象资源。

相邻集保留原生三槽结构，但完整视频 URL 仅绑定当前槽。仅已授权且具有真实清晰度元数据的相邻地址尝试 Range 首段预取，严格验证206、从0开始的 Content-Range、Content-Length一致及字节上限，且不能覆盖整个文件；不支持则跳过/中止。预算按约3秒视频最高码率加音频36KB及元数据64KiB：H.264 551536B、H.265 401536B，540p仍采用同一保守上限。MP4索引布局与变码率不同，不能保证这段恰好可播3秒，也不保证该独立请求被原生video缓存复用。切集、隐藏、卸载立即取消；微信缺少早期Header事件/状态码时不冒险下载。依据：[DCloud RequestTask](https://uniapp.dcloud.io/api/request/request)、[微信 RequestTask.onHeadersReceived](https://developers.weixin.qq.com/miniprogram/dev/api/network/request/RequestTask.onHeadersReceived.html)。

后台草稿预览专用图片位于 `src/static/h5/photos/preview/`，使用 uni-app 平台专用静态资源目录，仅打包到 H5。预览引用保持 `/static/h5/photos/preview/` 路径；请勿移回公共 `static` 目录，以免这些仅供后台预览的图片进入微信小程序主包。图片保留原始字节，不影响预览清晰度。修改此目录后，应同时执行微信小程序构建与包体检查，并验证 H5 中的图片可加载。

## 微信游客模拟器开发

在根工程执行 `pnpm dev:miniapp:tourist`，将 `apps/miniapp/dist/dev/mp-weixin` 导入微信开发者工具。该命令监听源码变化、设置 `touristappid`，仅在开发输出中关闭域名校验。不要编辑输出目录中的业务代码。

本地 API 需要启用 `DEV_ADAPTERS=true`。游客请求经仅监听 `127.0.0.1:5176` 的代理发送至 `127.0.0.1:3000`，默认映射 `localhost` 站点及 `wx-development-site-a`。可通过 `TOURIST_API_URL`（仅本机 HTTP）、`TOURIST_SITE_DOMAIN`、`TOURIST_SITE_APP_ID`、`TOURIST_PROXY_PORT` 和 `TOURIST_IDENTITY` 显式调整。代理不修改正式后端的站点来源校验。

游客开发包使用独立测试身份；手机号面板提供本地测试绑定。此路径仅在开发构建且显式设置 `VITE_TOURIST_MODE=true` 时启用，正式构建仍调用微信能力。开发绑定不证明真实手机号授权成功，游客模式不验证真实支付。

API、开发媒体服务需分别启动并保持运行。若默认 MySQL 端口已被其他项目占用，使用本地 Compose override 调整映射，并同步调整 API 的数据库域账号连接地址；不要停止其他项目服务。微信 CLI 自动化还要求在开发者工具「设置 → 安全设置」开启服务端口。
