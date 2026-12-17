<script setup lang="ts">
import {ref,watch,computed} from 'vue';
import {ProductPagesSchema,resolveProductPages,type ProductPages} from '@drama/contracts';
import {z} from 'zod';
import {request} from '../api';
import ProductSelection from './ProductSelection.vue';
const props=defineProps<{siteId:string;ids:string[]|null;recommended:string|null;pages?:unknown;options:{value:string|number;label:string;kind?:string;disabled?:boolean}[]}>();
const emit=defineEmits<{change:[value:{ids:string[]|null;recommended:string|null;pages:ProductPages|null}]}>();
const sitePages=ref<ProductPages|null>(null),siteRecommended=ref<string|null>(null);
const siteIds=ref<string[]>([]),loading=ref(false),error=ref('');let revision=0;
watch(()=>props.siteId,async siteId=>{const token=++revision;siteIds.value=[];sitePages.value=null;siteRecommended.value=null;error.value='';loading.value=false;if(!siteId)return;loading.value=true;try{const result=await request('GET',`/sites/${siteId}/sales-options`,z.object({productIds:z.array(z.string()),productPages:ProductPagesSchema.nullable().optional(),recommendedProductId:z.string().nullable().optional()}));if(token===revision){siteIds.value=result.productIds;sitePages.value=result.productPages??null;siteRecommended.value=result.recommendedProductId??null;}}catch{if(token===revision)error.value='本站商品加载失败，请重新选择站点后重试';}finally{if(token===revision)loading.value=false;}},{immediate:true});
const options=computed(()=>props.options.filter(option=>siteIds.value.includes(String(option.value))));
const missing=computed(()=>props.ids?.filter(id=>!siteIds.value.includes(id))??[]);
const pagesForDisplay=[{key:'all',label:'K币与会员 / 播放器弹窗'},{key:'member',label:'会员页面'}] as const;
const inheritedSettings=computed(()=>resolveProductPages(options.value.filter(option=>!option.disabled).map(option=>({id:String(option.value),kind:option.kind==='member'?'member':'coin'})),sitePages.value,siteRecommended.value));
function inheritedRows(key:'all'|'member'){return inheritedSettings.value[key].order.map(id=>({id,label:options.value.find(option=>String(option.value)===id)?.label||id}));}
</script>
<template><div v-loading="loading" class="channel-products"><el-radio-group :model-value="ids===null?'inherit':'custom'" @update:model-value="(mode:string|number|boolean)=>emit('change',{ids:mode==='inherit'?null:[...siteIds],recommended:mode==='inherit'?null:siteRecommended,pages:mode==='inherit'?null:sitePages})"><el-radio value="inherit">沿用站点商品</el-radio><el-radio value="custom" :disabled="!siteId||loading||!!error">自定义商品</el-radio></el-radio-group><el-alert v-if="error" :title="error" type="error" :closable="false"/><template v-if="ids===null"><div v-if="siteId&&!loading&&!error" class="inherited-products"><section v-for="page in pagesForDisplay" :key="page.key" class="inherited-product-page"><h4>{{page.label}}（{{inheritedRows(page.key).length}}）</h4><el-table :data="inheritedRows(page.key)"><el-table-column prop="label" label="商品"/><el-table-column label="默认选中"><template #default="{row}">{{row.id===inheritedSettings[page.key].defaultProductId?'默认选中':'—'}}</template></el-table-column><template #empty><el-empty description="暂无可售商品"/></template></el-table></section></div></template><template v-else><el-alert v-if="missing.length&&!loading" title="部分商品已被本站移除，请从本渠道移除后保存。" type="warning" :closable="false"/><ProductSelection :ids="ids" :pages="pages" :recommended="recommended" :options="options" @change="emit('change',$event)"/></template></div></template>
<style scoped>.channel-products{display:grid;gap:12px;width:100%}.channel-products p{color:#777}.inherited-products{display:grid;gap:24px}.inherited-product-page h4{margin:0 0 12px;font-size:14px;color:var(--el-text-color-primary)}</style>
