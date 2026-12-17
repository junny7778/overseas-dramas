<script setup lang="ts">
import {computed,nextTick,onBeforeUnmount,ref,watch} from 'vue';
import type {AdminOperationResponse} from '@drama/contracts';
import {adminClient} from './api';
import {humanError} from './services/presentation';
type Episode=AdminOperationResponse<'studioDetail'>['episodes'][number];
const props=defineProps<{modelValue:boolean;dramaId:string;title:string;episodes:Episode[];episodeNo:number;variant:'live'|'draft'}>();
const emit=defineEmits<{'update:modelValue':[value:boolean]}>();
const selected=ref(props.episodeNo),video=ref<HTMLVideoElement>(),url=ref(''),loading=ref(false),error=ref(''),speed=ref(1),playing=ref(false);
let generation=0;
const ready=computed(()=>props.episodes.filter(episode=>episode.mediaStatus==='ready'&&episode.previewUrl));
const index=computed(()=>ready.value.findIndex(episode=>episode.episodeNo===selected.value));
function pause(){video.value?.pause();playing.value=false;}
function stop(){pause();if(video.value)video.value.currentTime=0;}
function release(){generation++;pause();if(video.value){video.value.removeAttribute('src');video.value.load();}url.value='';}
async function load(){
 const current=++generation;pause();url.value='';error.value='';loading.value=true;
 try{
  const detail=await adminClient.call('studioDetail',{params:{id:props.dramaId}});
  if(current!==generation||!props.modelValue)return;
  const episodes=props.variant==='draft'&&detail.draft?detail.draft.episodes:detail.episodes;
  const episode=episodes.find(item=>item.episodeNo===selected.value);
  if(!episode?.previewUrl)throw Error('本集视频尚未就绪，请稍后重试');
  url.value=episode.previewUrl;await nextTick();if(video.value)video.value.playbackRate=speed.value;
 }catch(cause){if(current===generation)error.value=humanError(cause);}
 finally{if(current===generation)loading.value=false;}
}
async function play(){if(!video.value)return;try{await video.value.play();}catch{error.value='暂时无法播放，请重试或刷新播放链接';}}
function adjacent(delta:number){const episode=ready.value[index.value+delta];if(episode)selected.value=episode.episodeNo;}
function setSpeed(){if(video.value)video.value.playbackRate=speed.value;}
watch(()=>props.modelValue,open=>{if(open){if(selected.value===props.episodeNo)void load();else selected.value=props.episodeNo;}else release();});
watch(selected,()=>{if(props.modelValue)void load();});
onBeforeUnmount(release);
</script>
<template>
 <el-drawer :model-value="modelValue" :title="title+' · 第'+selected+'集'" size="min(560px, 100vw)" destroy-on-close @update:model-value="(value:boolean)=>emit('update:modelValue',value)">
  <div class="episode-preview" v-loading="loading">
   <el-select v-model="selected" filterable placeholder="搜索或选择集数" aria-label="切换预览集数"><el-option v-for="episode in ready" :key="episode.id" :label="'第'+episode.episodeNo+'集'" :value="episode.episodeNo"/></el-select>
   <el-alert v-if="error" :title="error" type="error" :closable="false"/>
   <video v-if="url" ref="video" :src="url" controls playsinline preload="metadata" class="preview-video" @loadedmetadata="setSpeed" @play="playing=true" @pause="playing=false" @ended="playing=false" @error="error='视频加载失败，可刷新播放链接后重试'"/>
   <div class="preview-controls"><el-button :disabled="!url||loading" @click="playing?pause():play()">{{playing?'暂停':'播放'}}</el-button><el-button :disabled="!url||loading" @click="stop">停止</el-button><el-select v-model="speed" aria-label="播放倍速" @change="setSpeed"><el-option v-for="rate in [0.5,0.75,1,1.25,1.5,2]" :key="rate" :label="rate+'倍速'" :value="rate"/></el-select></div>
   <div class="preview-controls"><el-button :disabled="index<=0||loading" @click="adjacent(-1)">上一集</el-button><el-button :disabled="index<0||index>=ready.length-1||loading" @click="adjacent(1)">下一集</el-button><el-button :disabled="loading" @click="load">刷新播放链接</el-button></div>
  </div>
 </el-drawer>
</template>
<style scoped>.episode-preview{display:flex;flex-direction:column;gap:20px;min-height:200px}.preview-video{display:block;width:100%;max-height:60vh;background:#111;border-radius:8px}.preview-controls{display:flex;gap:8px;flex-wrap:wrap}.preview-controls .el-select{width:120px}.preview-controls .el-button+.el-button{margin-left:0}</style>
