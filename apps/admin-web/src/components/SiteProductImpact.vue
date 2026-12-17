<script setup lang="ts">
import {ref,watch,computed} from 'vue';import {z} from 'zod';import {request} from '../api';
const props=defineProps<{siteId?:string|undefined;ids:string[]}>();const originalIds=ref<string[]>([]);const error=ref('');const channels=ref<{name:string;productIds:string[]|null}[]>([]);
watch(()=>props.siteId,async id=>{channels.value=[];error.value='';if(!id)return;try{const data=await request('GET',`/sites/${id}/sales-options`,z.object({productIds:z.array(z.string()),channels:z.array(z.object({name:z.string(),productIds:z.array(z.string()).nullable()}))}));if(props.siteId===id){channels.value=data.channels;originalIds.value=data.productIds;}}catch{error.value='渠道影响范围加载失败，请刷新后查看';}},{immediate:true});
const affected=computed(()=>channels.value.filter(c=>c.productIds===null?originalIds.value.some(id=>!props.ids.includes(id)):c.productIds.some(id=>!props.ids.includes(id))).map(c=>c.name+(c.productIds===null?'（沿用站点）':'')));
</script>
<template><el-alert v-if="error" :closable="false" type="warning" :title="error"/><el-alert v-if="affected.length" :closable="false" type="warning" :title="'以下渠道有商品不在本站销售范围：'+affected.join('、')" description="保存后这些商品不能再通过对应渠道销售，请同步调整渠道商品配置。"/></template>
