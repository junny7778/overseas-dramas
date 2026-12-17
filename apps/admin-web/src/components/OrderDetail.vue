<script setup lang="ts">
import {computed} from 'vue';
import {ElMessage} from 'element-plus';
import type {Row} from '../api';
import {can} from '../services/authorization';
import {userId} from '../services/admin-operations';
import {displayValue,objectValue,statusLabel} from '../services/presentation';
import {navigateTo} from '../services/navigation';
import {orderBenefits,canCheckPayment} from '../services/order-detail';
import BusinessValue from './BusinessValue.vue';
const props=defineProps<{row:Row}>();
const product=computed(()=>objectValue(props.row.product_snapshot??props.row.productSnapshot) as Row);
const benefits=computed(()=>orderBenefits(product.value));
const applications=computed(()=>Array.isArray(props.row.refund_applications)?props.row.refund_applications as Row[]:[]);
const refunds=computed(()=>Array.isArray(props.row.refunds)?props.row.refunds as Row[]:[]);
const state=computed(()=>String(props.row.status));
const stateText=computed(()=>({CREATED:'待支付',PAYING:'支付中',PAID:'已支付 · 权益待到账',CREDITED:'已支付 · 权益已到账',CREDIT_FAILED:'已支付 · 权益到账失败',CLOSED:'已关闭',REFUNDING:'退款中',REFUNDED:'已退款'}[state.value]??statusLabel(state.value)));
const site=computed(()=>String(props.row.site_id??props.row.siteId??''));
const value=(key:string)=>props.row[key]??props.row[key.replace(/_([a-z])/g,(_,c:string)=>c.toUpperCase())];
function date(raw:unknown,empty='未记录'){return raw?displayValue(raw,'created_at'):empty;}
async function copy(raw:unknown){try{await navigator.clipboard.writeText(String(raw));ElMessage.success('已复制');}catch{ElMessage.error('复制失败，请选中编号手动复制');}}
</script>
<template>
<div class="order-detail">
 <header class="order-summary">
  <div><div class="order-number"><span class="muted">平台订单号</span><strong>{{value('order_no')}}</strong><el-button link type="primary" @click="copy(value('order_no'))">复制</el-button></div><el-tag :type="state==='CREDITED'?'success':state==='CREDIT_FAILED'?'danger':'info'">{{stateText}}</el-tag></div>
  <div class="order-amount"><span>订单金额</span><strong>{{displayValue(value('amount_fen'),'amount_fen')}}</strong></div>
 </header>
 <el-alert v-if="state==='CREDIT_FAILED'||state==='PAID'" :title="state==='CREDIT_FAILED'?'支付已确认，权益到账失败，请查询并同步支付结果。':'支付已确认，权益尚未到账，可查询并同步支付结果。'" type="warning" :closable="false" show-icon/>
 <section><h3>订单信息 <el-button v-if="can('report.read',site)" link type="primary" @click="navigateTo('/finance-workbench',{tab:'behavior',siteId:site,orderNo:String(value('order_no'))})">查看相关事件</el-button></h3><dl class="order-grid">
  <div><dt>用户昵称</dt><dd>{{row.nickname??row.person_name??row.person_nickname??'未记录'}} <el-button v-if="userId(row)&&can('person.read',site)" link type="primary" @click="navigateTo('/people/'+encodeURIComponent(userId(row))+'/detail')">查看用户与资产</el-button></dd></div>
  <div><dt>用户ID</dt><dd>{{row.public_id??row.publicId??row.person_public_id??'未记录'}}</dd></div>
  <div><dt>所属站点</dt><dd><span v-if="row.site_name">{{row.site_name}}</span><BusinessValue v-else :value="value('site_id')" field="site_id"/></dd></div>
  <div><dt>购买商品</dt><dd>{{product.title||'商品名称未记录'}}</dd></div>
  <div><dt>下单时间</dt><dd>{{date(value('created_at'))}}</dd></div>
  <div class="wide"><dt>购买权益</dt><dd>{{benefits}}<small>按下单时商品内容发放</small></dd></div>
  <div v-if="['CREATED','PAYING'].includes(state)"><dt>支付截止时间</dt><dd>{{date(value('expires_at'))}}</dd></div>
 </dl></section>
 <section><h3>支付与权益</h3><dl class="order-grid">
  <div><dt>支付方式</dt><dd><BusinessValue v-if="value('pay_method')" :value="value('pay_method')" field="pay_method"/><span v-else>未记录</span></dd></div>
  <div><dt>收款商户</dt><dd><span v-if="row.merchant_name">{{row.merchant_name}}</span><BusinessValue v-else :value="value('merchant_id')" field="merchant_id"/></dd></div>
  <div><dt>支付时间</dt><dd>{{date(value('paid_at'),['CREATED','PAYING','CLOSED'].includes(state)?'尚未支付':'未记录')}}</dd></div>
  <div><dt>权益到账时间</dt><dd>{{date(value('credited_at'),state==='CLOSED'?'不适用':['CREDITED','REFUNDING','REFUNDED'].includes(state)?'未记录':'尚未到账')}}</dd></div>
  <div class="wide"><dt>支付渠道交易号</dt><dd>{{value('channel_trade_no')||(['CREATED','PAYING','CLOSED'].includes(state)?'尚未产生':'未记录')}}<el-button v-if="value('channel_trade_no')" link type="primary" @click="copy(value('channel_trade_no'))">复制</el-button></dd></div>
 </dl><p v-if="canCheckPayment(row)&&can('order.check',site)" class="order-hint">查询并同步支付结果：已支付订单将尝试补发权益，超时未支付订单将尝试关闭。</p></section>
 <section v-if="applications.length||refunds.length||['REFUNDING','REFUNDED'].includes(state)"><h3>退款记录</h3>
  <dl v-for="(item,index) in applications" :key="'application'+index" class="order-grid refund-record">
   <div><dt>申请时间</dt><dd>{{date(item.created_at)}}</dd></div><div><dt>审批状态</dt><dd>{{statusLabel(item.status)}}</dd></div>
   <div><dt>申请退款金额</dt><dd>{{displayValue(value('amount_fen'),'amount_fen')}}（整单退款）</dd></div><div><dt>执行状态</dt><dd>{{statusLabel(item.execution_status,'execution_status')}}</dd></div>
   <div class="wide"><dt>申请原因</dt><dd>{{item.reason}}</dd></div>
   <div v-if="item.decided_at"><dt>审批时间</dt><dd>{{date(item.decided_at)}}</dd></div><div v-if="item.decision_reason"><dt>审批说明</dt><dd>{{item.decision_reason}}</dd></div>
   <div v-if="item.execution_error" class="wide"><dt>执行异常</dt><dd class="order-error">{{item.execution_error}}</dd></div>
  </dl>
  <dl v-for="(item,index) in refunds" :key="'refund'+index" class="order-grid refund-record">
   <div><dt>退款结果</dt><dd>{{({pending:'退款处理中',completed:'退款成功',failed:'退款失败'} as Record<string,string>)[String(item.status)]||statusLabel(item.status)}}</dd></div><div><dt>退款金额</dt><dd>{{displayValue(value('amount_fen'),'amount_fen')}}（整单退款）</dd></div>
   <div><dt>退款发起时间</dt><dd>{{date(item.created_at)}}</dd></div><div><dt>退款完成时间</dt><dd>{{date(item.completed_at,item.status==='completed'?'未记录':'尚未完成')}}</dd></div>
   <div class="wide"><dt>退款原因</dt><dd>{{item.reason}}</dd></div><div v-if="item.provider_refund_no" class="wide"><dt>渠道退款单号</dt><dd>{{item.provider_refund_no}}</dd></div>
  </dl><p v-if="!applications.length&&!refunds.length" class="muted">退款记录暂未提供</p>
 </section>
 <section><h3>其他信息</h3><dl class="order-grid"><div><dt>所属代理商</dt><dd><span v-if="row.agent_name">{{row.agent_name}}</span><BusinessValue v-else :value="value('agent_id')" field="agent_id"/></dd></div><div><dt>设备平台</dt><dd>{{({android:'Android',ios:'iOS'} as Record<string,string>)[String(row.platform)]||row.platform||'未记录'}}</dd></div></dl></section>
