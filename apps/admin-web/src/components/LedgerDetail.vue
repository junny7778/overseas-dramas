<script setup lang="ts">
import {computed} from 'vue';
import {ElMessage} from 'element-plus';
import type {Row} from '../api';
import {can} from '../services/authorization';
import {navigateTo} from '../services/navigation';
import {operationValue,userId} from '../services/admin-operations';
import {displayValue,statusLabel} from '../services/presentation';
import BusinessValue from './BusinessValue.vue';
import LedgerBusinessDetail from './LedgerBusinessDetail.vue';
const props=defineProps<{row:Row}>();
const delta=computed(()=>props.row.delta==null?null:Number(props.row.delta));
const change=computed(()=>delta.value===null?'未记录':`${delta.value>0?'+':''}${delta.value.toLocaleString('zh-CN')} K币`);
const direction=computed(()=>delta.value===null?'未记录':delta.value>0?'收入':delta.value<0?'支出':'无变动');
const after=computed(()=>props.row.balance_after==null?null:Number(props.row.balance_after));
const before=computed(()=>after.value===null||delta.value===null?null:after.value-delta.value);
const coins=(value:number|null)=>value===null?'未记录':`${value.toLocaleString('zh-CN')} K币`;
async function copy(){try{await navigator.clipboard.writeText(String(props.row.id));ElMessage.success('已复制');}catch{ElMessage.error('复制失败，请手动复制流水编号');}}
</script>
<template><div class="ledger-detail">
<header class="ledger-summary"><div><div class="ledger-number"><span>流水编号</span><strong>{{row.id}}</strong><el-button link type="primary" @click="copy">复制</el-button></div><el-tag :type="delta!==null&&delta>0?'success':'info'">{{direction}}</el-tag></div><div class="ledger-change"><span>本笔变动</span><strong :class="{'income':delta!==null&&delta>0,'expense':delta!==null&&delta<0}">{{change}}</strong></div></header>
<section><h3>流水信息</h3><dl class="ledger-grid">
<div><dt>用户昵称</dt><dd>{{operationValue(row,'person_name')}} <el-button v-if="userId(row)&&can('person.read',String(row.site_id))" link type="primary" @click="navigateTo('/people/'+encodeURIComponent(userId(row))+'/detail')">查看用户与资产</el-button></dd></div>
<div><dt>用户ID</dt><dd>{{operationValue(row,'person_public_id')}}</dd></div>
<div><dt>所属站点</dt><dd><BusinessValue :value="row.site_id" field="site_id"/></dd></div>
<div><dt>发生时间</dt><dd>{{row.created_at?displayValue(row.created_at,'created_at'):'未记录'}}</dd></div>
<div><dt>业务类型</dt><dd>{{row.type==='refund_restore'?'退款失败恢复':statusLabel(row.ref_type,'ref_type')}}</dd></div>
<div><dt>所属代理商</dt><dd><BusinessValue :value="row.agent_id" field="agent_id"/></dd></div>
</dl></section>
<section><h3>余额变化</h3><div class="balance-flow"><div><span>变动前余额</span><strong>{{coins(before)}}</strong></div><div><span>本笔变动</span><strong :class="{'income':delta!==null&&delta>0,'expense':delta!==null&&delta<0}">{{change}}</strong></div><div><span>变动后余额</span><strong>{{coins(after)}}</strong></div></div><p class="ledger-note">以上为这笔流水发生时的余额，不代表用户当前余额。</p></section>
<LedgerBusinessDetail :row="row"/>
</div></template>
<style scoped>
.ledger-summary,.ledger-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 32px}.ledger-summary{padding-bottom:0}.ledger-number{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px;overflow-wrap:anywhere}.ledger-change{display:flex;flex-direction:column;gap:6px}.ledger-change>span,.ledger-number>span,dt,.balance-flow span,.ledger-note{color:var(--el-text-color-secondary);font-size:13px}.ledger-change strong{font-size:26px}section{margin-top:32px}h3{font-size:16px;margin:0 0 16px}.ledger-grid{margin:0}.ledger-grid>div{display:grid;grid-template-columns:112px minmax(0,1fr);gap:12px;padding:10px 0;align-items:baseline;border-bottom:0}dd{margin:0;overflow-wrap:anywhere;font-size:14px}.balance-flow{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px;padding:18px;background:var(--el-fill-color-light);border-radius:8px}.balance-flow>div{display:flex;flex-direction:column;gap:8px}.balance-flow strong{font-size:20px;overflow-wrap:anywhere}.income{color:var(--el-color-success)}.expense{color:var(--el-color-danger)}.ledger-note{margin:10px 0 0}@media(max-width:760px){.ledger-summary,.ledger-grid{grid-template-columns:1fr}.ledger-summary{gap:16px}.ledger-grid>div{grid-template-columns:105px minmax(0,1fr)}.balance-flow{grid-template-columns:1fr;gap:16px}.balance-flow>div{flex-direction:row;justify-content:space-between;align-items:center}.balance-flow strong{font-size:16px}}

.ledger-grid>div:nth-child(n+3){border-top:1px solid var(--el-border-color-extra-light)}
@media(max-width:760px){.ledger-grid>div:nth-child(n+2){border-top:1px solid var(--el-border-color-extra-light)}}
</style>
