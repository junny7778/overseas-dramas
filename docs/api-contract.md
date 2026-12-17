# HTTP合同 v1

下列为阅读摘要；完整且可执行的48项小程序操作见`packages/contracts/src/operations.ts`与`packages/contracts/openapi/core.json`，109项后台操作见`packages/contracts/openapi/admin.json`。请求/响应类型和客户端均由OpenAPI生成，变更后执行`pnpm contracts:generate`，检查用`pnpm contracts:check`。

基础路径 /api/v1。成功直接返回JSON对象，不套data；失败HTTP状态+{code,message,requestId}。ID全部string（BIGINT不可转JS number）；时间ISO8601，金额分、币整数。分页{items,nextCursor:null|string}。Authorization: Bearer opaque-token。站点由Host解析，小程序再校验Referer AppID；开发允许明确白名单域名，不接受客户端siteId。所有写入使用JSON。

## 一期用户接口
- POST /auth/login {code} -> {token,personId,publicId,expiresAt}
- GET /site/bootstrap -> {version,brandName,logoUrl,theme:{primary,secondary,gradientStart?,gradientEnd?},defaultBTab,tabIcons?,copy?,flags:{requirePhone,adUnlock,shareQualifies},homeSections:string[],myEntries:string[],support:{hours,enterpriseQrUrl}}
- POST /entry/resolve {scene?:number,query?:Record<string,string>,promoLinkId?:string,jumpToken?:string} -> {face:'A'|'B',landing:{route:string,dramaId?:string,episodeId?:string,episodeNo?:number},reason:string}
- GET /home -> {banners:{id,dramaId,imageUrl,title}[],ranks:{must:Drama[],hot:Drama[],new:Drama[]},dramas:{items:Drama[],nextCursor},welfare:{enabled}}
- GET /home/me -> {continueWatching:History|null,welfareDot:boolean}
- GET /dramas?q=&cursor= -> page<Drama>
- GET /ranks/:kind -> {items:Drama[]} ; kind=must|hot|new
- GET /feed -> {items:Drama[]}
- GET /dramas/:id -> Drama
- GET /dramas/:id/episodes -> {items:Episode[]}
- GET /episodes/:id/access -> Access
- POST /episodes/:id/unlock {method:'coin'|'ad'} -> Access
- GET /me -> {personId,publicId,nickname,avatarUrl,phoneMasked:string|null,balance,bonusBalance,memberUntil:string|null,autoUnlock,autoExplained,autoPlay,frozen,debt}
- PATCH /me {nickname?,avatarUrl?,autoUnlock?,autoExplained?,autoPlay?} -> 同GET /me
- POST /phone/bind {code,agreementVersion,sharedConsent:boolean} -> {token?,personId,phoneMasked,mergeStatus:'none'|'merged'|'pending'}
- POST /identity/jump-tokens {targetAppId} -> {token,expiresAt}
- GET /products -> {items:Product[],template?:{channelId,title:string|null}|null}；商品为站点可售集与当前有效渠道模板的交集，需登录
- POST /orders {productId,idempotencyKey,platform:'ios'|'android'|'pc',context:{source,dramaId?,episodeId?,episodeNo?,seconds?}} -> Order（带payment字段）
- GET /orders -> page<Order>
- GET /orders/:orderNo -> Order
- POST /orders/:orderNo/check -> Order
- GET /wallet/ledger -> page<Ledger>
- GET /follows -> {items:History[]}
- PUT /follows/:dramaId {followed:boolean} -> {followed:boolean}
- PUT /likes/:dramaId {liked:boolean} -> {liked:boolean}
- GET /history -> {items:History[]}
- DELETE /history/:dramaId -> {ok:true}
- GET /welfare -> {signedToday,streak,rewards:number[]}
- POST /welfare/checkin {} -> {reward,balance,streak}
- POST /welfare/subscribe 已停用，旧客户端调用返回 410 SUBSCRIPTION_RETIRED；不再记录授权或发放奖励。
- GET /tools/favorites -> {items:string[]}
- PUT /tools/favorites {items:string[]} -> {items:string[]}
- GET /support/faqs -> {items:{id,question,answer}[]}
- GET /agreements -> {items:{id,title,version}[]}
- GET /agreements/:id -> {id,title,version,content,operator}
- POST /tickets {type,description,contact?,imageUrls?:string[],dramaId?,episodeId?,orderNo?,agreementVersion} -> {ticketNo,status}
- POST /uploads/prepare {filename,contentType,size} -> {uploadUrl,fileUrl,method:'PUT'}
- POST /client/errors {type,message,page,dramaId?,episodeId?,orderNo?} -> {ok:true}
- POST /ingest/progress {dramaId,episodeId,episodeNo,seconds,completed?:boolean} -> {ok:true}
- POST /ingest/events {events:{name,at,properties:Record<string,unknown>}[]} -> {ok:true}

