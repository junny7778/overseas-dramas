<script setup lang="ts">
import {computed} from 'vue';
import type {Row} from '../api';
import {displayValue} from '../services/presentation';
import PromotionDetailPreview from './PromotionDetailPreview.vue';
const props=defineProps<{promotion:Row;sites:Row[];channels:Row[];dramas:Row[];canSwitch?:boolean;switching?:boolean}>();
const emit=defineEmits<{'switch-face':[face:'A'|'B']}>();
const site=computed(()=>props.sites.find(row=>String(row.id)===String(props.promotion.site_id)));
const channel=computed(()=>props.channels.find(row=>String(row.id)===String(props.promotion.channel_id)));
</script>
<template>
<section class="promotion-basic">
 <h2>基础信息</h2>
 <dl class="promotion-info-grid">
  <div><dt>推广名称</dt><dd>{{promotion.name||'未命名'}}</dd></div>
  <div><dt>所属站点</dt><dd>{{site?.brand_name||site?.name||'站点资料暂不可用'}}</dd></div>
  <div><dt>所属渠道</dt><dd>{{channel?.name||'渠道资料暂不可用'}}</dd></div>
  <div><dt>推广类型</dt><dd>{{promotion.type==='h5'?'H5 落地页':'小程序直达'}}</dd></div>
  <div><dt>状态</dt><dd><el-tag :type="promotion.status==='active'?'success':'info'">{{promotion.status==='active'?'启用':'停用'}}</el-tag></dd></div>
  <div><dt>业务有效期</dt><dd>{{promotion.expires_at?displayValue(promotion.expires_at,'expires_at'):'长期有效'}}</dd></div>
  <div><dt>目标小程序</dt><dd>{{site?.brand_name||site?.name||'小程序资料暂不可用'}}</dd></div>
 </dl>
</section>
<slot name="materials"/>
<PromotionDetailPreview v-if="promotion.type==='h5'" :config="promotion.h5_config" :current-face="String(promotion.current_face||'A')" :dramas="dramas" :can-switch="!!canSwitch" :switching="!!switching" @switch-face="emit('switch-face',$event)"/>
</template>
<style scoped>
.promotion-basic h2{margin:0 0 24px}.promotion-info-grid{margin:0}.promotion-info-grid dt{color:var(--el-text-color-secondary);flex:0 0 96px}.promotion-info-grid dd{margin:0;min-width:0;overflow-wrap:anywhere}
</style>
