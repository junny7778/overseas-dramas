<script setup lang="ts">
import {computed,ref,watch} from 'vue';
import {request,RowSchema,type Row} from '../api';
import {can} from '../services/authorization';
import {navigateTo} from '../services/navigation';
const props=defineProps<{row:Row}>();
const site=computed(()=>String(props.row.site_id||''));
const refId=computed(()=>String(props.row.ref_id??''));
const orderId=computed(()=>props.row.ref_type==='order'?refId.value:String(props.row.related_order_id??''));
const approval=computed(()=>['approval','compensation','episode_refund'].includes(String(props.row.ref_type)));
const order=ref<Row|null>(null);let revision=0;
watch(()=>[orderId.value,site.value,can('order.read',site.value)],async()=>{const version=++revision;order.value=null;if(!orderId.value||!can('order.read',site.value))return;try{const result=await request('GET','/orders/'+encodeURIComponent(orderId.value),RowSchema);if(version===revision)order.value=result;}catch{/* The source link remains available for a manual retry. */}},{immediate:true});
const productTitle=computed(()=>{const product=order.value?.product_snapshot;return product&&typeof product==='object'&&'title' in product?String(product.title):'';});
</script>
<template><section class="ledger-business"><h3>关联业务详情</h3>
<p v-if="row.ref_type==='expiration'">到期自动扣回：汇总扣回当时已到期的剩余 K币。</p>
<template v-else>
 <p v-if="order">平台订单号：{{order.order_no}}<span v-if="productTitle"> · {{productTitle}}</span></p>
 <p v-if="row.ref_type==='episode'">{{row.episode_label||'剧集信息未提供或无查看权限'}}</p>
 <p v-else-if="row.ref_type==='refund'">{{row.type==='refund_restore'?'退款失败，恢复扣回的权益':'退款处理，扣回订单权益'}}</p>
 <el-button v-if="orderId&&can('order.read',site)" link type="primary" @click="navigateTo('/orders/'+encodeURIComponent(orderId)+'/detail')">{{row.ref_type==='refund'?'查看原订单与退款记录':'查看订单'}}</el-button>
 <el-button v-if="approval&&refId&&can('approval.read',site)" link type="primary" @click="navigateTo('/approvals/'+encodeURIComponent(refId)+'/detail')">查看审批申请</el-button>
 <p v-if="row.ref_type==='refund'&&!orderId" class="muted">未找到关联订单，保留内部标识供排查。</p>
 <details><summary>排查信息</summary><p class="muted">{{row.ref_type==='episode'?'剧集内部ID':approval?'审批申请内部ID':row.ref_type==='order'?'订单内部ID':row.ref_type==='refund'?'退款记录内部ID':'业务内部标识'}}：{{refId||'未记录'}}</p></details>
</template></section></template>
<style scoped>.ledger-business{margin-top:22px;margin-bottom:0}details{margin-top:14px}summary{cursor:pointer;font-size:13px;color:var(--el-text-color-secondary)}.ledger-business h3{font-size:15px;margin:0 0 12px}.ledger-business p{font-size:14px;overflow-wrap:anywhere}</style>
