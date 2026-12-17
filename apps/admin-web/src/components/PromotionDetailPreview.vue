<script setup lang="ts">
import {computed,ref,watch} from 'vue';
import {ElMessage} from 'element-plus';
import {PromotionH5Schema} from '@drama/contracts';
import type {Row} from '../api';
import PromotionPreview from './PromotionPreview.vue';
const props=defineProps<{config:unknown;currentFace?:string;dramas?:Row[];canSwitch?:boolean;switching?:boolean}>();
const emit=defineEmits<{'switch-face':[face:'A'|'B']}>();
const face=ref<'A'|'B'>('A');
const parsed=computed(()=>PromotionH5Schema.safeParse(props.config));
const page=computed(()=>parsed.value.success?parsed.value.data[face.value]:null);
const dramaName=computed(()=>{const id=page.value?.dramaId;if(!id)return '沿用站点默认页面';const drama=props.dramas?.find(item=>String(item.id)===id);return drama?`${String(drama.title||drama.name)} · 第一集`:'短剧资料暂不可用';});
watch(()=>props.config,()=>{face.value='A';});
async function copy(){try{await navigator.clipboard.writeText(page.value?.targetUrl||'');ElMessage.success('网址已复制');}catch{ElMessage.error('复制失败，请选择网址手动复制');}}
</script>
<template>
<section class="promotion-detail-section">
<h3>页面控制</h3>
<el-descriptions :column="1" border><el-descriptions-item label="线上当前展示"><div class="live-face-control"><span>{{currentFace==='B'?'B':'A'}} 面</span><el-button v-if="canSwitch" link type="primary" :loading="switching" :disabled="switching" @click="emit('switch-face',currentFace==='B'?'A':'B')">切换为 {{currentFace==='B'?'A':'B'}} 面</el-button></div></el-descriptions-item></el-descriptions>
<el-tabs v-model="face" class="config-tabs"><el-tab-pane label="A 面配置" name="A"/><el-tab-pane label="B 面配置" name="B"/></el-tabs>
<div v-if="page" class="config-layout">
<el-descriptions :column="1" border class="page-config">
<el-descriptions-item label="页面标题">{{page.title}}</el-descriptions-item>
<el-descriptions-item label="背景类型">{{page.backgroundType==='video'?'视频':'图片'}}</el-descriptions-item>
<el-descriptions-item v-if="page.backgroundType==='image'" label="背景图片"><el-image class="config-thumbnail" :src="page.backgroundUrl" :preview-src-list="[page.backgroundUrl]" fit="cover" preview-teleported><template #error><span>图片暂不可用</span></template></el-image></el-descriptions-item>
<template v-else><el-descriptions-item label="背景视频"><span>点击右侧预览中的播放按钮查看</span></el-descriptions-item><el-descriptions-item label="视频封面"><el-image class="config-thumbnail" :src="page.posterUrl" :preview-src-list="[page.posterUrl]" fit="cover" preview-teleported><template #error><span>封面暂不可用</span></template></el-image></el-descriptions-item></template>
<el-descriptions-item label="按钮样式">{{page.buttonStyle==='image'?'图片按钮':'默认样式'}}</el-descriptions-item><el-descriptions-item v-if="page.buttonStyle==='image'" label="按钮图片"><el-image style="width:246px;max-width:100%" :src="page.buttonImageUrl" fit="contain"/></el-descriptions-item><el-descriptions-item v-else label="按钮颜色">{{page.buttonColor||'#ff5a4e'}}</el-descriptions-item><el-descriptions-item v-if="page.buttonStyle!=='image'" label="文案颜色">{{page.buttonTextColor||'#ffffff'}}</el-descriptions-item><el-descriptions-item v-if="page.buttonStyle!=='image'" label="视觉风格">{{page.buttonFinish==='simple'?'简洁':'立体轻渐变'}}</el-descriptions-item><el-descriptions-item label="底部遮罩">{{page.bottomOverlay!=='none'?'柔和渐变':'无'}}</el-descriptions-item><el-descriptions-item label="按钮文案">{{page.buttonText}}</el-descriptions-item>
<el-descriptions-item label="按钮动作">{{page.targetType==='url'?'打开网址':'打开本站小程序'}}</el-descriptions-item>
<el-descriptions-item v-if="page.targetType==='url'" label="目标网址"><div class="config-url"><span>{{page.targetUrl}}</span><el-button link type="primary" @click="copy">复制网址</el-button></div></el-descriptions-item>
<el-descriptions-item v-else label="打开页面">{{face==='B'?dramaName:'沿用站点默认页面'}}</el-descriptions-item>
</el-descriptions>
<PromotionPreview :key="face" v-bind="page" :face="face" defer-video class="detail-phone-preview"/>
</div>
<el-alert v-else title="页面配置尚不完整，请编辑配置后查看" type="warning" :closable="false"/>
</section>
</template>
<style scoped>
.live-face-control{display:flex;align-items:center;gap:16px}
.config-layout{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:32px;align-items:start}.page-config{min-width:0}.detail-phone-preview{position:sticky;top:24px}.detail-phone-preview :deep(h3){margin-top:0}@media(max-width:900px){.config-layout{grid-template-columns:minmax(0,1fr)}.detail-phone-preview{position:static}}.config-tabs{margin-top:20px}.config-thumbnail{width:72px;height:96px;border-radius:8px;vertical-align:middle}.config-video{display:block;max-width:100%;width:240px;max-height:320px;border-radius:8px;background:#202632}.config-url{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.config-url span{overflow-wrap:anywhere;min-width:0}.config-preview-action{margin:20px 0}.page-config :deep(.el-descriptions__label){width:160px}.config-thumbnail :deep(.el-image__error){font-size:12px}@media(max-width:640px){.page-config :deep(.el-descriptions__label){width:110px}}
</style>
