<script setup lang="ts">
import {ProductPagesSchema,resolveProductPages} from '@drama/contracts';
import {computed,ref,watch} from 'vue';
import {z} from 'zod';
import {request,type Row} from '../api';
import {humanError} from '../services/presentation';
const props=defineProps<{channel:Row;products:Row[]}>();const site=ref<Row|null>(null),error=ref('');
watch(()=>props.channel.site_id,async id=>{site.value=null;error.value='';if(!id)return;try{site.value=await request('GET',`/sites/${encodeURIComponent(String(id))}/sales-options`,z.record(z.string(),z.unknown()));}catch(e){error.value=humanError(e);}},{immediate:true});
const activePage=ref<'all'|'member'>('all');
watch(()=>props.channel.id,()=>{activePage.value='all';});
const inherited=computed(()=>props.channel.product_ids==null);
const ids=computed(()=>{const value=inherited.value?site.value?.productIds:props.channel.product_ids;return Array.isArray(value)?value.map(String):[];});
const effective=computed(()=>ids.value.filter(id=>!site.value||!Array.isArray(site.value.productIds)||site.value.productIds.includes(id)).map(id=>props.products.find(p=>String(p.id)===id)).filter((p):p is Row=>!!p&&p.status==='active'));
const recommended=computed(()=>inherited.value?String(site.value?.recommendedProductId??''):null);
const pageSettings=computed(()=>resolveProductPages(effective.value.map(p=>({id:String(p.id),kind:p.kind==='member'?'member':'coin'})),ProductPagesSchema.nullable().optional().parse(inherited.value?site.value?.productPages:props.channel.product_pages),recommended.value||null));
const pages=[{key:'all',label:'K币与会员 / 播放器弹窗'},{key:'member',label:'会员页面'}] as const;
function pageRows(key:'all'|'member'){return pageSettings.value[key].order.flatMap(id=>{const p=effective.value.find(p=>String(p.id)===id);return p?[p]:[]});}
</script><template><section class="promotion-detail-section"><h3>可售商品</h3><el-alert v-if="error" :title="error" type="error" :closable="false"/><el-tabs v-model="activePage"><el-tab-pane v-for="page in pages" :key="page.key" :label="page.label+'（'+pageRows(page.key).length+'）'" :name="page.key"><el-table :data="pageRows(page.key)"><el-table-column prop="title" label="商品"/><el-table-column label="售价"><template #default="{row}">¥ {{(Number(row.price_fen)/100).toFixed(2)}}</template></el-table-column><el-table-column label="默认选中"><template #default="{row}">{{String(row.id)===pageSettings[page.key].defaultProductId?'默认选中':'—'}}</template></el-table-column><template #empty><el-empty :description="error?'无法读取商品配置':'暂无可售商品，请检查站点或渠道设置'"/></template></el-table></el-tab-pane></el-tabs></section></template>

