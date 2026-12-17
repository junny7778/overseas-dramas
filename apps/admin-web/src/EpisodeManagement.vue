<script setup lang="ts">
import {can} from './services/authorization';
import {computed,ref,watch,onMounted,onBeforeUnmount} from 'vue';
import {ElMessage,ElMessageBox} from 'element-plus';
import type {AdminOperationRequest,AdminOperationResponse} from '@drama/contracts';
import {adminClient} from './api';
import {navigateTo} from './services/navigation';
import {humanError} from './services/presentation';
import BatchEpisodeUploader from './BatchEpisodeUploader.vue';
import EpisodePreview from './EpisodePreview.vue';
type Detail=AdminOperationResponse<'studioDetail'>;
type Episode=Detail['episodes'][number];
const props=defineProps<{detail:Detail;owner:string;canManage:boolean}>();
const emit=defineEmits<{changed:[]}>();
let poll:ReturnType<typeof setInterval>|undefined;
onMounted(()=>{poll=setInterval(()=>{if(!saving.value&&current.value.episodes.some(e=>e.scheduledPublishAt))void refresh();},5000);});
onBeforeUnmount(()=>{if(poll)clearInterval(poll);});
const current=ref(props.detail),saving=ref(false),error=ref(''),filter=ref('all'),appliedFilter=ref('all');
const previewOpen=ref(false),previewNumber=ref(1),scheduleEpisode=ref<Episode>(),scheduleTime=ref('');
watch(()=>props.detail,value=>current.value=value);
const readyNumbers=computed(()=>current.value.episodes.map(e=>e.episodeNo));
function state(e:Episode){return e.scheduledPublishAt?'scheduled':e.status;}
function stateLabel(e:Episode){const base=e.status==='published'?'已上架':e.status==='archived'?'已下架':'未发布';return e.scheduledPublishAt?(e.status==='published'?'已上架 · 新版定时':'定时上架'):e.hasPendingVideo?base+' · 新版待发布':base;}
const rows=computed(()=>current.value.episodes.filter(e=>appliedFilter.value==='all'||state(e)===appliedFilter.value));
function formatTime(value:string){return new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Singapore',hour12:false});}
async function refresh(){try{current.value=await adminClient.call('studioDetail',{params:{id:current.value.drama.id}});emit('changed');}catch(cause){error.value=humanError(cause);}}
async function command(episode:Episode,body:AdminOperationRequest<'studioEpisodePublication'>['body']){
 saving.value=true;error.value='';
 try{current.value=await adminClient.call('studioEpisodePublication',{params:{id:current.value.drama.id,episodeId:episode.id},body});emit('changed');ElMessage.success('剧集状态已更新');return true;}
 catch(cause){error.value=humanError(cause);await refresh();return false;}finally{saving.value=false;}
}
async function publish(episode:Episode){
 try{await ElMessageBox.confirm(`确认${episode.hasPendingVideo?'发布新版并':''}上架第${episode.episodeNo}集？仅变更本集，整剧及站点的启用状态保持不变。`,'确认上架',{confirmButtonText:'确认上架',cancelButtonText:'取消'});}
 catch{return;}
 await command(episode,{action:'publish',expectedVersion:episode.version});
}
async function archive(episode:Episode){
 try{await ElMessageBox.confirm(`仅下架第${episode.episodeNo}集，其他剧集和总集数保持不变。如有定时上架计划，将同时取消。`,'确认下架',{type:'warning',confirmButtonText:'确认下架',cancelButtonText:'取消'});}
 catch{return;}
 await command(episode,{action:'archive',expectedVersion:episode.version});
}
function schedule(episode:Episode){scheduleEpisode.value=episode;scheduleTime.value=episode.scheduledPublishAt?new Date(new Date(episode.scheduledPublishAt).getTime()+8*3600000).toISOString().slice(0,19).replace('T',' '):'';}
async function saveSchedule(){const episode=scheduleEpisode.value;if(!episode||!scheduleTime.value)return;const at=new Date(scheduleTime.value.replace(' ','T')+'+08:00');if(!Number.isFinite(at.getTime())||at.getTime()<=Date.now()){ElMessage.error('请选择未来的上架时间');return;}if(await command(episode,{action:'schedule',expectedVersion:episode.version,publishAt:at.toISOString()}))scheduleEpisode.value=undefined;}
async function beforeUpload(count:number,pricing:{episodeNo:number;isFree:boolean}[]){
 current.value=await adminClient.call('studioEpisodeSettings',{params:{id:current.value.drama.id},body:{expectedVersion:current.value.drama.version,totalEpisodes:Math.max(current.value.drama.totalEpisodes,count),episodes:pricing}});emit('changed');
}
async function setFree(episode:Episode,value:boolean){saving.value=true;try{await beforeUpload(current.value.drama.totalEpisodes,[{episodeNo:episode.episodeNo,isFree:value}]);}catch(cause){error.value=humanError(cause);}finally{saving.value=false;}}
function useCover(episode:Episode){navigateTo(`/dramas/${current.value.drama.id}/edit`,{coverEpisode:episode.id});}
async function copyLink(episode:Episode){if(!episode.previewUrl)return;try{await navigator.clipboard.writeText(episode.previewUrl);ElMessage.success('已复制播放链接，有效期2小时');}catch(cause){error.value=humanError(cause);}}
function preview(episode:Episode){previewNumber.value=episode.episodeNo;previewOpen.value=true;}
</script>
<template>
 <section class="episode-management">
  <BatchEpisodeUploader :key="current.drama.id" :drama-id="current.drama.id" :owner="owner" :can-write="can('media.upload')&&!saving" :existing-ready="readyNumbers" :free-episode-numbers="current.drama.freeEpisodeNumbers||[]" :episode-versions="current.episodes.map(e=>({episodeNo:e.episodeNo,version:e.version}))" :before-upload="beforeUpload" @changed="refresh"/>
  <section class="episode-card">
   <div class="episode-heading"><h3>剧集管理</h3></div><form class="episode-filters" @submit.prevent="appliedFilter=filter"><el-select v-model="filter" aria-label="剧集上架状态" style="width:160px"><el-option label="全部状态" value="all"/><el-option label="未发布" value="draft"/><el-option label="定时上架" value="scheduled"/><el-option label="已上架" value="published"/><el-option label="已下架" value="archived"/></el-select><el-button type="primary" native-type="submit">查询</el-button></form>
   <p class="episode-note">共{{current.drama.totalEpisodes}}集 · 已保存{{current.episodes.length}}集 · 已上架{{current.episodes.filter(e=>e.status==='published').length}}集 · 定时{{current.episodes.filter(e=>e.scheduledPublishAt).length}}集</p>
   
   <el-alert v-if="error" :title="error" type="error" :closable="false"/>
   <el-table :data="rows" data-testid="episode-management-table">
    <el-table-column label="集号" width="85"><template #default="{row}">第{{row.episodeNo}}集</template></el-table-column>
    <el-table-column label="封面" width="80"><template #default="{row}"><img v-if="row.coverUrl" :src="row.coverUrl" class="episode-cover" alt="剧集封面"/></template></el-table-column>
    <el-table-column label="时长" width="85"><template #default="{row}">{{row.durationSec}}秒</template></el-table-column>
    <el-table-column label="是否免费" width="100"><template #default="{row}"><el-switch inline-prompt active-text="免费" inactive-text="付费" :width="56" :title="row.isFree?'免费集，上架后用户可免费观看':'付费集，按短剧设置的单集价格解锁；如果短剧允许会员观看，符合条件的会员仍可免费观看。'" :model-value="row.isFree" :disabled="saving||!canManage" aria-label="本集是否免费" @update:model-value="(value:string|number|boolean)=>setFree(row,Boolean(value))"/></template></el-table-column>
    <el-table-column label="视频处理" width="100"><template #default="{row}">{{row.mediaStatus==='ready'?'已就绪':'处理中'}}</template></el-table-column>
    <el-table-column label="上架状态" min-width="170"><template #default="{row}"><el-tag :type="row.status==='published'?'success':row.scheduledPublishAt?'warning':'info'">{{stateLabel(row)}}</el-tag></template></el-table-column>
    <el-table-column label="定时上架时间（UTC+8）" min-width="190"><template #default="{row}">{{row.scheduledPublishAt?formatTime(row.scheduledPublishAt):'—'}}</template></el-table-column>
    <el-table-column label="操作" min-width="480"><template #default="{row}">
     <el-button link :disabled="!row.previewUrl" @click="preview(row)">{{row.hasPendingVideo?'预览新版':'预览'}}</el-button><el-button link :disabled="!row.previewUrl" @click="copyLink(row)">复制链接</el-button><el-button link :disabled="!row.coverUrl||!canManage" @click="useCover(row)">用作短剧封面</el-button>
     <el-button v-if="row.status!=='published'||row.hasPendingVideo" link type="primary" :disabled="saving||!can('catalog.publish')||row.mediaStatus!=='ready'" @click="publish(row)">{{row.hasPendingVideo?'发布新版':'立即上架'}}</el-button>
     <el-button v-if="row.status!=='published'||row.hasPendingVideo" link type="primary" :disabled="saving||!can('catalog.publish')||row.mediaStatus!=='ready'" @click="schedule(row)">{{row.scheduledPublishAt?'修改时间':'定时上架'}}</el-button>
     <el-button v-if="row.scheduledPublishAt" link :disabled="saving||!can('catalog.publish')" @click="command(row,{action:'cancelSchedule',expectedVersion:row.version})">取消定时</el-button>
     <el-button v-if="row.status==='published'" link type="danger" :disabled="saving||!can('catalog.archive')" @click="archive(row)">下架</el-button>
    </template></el-table-column>
    <template #empty><el-empty description="暂无符合条件的剧集，上传后在这里独立管理上下架"/></template>
   </el-table>
  </section>
  <el-dialog :model-value="Boolean(scheduleEpisode)" title="定时上架" width="min(460px, 95vw)" @update:model-value="(open:boolean)=>{if(!open)scheduleEpisode=undefined}">
   <p>第{{scheduleEpisode?.episodeNo}}集 · 上架时间（UTC+8）</p><el-date-picker v-model="scheduleTime" type="datetime" value-format="YYYY-MM-DD HH:mm:ss" placeholder="选择未来的上架时间" style="width:100%"/>
   <template #footer><el-button @click="scheduleEpisode=undefined">取消</el-button><el-button type="primary" :loading="saving" :disabled="!scheduleTime||saving" @click="saveSchedule">确认定时上架</el-button></template>
  </el-dialog>
  <EpisodePreview v-model="previewOpen" :drama-id="current.drama.id" :title="current.drama.title" :episodes="current.episodes" :episode-no="previewNumber" variant="live"/>
 </section>
</template>
<style scoped>
.episode-management{display:flex;flex-direction:column;gap:24px;margin-top:24px}.episode-card{background:white;border:1px solid #e9ecf1;border-radius:14px;padding:24px;min-width:0}.episode-heading{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}.episode-filters{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-top:16px}.episode-heading h3{margin:0;font-size:18px}.episode-heading>div{display:flex;gap:12px;flex-wrap:wrap}.episode-note{font-size:13px;line-height:1.8;color:#87909e}.episode-cover{display:block;width:40px;height:55px;object-fit:cover;border-radius:5px}.el-alert{margin-bottom:16px}@media(max-width:639px){.episode-card{padding:18px}}
</style>
