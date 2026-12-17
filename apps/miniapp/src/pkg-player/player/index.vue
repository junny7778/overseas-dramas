<script setup lang="ts">
import {ref} from 'vue';
import {track} from '../../services/telemetry';
import {onLoad,onShow,onShareAppMessage} from '@dcloudio/uni-app';
import DramaPlayer from '../components/DramaPlayer.vue';
defineOptions({inheritAttrs:false});
const dramaId=ref(''),episodeId=ref(''),seconds=ref(0),player=ref<InstanceType<typeof DramaPlayer>>();
onLoad(options=>{dramaId.value=options?.dramaId||'';episodeId.value=options?.episodeId||'';seconds.value=Number(options?.seconds)||0;track('page_view',{page:'player',source:'player',dramaId:dramaId.value,episodeId:episodeId.value})});
onShow(()=>{if(player.value)void player.value.recoverPayment()});
onShareAppMessage(()=>{track('share',{source:'player',dramaId:dramaId.value,episodeId:player.value?.shareContext.episodeId||episodeId.value});return ({title:player.value?.shareDrama.title||'一起追好剧',imageUrl:player.value?.shareDrama.coverUrl||undefined,path:`/pages/index/index?from=share&dramaId=${encodeURIComponent(dramaId.value)}&episodeId=${encodeURIComponent(player.value?.shareContext.episodeId||episodeId.value)}`});});
function back(){uni.navigateBack({fail:()=>uni.reLaunch({url:'/pages/index/index?returnHome=1'})})}
function feedback(d:string,e:string){uni.navigateTo({url:`/pkg-account/feedback/index?dramaId=${d}&episodeId=${e}`})}
</script>
<template><DramaPlayer v-if="dramaId" ref="player" :drama-id="dramaId" :episode-id="episodeId" :seconds="seconds" @back="back" @feedback="feedback"/></template>
