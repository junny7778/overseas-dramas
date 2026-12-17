<script setup lang="ts">
import {computed,ref,watch} from 'vue';
import {ElMessage} from 'element-plus';
import type {Row} from '../api';
import {can} from '../services/authorization';
import {navigateTo} from '../services/navigation';
import {displayValue,statusLabel} from '../services/presentation';
import {operationValue} from '../services/admin-operations';
import BusinessValue from './BusinessValue.vue';
import PersonCompensations from '../PersonCompensations.vue';
const props=defineProps<{row:Row;sites:Row[];agents:Row[]}>();
const emit=defineEmits<{refreshed:[row:Row];adjust:[];qualification:[]}>();
const active=ref('orders');
const id=computed(()=>String(props.row.personId||props.row.id));
watch(id,()=>{active.value='orders';});
const anchors=computed(()=>list('anchors'));
function list(key:string):Row[]{return Array.isArray(props.row[key])?props.row[key] as Row[]:[];}
function text(value:unknown){return value==null||value===''?'未记录':String(value);}
function date(value:unknown){return value?displayValue(value,'created_at'):'未记录';}
function all(resource:string){navigateTo('/'+resource,{personId:id.value});}
function enabled(permission:string){return (!props.row.status||props.row.status==='active')&&anchors.value.some(a=>can(permission,String(a.siteId)));}
const agent=computed(()=>{const aid=props.row.agentId??props.row.agent_id??anchors.value[0]?.agentId;return props.row.agent_name??props.agents.find(a=>String(a.id)===String(aid))?.name??'未记录';});
const member=computed(()=>!props.row.memberUntil?'未开通':new Date(String(props.row.memberUntil)).getTime()>Date.now()?'有效':'已过期');
async function copy(){try{await navigator.clipboard.writeText(String(props.row.publicId??props.row.public_id));ElMessage.success('用户ID已复制');}catch{ElMessage.error('复制失败，请手动复制');}}
type Column={key:string;label:string;width?:number};
type Section={key:string;label:string;permission:string;resource?:string;columns:Column[]};
const sections:Section[]=[
 {key:'orders',label:'订单记录',permission:'order.read',resource:'orders',columns:[{key:'order_no',label:'平台订单号',width:240},{key:'product',label:'购买商品',width:160},{key:'amount_fen',label:'金额'},{key:'status',label:'状态'},{key:'created_at',label:'下单时间',width:180}]},
 {key:'tickets',label:'客服工单',permission:'ticket.read',resource:'tickets',columns:[{key:'ticket_no',label:'工单号',width:200},{key:'type',label:'问题类型'},{key:'status',label:'状态'},{key:'created_at',label:'创建时间',width:180}]},
 {key:'entitlements',label:'观看权益',permission:'assets',columns:[{key:'drama_id',label:'短剧'},{key:'episode_id',label:'剧集'},{key:'source',label:'获得来源'},{key:'created_at',label:'获得时间',width:180}]},
 {key:'qualification',label:'观看资格',permission:'assets',columns:[{key:'source_site_id',label:'归属站点'},{key:'status',label:'资格状态'},{key:'expires_at',label:'有效期',width:180}]},
 {key:'anchors',label:'关联站点',permission:'person.read',columns:[{key:'siteId',label:'站点名称'},{key:'createdAt',label:'关联时间',width:180}]},
 {key:'entryLogs',label:'访问记录',permission:'report.read',resource:'entry-logs',columns:[{key:'at',label:'发生时间',width:180},{key:'site_id',label:'站点'},{key:'channel_id',label:'渠道'},{key:'face',label:'展示页面'},{key:'reason',label:'进入原因',width:180}]}
];
function readable(section:Section){return section.permission==='assets'?props.row.assetsVisible!==false:anchors.value.some(a=>can(section.permission,String(a.siteId)));}
function viewRecord(section:Section,row:Row){navigateTo(`/${section.resource}/${encodeURIComponent(String(row.id||row.order_no))}/detail`);}
</script>
<template><div class="person-detail">
<section class="person-overview"><h3>用户概况 <el-button v-if="can('report.read')" link type="primary" @click="navigateTo('/finance-workbench',{tab:'behavior',personId:id})">查看相关事件</el-button></h3><dl class="person-grid"><div><dt>用户昵称</dt><dd>{{text(row.nickname)}}</dd></div><div><dt>用户ID</dt><dd>{{text(row.publicId??row.public_id)}} <el-button v-if="row.publicId??row.public_id" link type="primary" @click="copy">复制</el-button></dd></div><div><dt>所属代理商</dt><dd>{{agent}}</dd></div><div><dt>用户状态</dt><dd>{{row.status?statusLabel(row.status,'status','people'):'未记录'}}</dd></div><div><dt>注册时间</dt><dd>{{date(row.createdAt??row.created_at)}}</dd></div></dl></section>
<section class="person-assets"><div class="section-heading"><h3>账户资产</h3><div class="asset-actions"><el-button v-if="can('finance.read')" @click="all('ledger')">查看钱包流水</el-button><div id="person-grant-actions"/></div></div><p class="muted">账户资产在同一代理商旗下站点通用；业务归属站点用于授权和审计。</p><el-alert v-if="row.assetsVisible===false" title="无权查看账户资产，未展示的余额不代表为零。" type="info" :closable="false"/><div v-else class="asset-grid"><div><span>K币余额</span><strong>{{text(row.balance)}}<small v-if="row.balance!=null"> K币</small></strong><p>其中赠送 {{text(row.bonusBalance)}} K币</p></div><div><span>会员状态</span><strong>{{member}}</strong><p>{{row.memberUntil?'到期时间：'+date(row.memberUntil):'尚未开通会员'}}</p></div><div><span>钱包状态</span><strong>{{row.frozen==null?'未记录':row.frozen?'已冻结':'正常'}}</strong><p v-if="Number(row.debt)>0">待处理欠币：{{row.debt}} K币</p><p v-else>{{row.debt==null?'欠币情况未记录':'无待处理欠币'}}</p></div></div><el-alert v-if="row.assetsVisible!==false&&(row.frozen||Number(row.debt)>0)" title="账户存在冻结或欠币，请先核查钱包流水及相关业务记录。" type="warning" :closable="false"/></section>
<section class="person-records"><h3>业务记录</h3><el-tabs v-model="active"><el-tab-pane label="订单记录" name="orders"/><el-tab-pane label="补偿记录" name="compensations"><PersonCompensations :person="row" :sites="sites" actions-target="#person-grant-actions" @refreshed="emit('refreshed',$event)"><template #actions><el-dropdown><el-button>更多操作 ▾</el-button><template #dropdown><el-dropdown-menu><el-dropdown-item :disabled="!enabled('person.adjust.request')" @click="emit('adjust')">余额纠错（仅扣减）</el-dropdown-item><el-dropdown-item :disabled="!enabled('person.qualification.write')" @click="emit('qualification')">资格变更</el-dropdown-item></el-dropdown-menu></template></el-dropdown></template></PersonCompensations></el-tab-pane><el-tab-pane v-for="section in sections.slice(1)" :key="section.key" :label="section.label" :name="section.key"/></el-tabs>
<template v-for="section in sections" :key="section.key"><div v-if="active===section.key" class="record-panel"><div class="record-heading"><p class="muted">{{section.key==='anchors'?'仅展示当前账号有权查看的关联站点。':'展示当前权限范围内的记录；订单、工单、观看权益和访问记录仅展示最近记录。'}}</p><el-button link type="primary" v-if="section.resource&&can(section.permission)" @click="all(section.resource)">{{section.key==='orders'?'查看全部订单':section.key==='tickets'?'查看全部工单':'查看全部访问记录'}}</el-button></div><el-empty v-if="!readable(section)" :description="section.permission==='assets'?'无权查看'+section.label:'暂无可查看的授权站点，无法展示'+section.label"/><el-table v-else :data="list(section.key)"><el-table-column v-for="column in section.columns" :key="column.key" :label="column.label" :min-width="column.width||140"><template #default="{row:entry}"><span v-if="column.key==='order_no'" class="nowrap">{{text(entry.order_no??entry.orderNo)}}</span><span v-else-if="column.key==='expires_at'&&entry.expires_at===null">长期有效</span><BusinessValue v-else :value="operationValue(entry,column.key)" :field="column.key" :resource="section.resource"/></template></el-table-column><el-table-column v-if="['orders','tickets'].includes(section.key)" label="操作" width="90"><template #default="{row:entry}"><el-button link type="primary" @click="viewRecord(section,entry)">详情</el-button></template></el-table-column><el-table-column v-if="section.key==='anchors'" label="技术信息" min-width="180"><template #default="{row:entry}"><details><summary>查看脱敏身份</summary><p>AppID：{{text(entry.appId)}}</p><p>OpenID：{{text(entry.openid)}}</p><p>UnionID：{{text(entry.unionid)}}</p></details></template></el-table-column><template #empty><el-empty :description="'暂无'+section.label"/></template></el-table></div></template></section></div></template>
<style scoped>
.person-detail{min-width:0}.person-detail h3{font-size:16px;margin:0 0 16px}.person-detail section+section{margin-top:32px;padding-top:0}.person-grid{display:grid;grid-template-columns:1fr 1fr;column-gap:32px;margin:0}.person-grid>div{display:grid;grid-template-columns:110px minmax(0,1fr);align-items:center;min-height:44px;border-bottom:0;gap:14px}.person-grid dt,.asset-grid>div>span,.muted{color:#8a8f99;font-size:13px}.person-grid dd{margin:0;overflow-wrap:anywhere}.section-heading,.record-heading{display:flex;justify-content:space-between;gap:16px;align-items:center}.asset-actions{display:flex;gap:10px;flex-wrap:wrap;align-items:center}.section-heading h3{margin:0}.muted{line-height:1.7}.asset-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:24px;padding:20px 0}.asset-grid strong{display:block;font-size:26px;margin-top:10px}.asset-grid small{font-size:14px;font-weight:400}.asset-grid p{font-size:13px;color:#8a8f99}.nowrap{white-space:nowrap}.record-panel{min-width:0}details p{overflow-wrap:anywhere}summary{cursor:pointer;color:var(--el-color-primary)}@media(max-width:800px){.person-grid{grid-template-columns:1fr}.section-heading{align-items:flex-start;flex-direction:column}.asset-grid{grid-template-columns:1fr;gap:8px}.record-heading{align-items:flex-start;flex-wrap:wrap}.person-grid>div{grid-template-columns:90px minmax(0,1fr)}}

.person-grid>div:nth-child(n+3){border-top:1px solid #f0f2f6}
@media(max-width:800px){.person-grid>div:nth-child(n+2){border-top:1px solid #f0f2f6}}
</style>
