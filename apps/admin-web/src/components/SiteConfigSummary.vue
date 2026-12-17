<script setup lang="ts">
import {computed} from 'vue';
import {z} from 'zod';
import {activeSiteConfig,productPageSettings,ProductPagesSchema,resolveCheckinRewards,siteTemplates,type SaleProduct} from '@drama/contracts';
const props=defineProps<{config:Record<string,unknown>;products:{value:string|number;label:string;kind?:string}[]}>();
const config=computed(()=>activeSiteConfig(props.config));
const ids=computed(()=>z.array(z.string()).parse(config.value.productIds));
const selected=computed<SaleProduct[]>(()=>props.products.filter(p=>ids.value.includes(String(p.value))&&(p.kind==='coin'||p.kind==='member')).map(p=>({id:String(p.value),kind:p.kind==='member'?'member':'coin'})));
const sales=computed(()=>selected.value.length===ids.value.length?`K币套餐 ${selected.value.filter(p=>p.kind==='coin').length} 个 · 会员套餐 ${selected.value.filter(p=>p.kind==='member').length} 个`:`已选 ${ids.value.length} 个商品（类型信息暂不可用）`);
const productDetails=computed(()=>ids.value.map(id=>{const product=props.products.find(p=>String(p.value)===id);return {id,label:product?.label.replace(/（已停用）/g,'')??`商品 ${id}`,kind:product?.kind==='coin'?'K币套餐':product?.kind==='member'?'会员套餐':'商品'};}));
const pages=computed(()=>productPageSettings(selected.value,ProductPagesSchema.nullable().optional().parse(config.value.productPages),z.string().nullable().optional().parse(config.value.recommendedProductId)??null));
function defaultName(page:'all'|'member'){
 const id=pages.value[page].defaultProductId;
 if(!id)return page==='all'?'本页第一件可售商品':'本页第一件可售会员商品';
 return props.products.find(p=>String(p.value)===id)?.label.replace(/（已停用）/g,'')??`商品 ${id}`;
}
const support=computed(()=>z.object({hours:z.string(),enterpriseQrUrl:z.string().nullable()}).parse(config.value.support));
const template=computed(()=>{const appearance=z.object({templateId:z.string()}).parse(config.value.appearance);return siteTemplates.find(t=>t.id===appearance.templateId)?.name??appearance.templateId;});
const landing=computed(()=>({home:'首页',feed:'推荐',welfare:'福利',my:'我的'}[String(config.value.defaultBTab)]??String(config.value.defaultBTab)));
const payment=computed(()=>({thirdparty_embed:'第三方支付',wxpay_miniapp:'微信支付备用'}[String(config.value.payChannel)]??String(config.value.payChannel)));
</script>
<template><div class="config-summary">
 <el-alert v-if="!ids.length" title="本站尚未选择销售商品，用户端没有可购买商品。" type="warning" :closable="false"/>
 <el-alert v-if="config.payChannel==='thirdparty_embed'" title="第三方支付接口尚未接入，当前配置不代表已具备真实收款能力。" type="warning" :closable="false"/>
 <section><h3>页面设置</h3><dl class="config-info-grid"><div><dt>当前模板</dt><dd>{{template}}</dd></div><div><dt>进入短剧后的默认页面</dt><dd>{{landing}}</dd></div></dl></section>
 <section><h3>购买与观看</h3><dl class="config-info-grid"><div><dt>付费前绑定手机号</dt><dd>{{config.requirePhone?'开启':'关闭'}}</dd></div><div><dt>允许分享进入</dt><dd>{{config.shareQualifies?'允许':'不允许'}}</dd></div><div><dt>新用户默认自动解锁</dt><dd>{{config.autoUnlockDefault?'开启':'关闭'}}</dd></div></dl></section>
 <section><h3>支付设置</h3><dl class="config-info-grid"><div><dt>支付渠道</dt><dd>{{payment}}</dd></div></dl></section>
 <section><h3>销售商品</h3><dl class="config-info-grid"><div><dt>商品数量</dt><dd>{{sales}}</dd></div><div><dt>K币与会员默认选中</dt><dd>{{defaultName('all')}}</dd></div><div><dt>会员页面默认选中</dt><dd>{{defaultName('member')}}</dd></div></dl><ul v-if="productDetails.length" class="config-product-list" aria-label="销售商品明细"><li v-for="product in productDetails" :key="product.id"><span class="config-product-kind">{{product.kind}}</span><span>{{product.label}}</span></li></ul><p v-else class="config-empty-products">尚未选择销售商品</p></section>
 <section><h3>客服设置</h3><dl class="config-info-grid"><div><dt>服务时间</dt><dd>{{support.hours||'未设置'}}</dd></div><div><dt>客服二维码</dt><dd>{{support.enterpriseQrUrl?'已配置':'未配置'}}</dd></div></dl></section>
 <section><h3>签到福利</h3><dl class="config-info-grid"><div><dt>连续七天奖励</dt><dd>{{resolveCheckinRewards(config).join(' / ')}} K币</dd></div></dl></section>
</div></template>
<style scoped>
.config-summary{display:flex;flex-direction:column;gap:32px}

.config-summary h3{margin:0 0 16px;font-size:16px}
.config-info-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px 32px;margin:0}
.config-info-grid>div{display:flex;align-items:baseline;gap:12px;min-width:0;font-size:14px;line-height:24px}
.config-info-grid dt{flex-shrink:0;max-width:160px;color:#78818f;overflow-wrap:anywhere}
.config-info-grid dd{margin:0;min-width:0;overflow-wrap:anywhere}
.config-product-list{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px 32px;list-style:none;margin:20px 0 0;padding:0}
.config-product-list li{display:flex;flex-direction:column;gap:4px;min-width:0;font-size:14px;line-height:24px;overflow-wrap:anywhere}
.config-product-kind{font-size:12px;color:#78818f}
.config-empty-products{margin:20px 0 0;color:#78818f;font-size:14px}
@media(max-width:1100px){.config-info-grid,.config-product-list{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:650px){.config-info-grid,.config-product-list{grid-template-columns:1fr}.config-info-grid{gap:16px}.config-info-grid dt{max-width:150px}}
</style>