## DTO
Drama={id,title,coverUrl,intro,totalEpisodes,availableEpisodes,completed,freeEpisodes,unitPriceCoin,memberAllowed,tags:string[],actors:string[],status}
Episode={id,dramaId,episodeNo,durationSec,status,access?:'free'|'purchased'|'member'|'locked',price?:number}
Access={access:'free'|'purchased'|'member'|'locked',price,balance,autoUnlock,phoneBound,unlockMethods:('coin'|'ad')[],playback:null|{url,expiresAt,codec:'h264'|'h265'}}
Product={id,title,kind:'coin'|'member',priceFen,coinBase,coinBonus,memberDays,firstCharge,tag:string|null}
Order={orderNo,status,product:Product,amountFen,createdAt,expiresAt,creditedAt:string|null,context:{source,dramaId?,episodeId?,episodeNo?,seconds?},payment:null|{method:'thirdparty_embed',appId,path,extraData:Record<string,unknown>}|{method:'wxpay_miniapp',timeStamp,nonceStr,package,signType,paySign}}
History={drama:Drama,episodeId,episodeNo,seconds,completed,updatedAt,siteHidden:boolean}
Ledger={id,type,delta,balanceAfter,title,createdAt,siteId,agentId}

## 后台（独立Bearer，/admin/v1）
POST /auth/login {username,password,otp?} -> {token,role,permissions:string[],siteIds:string[]}
GET /me -> {username,role,permissions,siteIds}
后台CRUD以 /resources/:resource 为统一受控注册表，resource仅明确白名单：agents,sites,dramas,episodes,media,site-dramas,home-config,products,channels,promo-links,merchants,agreements,faqs,admins。GET -> page<{id,...fields}>；POST创建；PATCH /:id更新（包含version乐观校验）；DELETE按规则软删除。服务端按资源严格JSON schema、角色/站点权限、引用完整性和审批约束校验，不能任意表名SQL。
GET /resources/:resource/schema -> {fields:{key,label,type,required?,options?}[],permissions:{create,update,delete}}
GET /orders、/ledger、/people、/tickets、/entry-logs、/audit-logs、/reconcile-diffs、/merges、/approvals、/reports（均page）；GET /people/:id -> 用户360；PATCH /tickets/:id {status,reply}；POST /orders/:id/check；POST /orders/:id/refund-request {reason}；POST /people/:id/adjust-request {delta,reason,siteId?}；POST /people/:id/qualification-request {status,reason,siteId?}；POST /merges/:id/request；POST /approvals/:id/decide {decision:'approve'|'reject',reason}；POST /sites/:id/publish {version}；POST /sites/:id/copy {sourceSiteId}；GET /exports/orders?siteId=&agentId=&from=&to= -> text/csv。管理员、运营、客服、财务权限分别服务端强制，所有变更审计。

开发模式供应商固定隔离：仅DEV_ADAPTERS=true且非production可启用 code='dev:<identity>'，手机号code='dev:<phone>'、开发支付模拟入口，绝不在生产接受。具体测试路由由server README补充。

页面配置：homeSections/myEntries显式空数组表示全部隐藏；缺省使用原型布局。defaultBTab支持home/feed/welfare/my。tabIcons为分页键到{active,inactive}，资源使用https或/static路径；copy包含balanceTitle/paymentNotice/welfareTitle/welfareFloat/welfareRules，空值沿用原型文案。所有配置先保存草稿，再预览发布；服务端只投影允许下发的字段，配置不能覆盖版本和资格开关。

后台渠道product_ids为null时继承站点商品，数组时限定渠道集合，paywall_title为渠道付费标题。新订单固定当时商品、金额、商户、模板和归因快照；模板变更不改变既有订单或幂等请求。
