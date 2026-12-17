<script setup lang="ts">
import SheetHeader from './SheetHeader.vue';
import {playVideo} from '../services/video-playback';
import {onHide,onShow} from '@dcloudio/uni-app';
import {computed,ref,watch,getCurrentInstance,nextTick,onBeforeUnmount} from 'vue';
import {z} from 'zod';
import {type Drama,type Episode,type Access} from '@drama/contracts';
import {client} from '../services/api';
import {track,reportClientError} from '../services/telemetry';
import AppIcon from './AppIcon.vue';
import {toast,preferredVideoCodec,disableHevcForSession,observeNetwork,preferredVideoQuality} from '../services/platform';
const actuallyPlaying=ref(false);
let active=true,visible=true,connected=true,interrupted=false,resuming=false;
let started=false,frameSeen=false,requestedAt=Date.now(),watched=0,lastSeconds=0,firstFrameMs=0;
function videoProperties(){return {source:'feed',dramaId:drama.value?.id||'',episodeId:episode.value?.id||'',episodeNo:episode.value?.episodeNo||0,firstFrameMs,watchDurationSec:Math.round(watched)}}
function videoPlay(){actuallyPlaying.value=true;if(!started){started=true;track('video_start',videoProperties())}}
function videoError(){if(!connected&&!paused.value)interrupted=true;if(connected&&access.value?.playback?.codec==='h265'){track('video_error',{...videoProperties(),errorCode:'HEVC_FALLBACK'});disableHevcForSession();void select(episodeIndex.value);return;}track('video_error',{...videoProperties(),errorCode:'NATIVE_VIDEO_ERROR'});void reportClientError({type:'video_error',message:'feed video error',page:'feed',dramaId:drama.value?.id,episodeId:episode.value?.id});error.value='预览播放失败，请查看全集或稍后重试'}
const props=defineProps<{dramas:Drama[]}>();
const emit=defineEmits<{open:[drama:Drama,episodeId:string,seconds:number],selected:[dramaId:string]}>();
const current=ref(0),episodes=ref<Episode[]>([]),episodeIndex=ref(0),access=ref<Access>(),seconds=ref(0),error=ref(''),followed=ref(false),liked=ref(false),panel=ref(false),paused=ref(false);
const drama=computed(()=>props.dramas[current.value]);
const episode=computed(()=>episodes.value[episodeIndex.value]);
const instance=getCurrentInstance();
let request=0;
const unavailable=new Set<string>();
async function nextRecommendation(skipUnavailable=false){
 if(!active||!visible)return;
 if(skipUnavailable&&drama.value)unavailable.add(drama.value.id);else unavailable.clear();
 const count=props.dramas.length;
 for(let step=1;step<=count;step++){
  const next=(current.value+step)%count;
  if(unavailable.has(props.dramas[next]!.id))continue;
  paused.value=false;panel.value=false;
  if(next===current.value)await load();else current.value=next;
  return;
 }
 access.value=undefined;error.value='暂无可播放的推荐内容，请稍后重试';
}
const video=()=>uni.createVideoContext('preview-video',instance?.proxy??undefined);
async function load(){interrupted=false;actuallyPlaying.value=false;const d=drama.value;if(!d)return;emit('selected',d.id);const generation=++request;error.value='';access.value=undefined;seconds.value=0;episodeIndex.value=0;try{const [result,interaction]=await Promise.all([client.call('episodes',{params:{id:d.id}}),client.call('interactions',{params:{dramaId:d.id}})]);if(generation!==request)return;followed.value=interaction.followed;liked.value=interaction.liked;episodes.value=result.items;if(!result.items.length){await nextRecommendation(true);return;}await select(0,true)}catch(e){if(active&&generation===request)error.value=e instanceof Error?e.message:'预览加载失败'}}
watch(drama,load,{immediate:true});
async function select(index:number,automatic=false){const e=episodes.value[index];if(!e)return;const generation=++request;interrupted=false;actuallyPlaying.value=false;episodeIndex.value=index;started=false;frameSeen=false;requestedAt=Date.now();watched=0;lastSeconds=0;firstFrameMs=0;seconds.value=0;panel.value=false;access.value=undefined;try{const codec=await preferredVideoCodec();const a=await client.call('episodeAccess',{params:{id:e.id},query:{codec:codec,quality:await preferredVideoQuality()}});if(!active||generation!==request||episode.value?.id!==e.id)return;if(!a.playback){if(automatic)await nextRecommendation(true);else open();return;}access.value=a;}catch(e){if(active&&generation===request)error.value=e instanceof Error?e.message:'预览加载失败'}}
function open(){visible=false;interrupted=false;video().pause();const d=drama.value;if(d)emit('open',d,episode.value?.id||'',seconds.value)}
async function follow(){const d=drama.value;if(!d)return;followed.value=(await client.call('follow',{params:{dramaId:d.id},body:{followed:!followed.value}})).followed;track('follow',{...videoProperties(),followed:followed.value});toast(followed.value?'已加入追剧':'已取消追剧')}
async function like(){const d=drama.value;if(!d)return;liked.value=(await client.call('like',{params:{dramaId:d.id},body:{liked:!liked.value}})).liked;track('like',{...videoProperties(),liked:liked.value})}
function change(event:{detail:{current:number}}){if(current.value===event.detail.current)return;unavailable.clear();current.value=event.detail.current;followed.value=false;liked.value=false;paused.value=false;}
function timeUpdate(event:unknown){const parsed=z.object({detail:z.object({currentTime:z.number()})}).safeParse(event);if(parsed.success){const current=parsed.data.detail.currentTime;if(current>lastSeconds&&current-lastSeconds<3)watched+=current-lastSeconds;lastSeconds=current;if(!frameSeen&&current>0){frameSeen=true;firstFrameMs=Date.now()-requestedAt;track('video_first_frame',videoProperties())}seconds.value=current;}}
async function toggle(){paused.value=actuallyPlaying.value;if(paused.value){interrupted=false;video().pause();return;}const quality=await preferredVideoQuality();if(access.value?.playback?.quality&&access.value.playback.availableQualities?.includes(quality)&&access.value.playback.quality!==quality){interrupted=true;await resumeNetwork();}else if(active&&visible&&!paused.value)playVideo('preview-video',video,()=>active&&visible&&!paused.value&&!panel.value,videoError);}
async function ended(){track('video_end',videoProperties());await nextRecommendation();}
async function resumeNetwork(){
 if(!active||!visible||!interrupted||resuming||paused.value||panel.value)return;const item=episode.value;if(!item||!access.value?.playback)return;const generation=request,resume=seconds.value;resuming=true;
 try{const fresh=await client.call('episodeAccess',{params:{id:item.id},query:{codec:await preferredVideoCodec(),quality:await preferredVideoQuality()}});if(!active||!visible||!connected||generation!==request||paused.value||panel.value)return;if(!fresh.playback){await nextRecommendation(true);return;}access.value=fresh;seconds.value=resume;error.value='';await nextTick();if(!active||!visible||generation!==request||paused.value)return;video().seek(resume);playVideo('preview-video',video,()=>active&&visible&&!paused.value&&!panel.value,videoError);interrupted=false;}catch{error.value='网络恢复后预览加载失败，请稍后重试';}finally{resuming=false;}
}
const stopNetwork=observeNetwork((online,quality)=>{const changed=online&&connected&&access.value?.playback?.quality&&access.value.playback.quality!==quality;connected=online;if(!online){if(visible&&!paused.value&&access.value?.playback&&(actuallyPlaying.value||started)){interrupted=true;video().pause();}}else{if(changed&&!paused.value&&access.value?.playback&&(actuallyPlaying.value||started)){interrupted=true;video().pause();}void resumeNetwork();}});
onHide(()=>{visible=false;video().pause()});onShow(()=>{visible=true;if(connected)void resumeNetwork()});
onBeforeUnmount(()=>{active=false;request++;stopNetwork()});
</script>
<template>
 <swiper vertical circular :current="current" class="feed-swiper feed-preview-swiper" @change="change"><swiper-item v-for="(feedItem,index) in dramas" :key="feedItem.id"><view class="feed-stage"><image :src="feedItem.coverUrl" mode="aspectFill" class="feed-bg"/>
 <video v-if="index===current&&access?.playback" id="preview-video" :key="episode?.id" :src="access.playback.url" :autoplay="!paused" :controls="false" :show-center-play-btn="false" class="feed-video" object-fit="cover" @play="videoPlay" @pause="actuallyPlaying=false" @timeupdate="timeUpdate" @ended="ended" @error="videoError"/>
 <view class="feed-shade"/><button class="feed-hit" :aria-label="actuallyPlaying?'暂停预览':'播放预览'" @click="toggle"><AppIcon v-if="!actuallyPlaying" name="play" color="white" :size="52"/></button><view class="feed-side"><button class="action-playback" @click="like"><AppIcon name="like" :color="liked?'coral':'white'" :size="30"/><text>喜欢</text></button><button class="action-playback" @click="follow"><AppIcon name="heart" :color="followed?'coral':'white'" :size="30"/><text>追剧</text></button><button class="action-playback" @click="panel=true"><AppIcon name="list" color="white" :size="30"/><text>选集</text></button><button class="action-playback" open-type="share"><AppIcon name="share" color="white" :size="30"/><text>分享</text></button></view>
 <view class="feed-bottom"><button class="feed-title" @click="open">{{feedItem.title}}</button><view>第{{episode?.episodeNo||1}}集 · 共{{feedItem.totalEpisodes}}集</view><view class="feed-desc">{{feedItem.intro}}</view><text v-if="error" class="feed-error">{{error}}</text><button class="primary action-main" @click="open">看全集 ›</button></view>
 </view></swiper-item></swiper>
 <view v-if="panel" class="mask" @click="panel=false"><view class="sheet" @click.stop><SheetHeader @close="panel=false"><text>{{drama?.title}} · 选集</text></SheetHeader><view class="episode-grid"><button class="action-playback" v-for="(e,index) in episodes" :key="e.id" :class="{selected:episodeIndex===index}" @click="select(index)">{{e.episodeNo}} {{e.access==='locked'?'♙':''}}</button></view><button class="primary action-main" @click="open">观看全集</button></view></view>
