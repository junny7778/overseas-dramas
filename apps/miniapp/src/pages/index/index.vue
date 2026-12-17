<script setup lang="ts">
import {ref,watch} from 'vue';
import {onLoad} from '@dcloudio/uni-app';
import type {Bootstrap} from '@drama/contracts';
import ClassicRoot from '../../templates/classic/ClassicRoot.vue';
import {client} from '../../services/api';
import {prepareLandingPreview} from '../../services/playback-prefetch';
import {browserEntryQuery} from '../../services/platform';
import {templateRuntime} from '../../templates/runtime';
import {siteTheme} from '../../services/site-layout';
import {appearanceNamespace,readAppearance} from '../../services/appearance-cache';
import {isSitePreview,liveSitePreview} from '../../services/site-preview';
const config=ref<Bootstrap>(),options=ref<Record<string,unknown>>({}),error=ref('');
const cached=isSitePreview()?null:readAppearance(appearanceNamespace());
async function load(){error.value='';try{const site=await client.call('bootstrap');templateRuntime(site);config.value=site;}catch(e){error.value=e instanceof Error?e.message:'站点模板加载失败';}}
if(isSitePreview())watch(liveSitePreview,value=>{if(value){config.value=value.bootstrap;error.value='';}});
onLoad(value=>{options.value=value?.returnHome?value:{...browserEntryQuery(),...value};try{prepareLandingPreview(options.value);}catch(e){error.value=e instanceof Error?e.message:'打开参数无效';return;}void load();});
</script>
<template><ClassicRoot v-if="config?.appearance?.templateId==='classic'||config&&!config.appearance" :initial-site="config" :launch-options="options"/><view v-else class="app template-loading" :style="siteTheme(cached?.theme)"><image :src="cached?.logoUrl||'/static/icons/toolbox.png'"/><text>{{error||'正在加载…'}}</text><button v-if="error" class="primary action-secondary" @click="load">重新加载</button></view></template>
<style scoped>.template-loading{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;color:var(--skin-text-muted,#888)}.template-loading image{width:80px;height:80px}</style>
