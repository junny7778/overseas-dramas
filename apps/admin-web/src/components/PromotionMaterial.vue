<script setup lang="ts">
import {computed,onMounted,ref,watch} from 'vue';
import {z} from 'zod';
import {PromotionMaterialSchema} from '@drama/contracts';
import {ElMessage} from 'element-plus';
import {request,type Row} from '../api';
import {humanError} from '../services/presentation';
const props=defineProps<{id:string;canGenerate?:boolean;promotion?:Row;dramas?:Row[]}>();
const schema=PromotionMaterialSchema;
const drama=computed(()=>props.dramas?.find(row=>String(row.id)===String(props.promotion?.drama_id)));
const material=ref<z.infer<typeof schema>>(),error=ref(''),busy=ref(false);
const expiring=computed(()=>{const value=material.value?.urlLinkExpiresAt;if(!value)return false;const remaining=Date.parse(value)-Date.now();return remaining>0&&remaining<3*86400000;});
let generation=0;
async function load(){const current=++generation;busy.value=true;error.value='';try{const result=await request('GET',`/promo-links/${encodeURIComponent(props.id)}/material`,schema);if(current!==generation)return false;material.value=result;return true;}catch(e){if(current===generation)error.value=humanError(e);return false;}finally{if(current===generation)busy.value=false;}}
async function generate(){busy.value=true;error.value='';try{await request('POST',`/promo-links/${encodeURIComponent(props.id)}/material`,z.unknown(),{refresh:true});if(await load())ElMessage.success(material.value?.materialStatus==='ready'?'打开链接已准备，请复制最新材料':'材料状态已更新，请查看处理结果');}catch(e){error.value=humanError(e);}finally{busy.value=false;}}
async function copy(value:string){try{await navigator.clipboard.writeText(value);ElMessage.success('已复制');}catch{ElMessage.error('复制失败，请手动选中文本复制');}}
onMounted(load);watch(()=>props.id,()=>{material.value=undefined;void load();});
</script>
<template>
<section class="promotion-detail-section promotion-material" v-loading="busy">
 <div class="promotion-section-heading"><h3>投放材料</h3></div>
 <div v-if="error" class="material-retry"><el-alert :title="error" type="error" :closable="false" show-icon/><el-button :loading="busy" @click="load">重新加载材料</el-button></div>
 <template v-if="material">

  <el-alert v-if="!material.ready" title="配置已保存，请处理以下问题" type="warning" :closable="false" show-icon/>
  <ul v-if="material.issues.length"><li v-for="issue in material.issues" :key="issue">{{issue}}</li></ul>
  <template v-if="material.type==='h5'">
   <div class="promotion-section-heading"><label>落地页链接</label><el-tag :type="material.ready?'success':'warning'">{{material.ready?'配置有效':'需要处理'}}</el-tag></div>
   <div class="material-link-row"><el-input aria-label="落地页链接" :model-value="material.landingUrl||''" readonly/><el-button type="primary" :disabled="!material.ready||!material.landingUrl||!!error" @click="copy(material.landingUrl!)">复制落地页链接</el-button></div>

  </template>
  <div v-if="material.opensMiniapp" class="material-miniapp">
   <div class="promotion-section-heading"><label>{{material.type==='h5'?'按钮打开小程序':'小程序推广链接'}}</label><el-tag :type="material.materialStatus==='ready'?'success':material.materialStatus==='missing'?'info':'warning'">{{({missing:'未生成',ready:'可用',expired:'已过期',failed:'生成失败'})[material.materialStatus]}}</el-tag></div>
   <el-alert v-if="material.error" :title="material.error" type="error" :closable="false" show-icon/>
   <template v-if="material.type!=='h5'&&material.urlLink"><div class="material-link-row"><span class="material-url">{{material.urlLink}}</span><el-button link type="primary" :disabled="!material.ready||material.materialStatus!=='ready'||!!error" @click="copy(material.urlLink!)">复制小程序推广链接</el-button></div></template>
   <p v-if="material.materialStatus==='expired'" class="muted">微信链接已过期，请重新生成后使用。</p><div v-if="!material.urlLink" class="material-empty"><span class="muted">尚未生成小程序推广链接。</span><el-button v-if="canGenerate" link type="primary" :loading="busy" @click="generate"><svg v-if="!busy" class="refresh-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M6.1 7a7 7 0 0 1 11.6-1L20 9M4 15l2.3 3A7 7 0 0 0 17.9 17"/></svg>生成推广链接</el-button></div>
   <p v-if="material.urlLinkExpiresAt" class="muted">微信链接有效期至 {{new Date(material.urlLinkExpiresAt).toLocaleString('zh-CN',{hour12:false,timeZone:'Asia/Shanghai'})}}</p>
   <el-alert v-if="material.type!=='h5'&&expiring" title="打开链接将在3天内到期，请重新生成并更新外部广告材料" type="warning" :closable="false"/>
   <div v-if="material.urlLink" class="material-generation"><el-button v-if="canGenerate" :link="material.materialStatus==='ready'" :type="material.materialStatus==='ready'?undefined:'primary'" :loading="busy" @click="generate">重新生成推广链接</el-button></div>
  </div>
  <div v-if="material.type!=='h5'" class="material-configuration">
   <div class="material-fields">
    <div class="material-field"><span class="material-label">打开目标</span><div class="material-value"><span>{{promotion?.drama_id?'播放短剧':'默认页面'}}</span><span v-if="promotion?.drama_id">{{drama?.title||drama?.name||'短剧资料暂不可用'}}</span></div></div>
    <div class="material-field"><span class="material-label">小程序 AppID</span><div class="material-value"><span>{{material.appId||'未配置'}}</span><el-button link type="primary" aria-label="复制 AppID" :disabled="!material.appId" @click="copy(material.appId)">复制</el-button></div></div>
    <div class="material-field"><span class="material-label">小程序页面路径</span><div class="material-value"><span>{{material.path||'未配置'}}</span><el-button link type="primary" aria-label="复制路径" :disabled="!material.path" @click="copy(material.path)">复制</el-button></div></div>
   </div>
  </div>

 </template>
</section>
</template>
<style scoped>
.promotion-section-heading{justify-content:flex-start;gap:12px}
.material-retry{display:flex;align-items:center;gap:12px}.material-retry .el-alert{flex:1}
.material-miniapp{margin-top:20px}.material-link-row{display:flex;gap:12px;margin:12px 0;align-items:center}.material-link-row .el-input{flex:1;min-width:0}.material-link-row .el-button{margin:0;flex-shrink:0}
.material-configuration{margin-top:24px}.material-label{color:var(--el-text-color-secondary)}.material-field{display:flex;align-items:baseline;gap:16px;min-width:0}.material-field .material-label{flex:0 0 112px}.material-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:24px 32px}.material-value{display:flex;align-items:baseline;gap:12px;min-width:0;flex-wrap:wrap}.material-value span,.material-url{overflow-wrap:anywhere;min-width:0}.material-value .el-button{flex-shrink:0;margin:0}.material-url{flex:1}
.material-empty{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-top:12px}.material-empty .el-button{margin:0}.refresh-icon{width:16px;height:16px;margin-right:4px;flex-shrink:0}
.material-generation{display:flex;align-items:center;flex-wrap:wrap;gap:12px;margin-top:12px}.el-alert{margin:12px 0}
@media(max-width:700px){.material-fields{grid-template-columns:1fr;gap:20px}.material-link-row{align-items:stretch;flex-direction:column}}
</style>
