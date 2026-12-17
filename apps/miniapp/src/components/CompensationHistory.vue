<script setup lang="ts">
import {onMounted,ref} from 'vue';
import type {OperationResponse} from '@drama/contracts';
import {client} from '../services/api';
const records=ref<OperationResponse<'compensationHistory'>['items']>([]),error=ref(''),loading=ref(false);
async function load(){loading.value=true;error.value='';try{records.value=(await client.call('compensationHistory')).items;}catch(e){error.value=e instanceof Error?e.message:'补偿记录暂时无法加载';}finally{loading.value=false;}}
onMounted(load);
</script>
<template><view class="card compensation-history"><view class="between"><view class="heading">补偿记录</view><button class="history-refresh action-text" :disabled="loading" @click="load">刷新</button></view><view class="muted">已到账的K币和会员在同一代理商旗下站点通用。</view><view v-if="error" class="error">{{error}}</view><view v-for="item in records" :key="item.id" class="compensation-item"><view>{{item.kind==='coin_grant'?`补偿 ${item.amount} K币`:`补偿会员 ${item.days} 天`}}</view><view class="muted">{{new Date(item.createdAt).toLocaleString()}} · 已到账</view><view v-if="item.kind==='member_grant'&&item.memberUntil" class="muted">本次发放后有效期至 {{new Date(item.memberUntil).toLocaleString()}}</view></view><view v-if="!loading&&!records.length&&!error" class="empty">暂无补偿记录</view></view></template>
<style scoped>.compensation-history{margin-top:18px}.compensation-item{padding:14px 0;border-bottom:1px solid var(--skin-border,#eee);line-height:1.8}.history-refresh{font-size:12px;color:var(--skin-primary,#ff5a4e);padding:0;background:transparent}</style>
