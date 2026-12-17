<script setup lang="ts">
import {computed,onBeforeUnmount,onMounted,ref,watch} from 'vue';
const props=defineProps<{config:Record<string,unknown>;variant?:'published'|'draft';page?:'home'|'my'}>();
const frame=ref<HTMLIFrameElement>(),error=ref(''),ready=ref(false),mounted=ref(false),attempt=ref(0),syncing=ref(true);
const url=computed(()=>{const base=import.meta.env.VITE_MINIAPP_PREVIEW_URL||(import.meta.env.DEV?'http://127.0.0.1:5175':'');if(!base)return '';try{const url=new URL(base);if(!['http:','https:'].includes(url.protocol))return '';url.searchParams.set('sitePreview','1');url.searchParams.set('previewAttempt',String(attempt.value));return url.href;}catch{return '';}});
let timer:ReturnType<typeof setTimeout>|undefined,debounce:ReturnType<typeof setTimeout>|undefined,revision=0;
function send(){
 if(!ready.value||!url.value)return;
 const keys=['appearance','theme','themeColor','tabIcons','copy','homeSections','myEntries','defaultBTab','support','checkinRewards','brand'];
 const config=Object.fromEntries(keys.filter(key=>props.config[key]!==undefined).map(key=>[key,props.config[key]]));
 syncing.value=true;clearTimeout(timer);
 frame.value?.contentWindow?.postMessage({type:'site-preview-config',revision:++revision,page:props.page,config:JSON.parse(JSON.stringify(config))},new URL(url.value).origin);
 timer=setTimeout(()=>{syncing.value=false;error.value='预览更新超时，请重新连接。';},12000);
}
function receive(event:MessageEvent){
 if(!url.value||event.source!==frame.value?.contentWindow||event.origin!==new URL(url.value).origin)return;
 if(event.data?.type==='site-preview-ready'){ready.value=true;clearTimeout(debounce);send();return;}
 if(event.data?.revision!==revision)return;
 if(event.data?.type==='site-preview-applied'||event.data?.type==='site-preview-error'){clearTimeout(timer);syncing.value=false;error.value=event.data.type==='site-preview-error'?'当前配置无法预览，请修正配置后重试。':'';}
}
function retry(){clearTimeout(timer);clearTimeout(debounce);ready.value=false;syncing.value=true;error.value='';attempt.value++;timer=setTimeout(()=>{if(!ready.value){syncing.value=false;error.value='预览服务未连接，请检查预览服务后重新连接。';}},12000);}
watch(()=>[props.config,props.page],()=>{clearTimeout(debounce);debounce=setTimeout(send,150);},{deep:true});
onMounted(()=>{window.addEventListener('message',receive);mounted.value=true;retry();});
onBeforeUnmount(()=>{window.removeEventListener('message',receive);clearTimeout(timer);clearTimeout(debounce);});
</script>
<template><section class="site-live-preview" :aria-busy="syncing"><el-alert v-if="!url||error" :title="error||'尚未配置页面预览服务'" type="warning" :closable="false"/><el-button v-if="url&&error" @click="retry">重新连接预览</el-button><div v-if="url&&mounted" class="preview-device"><iframe :key="attempt" ref="frame" :src="url" :title="variant==='draft'?'站点编辑实时预览':'站点当前配置预览'" sandbox="allow-scripts allow-same-origin" referrerpolicy="no-referrer"/></div></section></template>
<style scoped>.site-live-preview{width:100%;min-width:0}.preview-device{width:390px;max-width:100%;aspect-ratio:390 / 844;margin:20px auto;overflow:hidden;border-radius:24px;box-shadow:0 0 0 1px #dce0e6;background:#f6f6f6}iframe{display:block;width:100%;height:100%;border:0}</style>