</div>
</template>
<style scoped>
.order-summary{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:32px;padding:0}.order-number{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px;overflow-wrap:anywhere}.order-amount{display:flex;flex-direction:column;gap:6px;flex-shrink:0;color:var(--el-text-color-secondary)}.order-amount strong{font-size:26px;color:var(--el-text-color-primary)}section{margin-top:32px}h3{font-size:16px;margin:0 0 16px}.order-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:32px;row-gap:0;margin:0}.order-grid>div{display:grid;grid-template-columns:112px minmax(0,1fr);align-items:baseline;gap:12px;padding:10px 0;border-bottom:0}dt{font-size:13px;color:var(--el-text-color-secondary)}dd{margin:0;font-size:14px;overflow-wrap:anywhere;white-space:pre-wrap}.wide{grid-column:1/-1}small{font-size:12px;color:var(--el-text-color-secondary);margin-left:14px}.order-hint{font-size:12px;color:var(--el-text-color-secondary);margin:12px 0 0}.refund-record+.refund-record{margin-top:16px}.order-error{color:var(--el-color-danger)}.el-alert{margin-top:16px}@media(max-width:760px){.order-grid{grid-template-columns:1fr}.order-summary{grid-template-columns:1fr;gap:12px}.order-amount{padding-left:0;flex-direction:row;align-items:center}.order-grid>div{grid-template-columns:105px minmax(0,1fr);gap:8px}small{display:block;margin:4px 0 0}}

.order-grid>div:nth-child(n+3){border-top:1px solid var(--el-border-color-extra-light)}
@media(max-width:760px){.order-grid>div:nth-child(n+2){border-top:1px solid var(--el-border-color-extra-light)}}
</style>