</template>
<style scoped>.feed-swiper.feed-preview-swiper{height:calc(100vh - var(--native-nav-height,56px) - 56px - env(safe-area-inset-bottom,0px));min-height:0}.feed-stage{position:relative;height:100%;background:var(--skin-player-background,#111)}.feed-bg,.feed-video{width:100%;height:100%;position:absolute;inset:0}.feed-shade{position:absolute;inset:0;background:linear-gradient(transparent 35%,#000e);pointer-events:none}.feed-hit{display:flex;align-items:center;justify-content:center;margin:0;padding:0;position:absolute;inset:0;width:100%;height:70%;color:var(--inverse,#fff);font-size:70px}.feed-side{position:absolute;right:16px;bottom:260px;display:flex;flex-direction:column;gap:22px}.feed-side button{display:flex;flex-direction:column;align-items:center;justify-content:center;min-width:44px;margin:0;padding:0;background:transparent;color:var(--inverse,#fff);font-size:30px;text-shadow:0 1px 3px #000}.feed-side text{display:block;font-size:12px;margin-top:3px}.feed-bottom{position:absolute;bottom:20px;left:16px;right:16px;color:var(--inverse,#fff);pointer-events:none}.feed-bottom button{pointer-events:auto}.feed-title{font-size:18px;font-weight:500;margin-bottom:8px;color:var(--player-text,#fff);text-align:left}.feed-desc{line-height:1.6;max-height:45px;overflow:hidden;margin:12px 0 20px;font-size:13px;max-width:calc(100% - 50px)}.feed-error{display:block;padding:8px 0;color:#ffdebb}.episode-grid{display:grid;grid-template-columns:repeat(6,1fr);gap:8px;margin:20px 0}.episode-grid button{padding:12px 0;background:#f6f6f6;border-radius:8px}.episode-grid .selected{background:var(--skin-secondary,#fff0ec);color:var(--skin-primary,#ff5a4e)}</style>
