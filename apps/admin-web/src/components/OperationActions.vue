<script setup lang="ts">
import {computed,ref,watch} from 'vue';
import {z} from 'zod';
import {ElMessage} from 'element-plus';
import {request,RowSchema,type Row} from '../api';
import {can,identity} from '../services/authorization';
import {humanError,statusLabel} from '../services/presentation';
import {navigateTo} from '../services/navigation';
import BusinessValue from './BusinessValue.vue';
import {userText,operationValue} from '../services/admin-operations';
const props=defineProps<{resource:string;row:Row;actionsTarget?:string}>();const emit=defineEmits<{refresh:[]}>();
const mode=ref(''),reason=ref(''),busy=ref(false);
const site=computed(()=>String(props.row.site_id??props.row.siteId??''));
const allowed=(permission:string)=>can(permission,site.value||undefined);
const approvalOrder=ref<Row|null>(null),contextError=ref(''),contextLoading=ref(false);let contextRevision=0;
watch(()=>[props.resource,props.row.id,props.row.target_id],async()=>{const revision=++contextRevision;approvalOrder.value=null;contextError.value='';contextLoading.value=false;if(props.resource!=='approvals'||props.row.kind!=='refund')return;if(!allowed('order.read')){contextError.value='当前账号没有订单查看权限，无法核对退款对象与金额，请联系管理员授权后再处理。';return;}contextLoading.value=true;try{const result=await request('GET',`/orders/${encodeURIComponent(String(props.row.target_id))}`,RowSchema);if(revision===contextRevision)approvalOrder.value=result;}catch(e){if(revision===contextRevision)contextError.value=humanError(e);}finally{if(revision===contextRevision)contextLoading.value=false;}},{immediate:true});
const actionableApproval=computed(()=>['refund','coin_grant','member_grant','adjust'].includes(String(props.row.kind??props.row.type)));
const canDecide=computed(()=>{if(!actionableApproval.value)return false;if(String(props.row.requester_id??props.row.requesterId)===identity.id)return false;const kind=String(props.row.kind??props.row.type);const permission=`approval.${kind}.decide`;return site.value?allowed(permission):identity.grants.some(grant=>grant.scope==='platform'&&grant.permissions.includes(permission));});
const hasActions=computed(()=>props.resource==='orders'&&props.row.status==='CREDITED'&&allowed('order.refund.request')||props.resource==='approvals'&&props.row.status==='pending'&&canDecide.value);
const amount=computed(()=>Number(props.row.amount_fen??props.row.amountFen??0)/100);
const id=computed(()=>encodeURIComponent(String(props.row.id??props.row.order_no??props.row.orderNo)));
function open(value:string){reason.value='';mode.value=value;}
async function submit(){if(busy.value)return;if(mode.value==='approve'&&props.row.kind==='refund'&&!approvalOrder.value){ElMessage.error('请先加载并核对退款订单');return;}if(mode.value!=='approve'&&!reason.value.trim()){ElMessage.error('请填写原因或回复');return;}busy.value=true;try{let path='',method='POST';let body:Row={reason:reason.value.trim()};if(mode.value==='refund')path=`/orders/${id.value}/refund-request`;if(mode.value==='approve'||mode.value==='reject'){path=`/approvals/${id.value}/decide`;body.decision=mode.value;}const result=await request(method,path,z.record(z.string(),z.unknown()),body);const execution=String(result.executionStatus??result.execution_status??'');ElMessage.success(execution&&execution!=='succeeded'&&execution!=='executed'?`审批已记录；执行结果：${statusLabel(execution,'execution_status','approvals')}`:mode.value==='refund'?'退款申请已提交，等待审批':'处理结果已保存');mode.value='';emit('refresh');}catch(e){ElMessage.error(humanError(e));}finally{busy.value=false;}}
</script>
<template><el-alert v-if="resource==='approvals'&&row.kind==='refund'&&row.status==='pending'&&contextError" :title="contextError" type="warning" :closable="false"/><Teleport v-if="hasActions" :to="actionsTarget||'body'" :disabled="!actionsTarget"><div class="operation-actions">
<el-button v-if="resource==='orders'&&row.status==='CREDITED'&&allowed('order.refund.request')" type="danger" plain @click="open('refund')">申请整单退款</el-button>
<template v-if="resource==='approvals'&&row.status==='pending'"><template v-if="canDecide"><el-button type="primary" :disabled="busy||row.kind==='refund'&&!approvalOrder" @click="open('approve')">通过申请</el-button><el-button type="danger" plain @click="open('reject')">驳回申请</el-button></template></template>

</div></Teleport>
<p v-if="resource==='approvals'&&row.status==='pending'&&actionableApproval&&!canDecide" class="muted">{{String(row.requester_id??row.requesterId)===identity.id?'本人发起的申请需由另一位审批人处理。':'当前账号没有这项申请的审批权限。'}}</p>
<el-dialog :model-value="!!mode" :title="mode==='refund'?'核对整单退款':mode==='approve'?'通过申请':'驳回申请'" width="min(620px, 92vw)" :close-on-click-modal="false" :close-on-press-escape="!busy" :show-close="!busy" @close="mode=''">
<template v-if="mode==='refund'"><el-descriptions :column="1" border><el-descriptions-item label="订单号">{{row.order_no??row.orderNo??row.id}}</el-descriptions-item><el-descriptions-item label="用户">{{userText(row)}}</el-descriptions-item><el-descriptions-item label="退款金额">¥ {{amount.toFixed(2)}}（整单退款）</el-descriptions-item></el-descriptions><el-alert type="warning" :closable="false" title="仅支持整单退款，提交后需另一位审批人批准。" description="审批通过后系统按订单回收K币或会员权益，并向支付渠道发起退款；已消耗权益或状态变化可能阻止执行。提交申请不代表退款到账，请在审批与订单中跟进最终结果。"/></template>
<el-descriptions v-if="mode==='approve'&&approvalOrder" :column="1" border><el-descriptions-item label="待退款订单">{{approvalOrder.order_no??approvalOrder.orderNo}}</el-descriptions-item><el-descriptions-item label="用户">{{userText(approvalOrder)}}</el-descriptions-item><el-descriptions-item label="整单退款金额">¥ {{(Number(approvalOrder.amount_fen??approvalOrder.amountFen)/100).toFixed(2)}}</el-descriptions-item></el-descriptions><p v-if="mode==='approve'">确认{{operationValue(row,'summary')}}，关联对象：{{operationValue(row,'related_object')}}。</p>
<el-form v-if="mode!=='approve'" label-position="top"><el-form-item label="处理原因 / 核查结论" required><el-input v-model="reason" type="textarea" :rows="5" :maxlength="2000" show-word-limit/></el-form-item></el-form>
<template #footer><el-button :disabled="busy" @click="mode=''">取消</el-button><el-button type="primary" :loading="busy" @click="submit">{{mode==='refund'?'提交退款申请':'确认提交'}}</el-button></template></el-dialog>
</template>
<style scoped>.operation-actions{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin:0}.el-alert{margin:16px 0}</style>
