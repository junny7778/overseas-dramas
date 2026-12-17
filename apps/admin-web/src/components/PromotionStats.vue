<script setup lang="ts">
import {computed,ref,onMounted,watch} from 'vue';
import {z} from 'zod';
import type {DatePickerInstance} from 'element-plus';
import {PromotionStatsSchema} from '@drama/contracts';
import {request} from '../api';
import {humanError} from '../services/presentation';
const props=defineProps<{id:string;type:string;currentFace?:string}>();
const day=(time:number)=>new Date(time+8*3600000).toISOString().slice(0,10);
const recent=(days:number):[string,string]=>[day(Date.now()-(days-1)*86400000),day(Date.now())];
const picker=ref<DatePickerInstance>();
const dates=ref<[string,string]|null>(null),result=ref<z.infer<typeof PromotionStatsSchema>>(),error=ref(''),busy=ref(false);
const shortcuts=[...[7,30].map(days=>({text:`最近${days}天`,value:()=>recent(days).map(date=>new Date(date+'T00:00:00'))})),{text:'清空',onClick:()=>{dates.value=null;picker.value?.handleClose();}}];
const arrivalHelp=computed(()=>props.type==='h5'?'通过该页面进入小程序的人数，查询时间内按页面分别去重。':'通过该推广进入小程序的人数，同一用户在查询时间内只计一次。');
const queriedFrom=ref(Number.NEGATIVE_INFINITY);
const historyIncomplete=computed(()=>!!result.value?.trackingSince&&queriedFrom.value<Date.parse(result.value.trackingSince));
let sequence=0;
async function load(){const current=++sequence;busy.value=true;error.value='';result.value=undefined;try{
 if(dates.value&&(!dates.value[0]||!dates.value[1]))throw Error('请选择查询日期');
 const start=dates.value?Date.parse(dates.value[0]+'T00:00:00+08:00'):Number.NEGATIVE_INFINITY;
 const q=new URLSearchParams(dates.value?{from:dates.value[0],to:dates.value[1]}:{});
 const data=await request('GET',`/promo-links/${props.id}/stats?${q}`,PromotionStatsSchema);
 if(current===sequence){queriedFrom.value=start;result.value=data;}
}catch(e){if(current===sequence)error.value=humanError(e);}finally{if(current===sequence)busy.value=false;}}
onMounted(load);watch(()=>props.id,load);
</script>
<template>
<section class="promotion-detail-section promotion-stats">
 <div class="stats-heading"><h3>推广效果</h3></div>
 <div class="promotion-stats-filter"><el-date-picker ref="picker" v-model="dates" type="daterange" aria-label="时间区段" value-format="YYYY-MM-DD" start-placeholder="开始时间" end-placeholder="结束日期" range-separator="至" clearable :shortcuts="shortcuts"/><el-button type="primary" :loading="busy" @click="load">查询</el-button></div>
 <div v-if="busy" role="status" class="stats-loading">正在加载数据…</div>
 <div v-else-if="error" class="stats-error"><el-alert title="数据加载失败" :description="error" type="error" :closable="false" show-icon/><el-button @click="load">重试</el-button></div>
 <template v-else-if="result">
  <p v-if="historyIncomplete" class="muted history-notice">部分历史数据缺失，统计结果可能偏少。</p>
  <div v-if="type!=='h5'" class="arrival-card"><el-tooltip :content="arrivalHelp"><span class="metric-label" tabindex="0">到达小程序人数 ⓘ</span></el-tooltip><strong>{{result.items[0]?.arrivals??0}}</strong></div>
  <el-table v-else :data="result.items">
   <el-table-column label="投放页面"><template #default="{row}">{{row.face}} 面 <el-tag v-if="row.face===currentFace" size="small" type="success">当前投放</el-tag></template></el-table-column>
   <el-table-column prop="views" label="页面访问次数"><template #header><el-tooltip content="重复打开、刷新分别计数。"><span tabindex="0">页面访问次数 ⓘ</span></el-tooltip></template></el-table-column>
   <el-table-column prop="clicks" label="按钮点击次数"><template #header><el-tooltip content="同一次页面访问中，重复点击只计一次；跳转失败也计入有效点击。"><span tabindex="0">按钮点击次数 ⓘ</span></el-tooltip></template></el-table-column>
   <el-table-column v-if="result.showArrivals!==false" prop="arrivals" label="到达小程序人数"><template #header><el-tooltip :content="arrivalHelp"><span tabindex="0">到达小程序人数 ⓘ</span></el-tooltip></template></el-table-column>
  </el-table>
 </template>
</section>
</template>
<style scoped>
.stats-heading{display:flex;align-items:center;gap:16px}.stats-heading h3{margin-right:auto}.promotion-stats-filter{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.promotion-stats-filter :deep(.el-date-editor){flex:0 1 340px;max-width:100%;min-width:0}.stats-loading{padding:32px 0;color:var(--el-text-color-secondary)}.stats-error{display:flex;align-items:center;gap:16px}.stats-error .el-alert{flex:1}.arrival-card{padding:24px 0;display:flex;flex-direction:column;gap:12px}.metric-label{color:var(--el-text-color-secondary);cursor:help;width:fit-content}.arrival-card strong{font-size:32px;font-weight:600;line-height:1.2}
</style>
