<script setup lang="ts">
import ConfigSection from './components/ConfigSection.vue';
import {activeSiteConfig,resolveCheckinRewards} from '@drama/contracts';
import {computed,ref} from 'vue';
import SiteImagePicker from './components/SiteImagePicker.vue';
import ProductSelection from './components/ProductSelection.vue';
import SiteProductImpact from './components/SiteProductImpact.vue';
import SiteAppearanceEditor from './SiteAppearanceEditor.vue';
import {z} from 'zod';
const props=defineProps<{modelValue:unknown,siteId?:string|undefined,previewEnabled?:boolean,productOptions?:{label:string,value:string|number,kind?:string}[]}>();const emit=defineEmits<{'update:modelValue':[value:Record<string,unknown>];busy:[boolean]}>();
const activeTab=ref('appearance'),imageBusy=ref(false);
function setBusy(value:boolean){imageBusy.value=value;emit('busy',value);}
const config=computed(()=>{const parsed=z.record(z.string(),z.unknown()).safeParse(props.modelValue);return parsed.success?activeSiteConfig(parsed.data):{};});
function set(key:string,value:unknown){emit('update:modelValue',{...config.value,[key]:value});}
function flag(key:string,fallback=false){return typeof config.value[key]==='boolean'?config.value[key]:fallback;}
function text(key:string,fallback=''){return typeof config.value[key]==='string'?config.value[key]:fallback;}
function number(key:string,fallback=0){return typeof config.value[key]==='number'?config.value[key]:fallback;}
function nested(key:string){const parsed=z.record(z.string(),z.unknown()).safeParse(config.value[key]);return parsed.success?parsed.data:{};}
function nestedText(group:string,key:string,fallback=''){const value=nested(group)[key];return typeof value==='string'?value:fallback;}
function setNested(group:string,key:string,value:unknown){set(group,{...nested(group),[key]:value});}
const rewards=computed(()=>resolveCheckinRewards(config.value));
function reward(index:number,value:number|undefined){const values=[...rewards.value];values[index]=value??0;set('checkinRewards',values);}
const products=computed(()=>{const parsed=z.array(z.string()).safeParse(config.value.productIds);return parsed.success?parsed.data:[];});
const copyFields:[string,string,string][]=[
 ['balanceTitle','K币卡标题','显示在「我的」页的K币余额卡上，帮助用户查看余额、进入收支明细。若已设置该模块标题，则优先显示模块标题。'],
 ['paymentNotice','付费须知','显示在剧集解锁弹窗、K币购买页和会员购买页，帮助用户在付款前了解K币使用与会员权益。'],
 ['welfareTitle','福利页标题','显示在福利页顶部，向用户介绍签到领K币的福利。'],
 ['welfareFloat','福利悬浮入口文案','显示在首页和「我的」页的福利入口，用户点击后进入福利页签到领K币。需先启用对应模块；若已设置模块标题，则优先显示模块标题。'],
 ['welfareRules','福利规则','显示在福利页的「福利规则」区域，帮助用户了解签到和奖励领取规则。此处仅修改说明，奖励金额请在「签到福利」中设置。'],
];
const defaultCopy:Record<string,string>={balanceTitle:'K币余额',paymentNotice:'解锁弹窗：K币用于内容消费；赠币按有效期优先消耗。会员仅覆盖支持会员的剧目，不产生永久单集权益。',welfareTitle:'每日签到 领免费K币',welfareFloat:'首页：领福利；我的：领取K币',welfareRules:'签到奖励以服务端到账记录为准，每日仅可领取一次。'};
</script>
<template><div class="site-config"><el-tabs v-model="activeTab" :before-leave="()=>!imageBusy"><el-tab-pane name="appearance" label="模板与外观"><SiteAppearanceEditor :preview-enabled="Boolean(previewEnabled)&&activeTab==='appearance'" :config="config" @change="emit('update:modelValue',$event)"/></el-tab-pane><el-tab-pane name="basic" label="基础配置" class="basic-config"><ConfigSection title="付费前绑定手机号"><div class="setting"><p class="setting-description">免费集、已购集与会员观看不受影响</p><el-switch :model-value="flag('requirePhone',true)" @update:model-value="(v:boolean)=>set('requirePhone',v)"/></div></ConfigSection><ConfigSection title="允许通过分享进入短剧页面"><div class="setting"><p class="setting-description">开启后，用户可通过有效短剧分享进入；付费集仍需购买或会员权益。</p><el-switch :model-value="flag('shareQualifies')" @update:model-value="(v:boolean)=>set('shareQualifies',v)"/></div></ConfigSection><ConfigSection title="新用户默认开启K币自动解锁"><div class="setting"><p class="setting-description">仅影响新账号；观看未购买的付费集时按规则扣币，余额不足时需购买K币。用户可自行关闭。</p><el-switch :model-value="flag('autoUnlockDefault',true)" @update:model-value="(v:boolean)=>set('autoUnlockDefault',v)"/></div></ConfigSection><el-form-item class="config-field-section" label="进入短剧后的默认页面"><el-select :model-value="text('defaultBTab','home')" @update:model-value="(v:string)=>set('defaultBTab',v)"><el-option label="首页" value="home"/><el-option label="推荐" value="feed"/><el-option label="福利" value="welfare"/><el-option label="我的" value="my"/></el-select></el-form-item><el-form-item class="config-field-section" label="支付渠道"><el-select :model-value="text('payChannel','thirdparty_embed')" @update:model-value="(v:string)=>set('payChannel',v)"><el-option label="第三方支付" value="thirdparty_embed"/><el-option label="微信支付备用" value="wxpay_miniapp"/></el-select></el-form-item><el-form-item class="config-field-section" label="本站销售商品"><ProductSelection :ids="products" :pages="config.productPages" :recommended="text('recommendedProductId')||null" :options="productOptions||[]" @change="value=>emit('update:modelValue',{...config,productIds:value.ids,recommendedProductId:value.recommended,productPages:value.pages})"/><SiteProductImpact :site-id="siteId" :ids="products"/></el-form-item></el-tab-pane><el-tab-pane label="客服配置"><el-form-item class="config-field-section config-field-section--plain" label="客服服务时间"><el-input :model-value="nestedText('support','hours','09:00–21:00')" @update:model-value="(v:string)=>setNested('support','hours',v)"/></el-form-item><el-form-item class="config-field-section config-field-section--plain" label="企业微信客服二维码"><SiteImagePicker :model-value="nestedText('support','enterpriseQrUrl')" :site-id="siteId" label="客服二维码" qr fallback="未设置，用户端不展示二维码" @busy="setBusy" @update:model-value="(v:string)=>setNested('support','enterpriseQrUrl',v||null)"/></el-form-item></el-tab-pane><el-tab-pane label="签到福利"><el-form-item class="config-field-section" label="连续签到七天奖励（K币）"><div class="rewards"><div v-for="(v,index) in rewards" :key="index"><small>第{{index+1}}天</small><el-input-number :model-value="v" :min="0" :max="100000" :precision="0" :aria-label="'第'+(index+1)+'天签到奖励（K币）'" @update:model-value="(value:number|undefined)=>reward(index,value)"/></div></div></el-form-item></el-tab-pane><el-tab-pane label="页面文案"><el-form-item class="config-field-section config-field-section--plain copy-field" v-for="[key,label,description] in copyFields" :key="key" :label="label"><el-input :model-value="nestedText('copy',key)" :type="['paymentNotice','welfareRules'].includes(key)?'textarea':'text'" :maxlength="['paymentNotice','welfareRules'].includes(key)?1000:100" :placeholder="'默认：'+defaultCopy[key]" :rows="3" @update:model-value="(v:string)=>setNested('copy',key,v)"/><p class="copy-description">{{description}}</p><el-button v-if="nestedText('copy',key)" link type="primary" :aria-label="'恢复'+label+'为默认'" @click="setNested('copy',key,'')">恢复为默认</el-button></el-form-item></el-tab-pane></el-tabs></div></template>
<style scoped>.layout-row{display:flex;align-items:center;gap:8px;margin-bottom:8px}.layout-row>span{flex:1}.layout-options{margin-bottom:12px}.site-config{width:100%}.site-config :deep(.el-tab-pane > .el-form-item){margin-bottom:24px}.site-config :deep(.el-tab-pane > .el-form-item:last-child){margin-bottom:0}.site-config :deep(.el-tab-pane > .el-collapse){margin-bottom:24px}.field-stack{display:flex;flex-direction:column;align-items:flex-start;gap:8px;width:100%}.field-stack small{font-size:12px;line-height:1.6;color:#929aa8}.setting{display:flex;align-items:center;justify-content:space-between;padding:12px 0;gap:20px;margin-bottom:14px}.setting small{display:block;font-size:12px;color:#929aa8;line-height:1.6;margin-top:4px}.rewards{display:flex;flex-wrap:wrap;gap:16px;width:100%}.rewards>div{flex:0 0 144px;max-width:100%}.rewards small{display:block;margin-bottom:6px;font-size:12px;color:#929aa8}.rewards .el-input-number{width:100%}.message-fields{width:100%}.message-fields>div{display:flex;gap:10px;margin-bottom:8px}.message-fields>div>.el-input:first-child{width:110px;flex-shrink:0}.el-select{width:100%}@media(max-width:639px){.layout-row{flex-wrap:wrap}.layout-row>span{flex-basis:100%}.layout-row .el-button+.el-button{margin-left:0}.setting{gap:12px}.setting>span{min-width:0;flex:1}.setting :deep(.el-switch){flex-shrink:0}.message-fields>div{flex-wrap:wrap}.message-fields>div>.el-input:first-child{width:100%}}</style>

<style scoped>
.site-config :deep(.config-field-section){margin-bottom:24px}
.site-config :deep(.config-field-section > .el-form-item__label){height:auto;margin-bottom:12px;padding:0;font-size:14px;font-weight:700;line-height:24px}
.site-config :deep(.config-field-section > .el-form-item__content){min-width:0;border:1px solid var(--admin-border);border-radius:12px;padding:16px}
.site-config :deep(.config-field-section--plain > .el-form-item__content){border:0;border-radius:0;padding:0}
.site-config :deep(.config-section-heading h3),.site-config :deep(.appearance-preview h3){font-size:14px}
.site-config :deep(.basic-config .config-section-content),
.site-config :deep(.basic-config .config-field-section > .el-form-item__content){border:0;border-radius:0;padding:0}
.site-config :deep(.basic-config > .config-section > .config-section-heading){margin-bottom:0}
.site-config :deep(.basic-config .config-section-heading h3),
.site-config :deep(.basic-config .config-field-section > .el-form-item__label){font-size:14px;color:var(--el-text-color-primary);font-weight:700;line-height:24px}
.site-config :deep(.copy-field > .el-form-item__content){display:flex;flex-direction:column;align-items:flex-start;gap:8px}
.copy-description{margin:0;color:var(--el-text-color-secondary);font-size:12px;line-height:20px}
.setting{margin:0;padding:0;border:0;justify-content:space-between}
.setting>.el-switch{margin-left:auto}
.setting-description{margin:0;color:#929aa8;font-size:12px;line-height:20px}
.site-config :deep(.el-collapse){border:0}
.site-config :deep(.el-collapse-item__header){border:0;font-size:16px;font-weight:700;line-height:24px}
.site-config :deep(.el-collapse-item__wrap){border:1px solid var(--admin-border);border-radius:12px;margin-top:12px;padding:16px}
.site-config :deep(.el-collapse-item__content){padding-bottom:0}
</style>
