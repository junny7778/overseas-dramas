<script setup lang="ts">
import {computed} from 'vue';
import {ElMessage} from 'element-plus';
import type {Row} from '../api';
import {can} from '../services/authorization';
import {navigateTo} from '../services/navigation';
import {displayValue,statusLabel} from '../services/presentation';
import {operationValue} from '../services/admin-operations';
import BusinessValue from './BusinessValue.vue';
const props=defineProps<{row:Row}>();
const site=computed(()=>String(props.row.site_id??''));
const order=computed(()=>props.row.refundOrder as Row|undefined);
const subject=computed(()=>String(operationValue(props.row,'related_object')));
const link=computed(()=>props.row.kind==='refund'?(props.row.order_no&&can('order.read',site.value)?'/orders/'+props.row.target_id+'/detail':''):(props.row.person_public_id&&can('person.read',site.value)?'/people/'+props.row.target_id+'/detail':''));
const adjustment=computed(()=>rowResult());
function rowResult(){const payload=props.row.payload as Row|undefined;return props.row.kind==='adjust'?payload?.result as Row|undefined:undefined;}
const execution=computed(()=>{if(props.row.execution_status==='partial')return '部分完成';if(props.row.execution_status==='no_deduction')return '未扣减';if(props.row.kind==='refund'&&order.value?.status==='REFUNDED')return '退款成功';if(props.row.execution_status==='completed'){return ({coin_grant:'已'+operationValue(props.row,'summary'),member_grant:'已'+operationValue(props.row,'summary'),adjust:'已'+operationValue(props.row,'summary'),refund:'退款处理中'} as Record<string,string>)[String(props.row.kind)]||'已完成';}return ['failed','blocked'].includes(String(props.row.execution_status))?'执行未完成':'处理中';});
const failureReason=computed(()=>{const error=String(props.row.execution_error??'');if(/余额|可用.*币/.test(error))return '用户当前可用余额不满足本次扣减要求。';if(/退款失败/.test(error))return '退款未成功，请核查订单及权益恢复情况。';if(/归属|用户状态|站点/.test(error))return '用户状态或所属站点已发生变化，需要重新核查。';if(/已停用|已移除/.test(error))return '该业务已停止执行，请核查历史处理结果。';return '当前业务条件不满足或服务处理异常，尚未完成本次操作。';});
async function copy(){try{await navigator.clipboard.writeText(String(props.row.id));ElMessage.success('已复制审批编号');}catch{ElMessage.error('复制失败，请重试');}}
</script>
<template><div class="approval-detail">
<section><h3>申请信息</h3><dl class="approval-grid">
<div><dt>申请事项</dt><dd>{{operationValue(row,'summary')}}</dd></div>
<div><dt>关联对象</dt><dd><el-button v-if="link" link type="primary" @click="navigateTo(link)">{{subject}}</el-button><span v-else>{{subject}}</span></dd></div>
<div v-if="row.ticketId"><dt>关联工单</dt><dd><el-button v-if="can('ticket.read',site)" link type="primary" @click="navigateTo('/tickets/'+row.ticketId+'/detail')">{{row.ticketNo||'查看工单'}}</el-button><span v-else>{{row.ticketNo||'已关联工单'}}</span></dd></div>
<div><dt>所属站点</dt><dd><BusinessValue :value="row.site_id" field="site_id"/></dd></div>
<div><dt>申请人</dt><dd>{{row.requester_name||'—'}}</dd></div>
<div><dt>申请时间</dt><dd>{{displayValue(row.created_at,'created_at')}}</dd></div>
<div><dt>审批编号</dt><dd class="reference">{{row.id}} <el-button link type="primary" @click="copy">复制</el-button></dd></div>
<div class="full"><dt>申请原因</dt><dd>{{row.reason||'未填写'}}</dd></div>
</dl></section>
<section v-if="row.kind==='refund'&&order"><h3>退款信息</h3><dl class="approval-grid">
<div><dt>购买商品</dt><dd>{{order.product||'商品信息不可用'}}</dd></div><div><dt>订单金额</dt><dd>¥{{(Number(order.amountFen)/100).toFixed(2)}}</dd></div>
<div><dt>订单状态</dt><dd>{{statusLabel(order.status,'status','orders')}}</dd></div>
<template v-if="row.status==='pending'"><div><dt>预计回收 K币</dt><dd>{{order.coinToDeduct??'暂无法计算'}}</dd></div><div><dt>预计回收会员</dt><dd>{{order.memberDaysToDeduct==null?'暂无法计算':Number(order.memberDaysToDeduct).toFixed(2).replace(/\.?0+$/,'')+' 天'}}</dd></div></template>
</dl><p v-if="row.status==='pending'" class="hint">实际回收以执行时的可用权益为准。</p></section>
<section v-if="row.kind==='adjust'&&row.currentBalance!=null"><h3>扣减依据</h3><dl class="approval-grid"><div><dt>当前可用余额</dt><dd>{{row.currentBalance}} K币</dd></div></dl></section>
<section v-if="row.status!=='pending'"><h3>审批结果</h3><dl class="approval-grid">
<div><dt>审批状态</dt><dd>{{row.status==='approved'?'已通过':statusLabel(row.status,'status','approvals')}}</dd></div>
<div v-if="row.decider_name"><dt>审批人</dt><dd>{{row.decider_name}}</dd></div>
<div v-if="row.decided_at"><dt>{{row.status==='cancelled'?'取消时间':'审批时间'}}</dt><dd>{{displayValue(row.decided_at,'created_at')}}</dd></div>
<div v-if="row.decision_reason" class="full"><dt>{{row.status==='rejected'?'驳回原因':row.status==='cancelled'?'取消原因':'审批意见'}}</dt><dd>{{row.decision_reason}}</dd></div>
</dl></section>
<section v-if="row.status==='approved'"><h3>执行结果</h3><p>{{execution}}</p><p v-if="adjustment" class="hint">申请扣减 {{adjustment.requested}} K币，实际扣减 {{adjustment.deducted}} K币。<template v-if="Number(adjustment.undeducted)>0">余额不足，剩余 {{adjustment.undeducted}} K币不再扣减。</template>本次任务已结束。</p><p v-if="['failed','blocked'].includes(String(row.execution_status))" class="hint">{{failureReason}}请联系对应业务负责人核查订单或用户状态后处理，避免重复提交。</p><p v-else-if="execution==='处理中'||execution==='退款处理中'" class="hint">系统正在处理，请刷新查看最新结果。</p></section>
</div></template>
<style scoped>
.approval-detail{display:flex;flex-direction:column;gap:32px}.approval-detail h3{margin:0 0 20px;font-size:16px}.approval-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px 40px;margin:0}.approval-grid>div{display:flex;align-items:baseline;gap:16px;min-width:0;font-size:14px;line-height:24px}.approval-grid dt{flex:0 0 100px;color:#87909f}.approval-grid dd{margin:0;min-width:0;overflow-wrap:anywhere;white-space:pre-wrap}.approval-grid .full{grid-column:1/-1}.reference,.hint{color:#87909f;font-size:13px}.hint{margin:16px 0 0;line-height:22px}@media(max-width:760px){.approval-grid{grid-template-columns:1fr;gap:16px}.approval-grid dt{flex-basis:92px}}
</style>
