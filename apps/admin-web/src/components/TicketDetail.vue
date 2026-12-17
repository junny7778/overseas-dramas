<script setup lang="ts">
import {computed,onUnmounted,reactive,ref,watch} from 'vue';
import {ApiError} from '@drama/contracts';
import {ElMessage,ElMessageBox} from 'element-plus';
import {request,ListSchema,RowSchema,type Row} from '../api';
import {can} from '../services/authorization';
import {beforeNavigate,navigateTo} from '../services/navigation';
import {displayValue,humanError,statusLabel} from '../services/presentation';
import BusinessValue from './BusinessValue.vue';
const props=defineProps<{row:Row;actionsTarget?:string}>();
const emit=defineEmits<{refresh:[]}>();
const site=computed(()=>String(props.row.site_id??''));
const allowed=(permission:string)=>can(permission,site.value);
const editable=computed(()=>allowed('ticket.write'));
const messages=computed(()=>Array.isArray(props.row.messages)?props.row.messages as Row[]:[]);
const business=computed(()=>Array.isArray(props.row.business)?props.row.business as Row[]:[]);
const reply=ref(''),replyState=ref('processing'),replyVersion=ref(Number(props.row.version)),sending=ref(false),stale=ref(false),replyError=ref('');
let replyAttempt:{content:string;requestId:string;version:number}|null=null;
let applicationAttempt:{content:string;requestId:string}|null=null;
const orderCursor=ref<string|null>(null);
const RefundOrdersSchema=ListSchema.extend({linkedOrder:RowSchema.nullable().optional()});
const modal=ref<'refund'|'compensation'|''>(''),orders=ref<Row[]>([]),ordersLoading=ref(false),actionError=ref(''),submitting=ref(false);
const form=reactive({kind:'coin',quantity:1,reason:'',orderId:'',requestId:''});
const selectedOrder=computed(()=>orders.value.find(order=>String(order.id)===form.orderId));
const canGrant=computed(()=>allowed('person.coin-grant.request')||allowed('person.member-grant.request'));
const dirty=computed(()=>Boolean(reply.value.trim()||modal.value&&form.reason.trim()));
const removeGuard=beforeNavigate(async()=>{if(dirty.value&&!sending.value&&!submitting.value)await ElMessageBox.confirm('回复或申请尚未提交，确定离开？','尚未提交',{confirmButtonText:'离开',cancelButtonText:'继续编辑'});});
const protectUnload=(event:BeforeUnloadEvent)=>{if(dirty.value){event.preventDefault();event.returnValue='';}};
window.addEventListener('beforeunload',protectUnload);
onUnmounted(()=>{removeGuard();window.removeEventListener('beforeunload',protectUnload);});
watch(()=>props.row.id,()=>{replyAttempt=null;applicationAttempt=null;reply.value='';replyState.value='processing';replyVersion.value=Number(props.row.version);stale.value=false;replyError.value='';modal.value='';});
watch(()=>props.row.version,value=>{replyVersion.value=Number(value);if(stale.value)replyAttempt=null;stale.value=false;});
function images(value:unknown):string[]{return Array.isArray(value)?value.filter((item):item is string=>typeof item==='string'):[];}
function date(value:unknown){return displayValue(value,'created_at');}
function result(record:Row){if(record.status==='pending')return '待审批';if(record.status==='rejected')return '已驳回';if(record.status==='cancelled')return '已取消';if(record.executionStatus==='completed')return record.kind==='refund'?'退款成功':'补偿已发放';if(['blocked','failed'].includes(String(record.executionStatus)))return '执行未完成';return record.kind==='refund'?'退款处理中':'补偿处理中';}
async function sendReply(){
 if(sending.value||stale.value)return;
 if(!reply.value.trim()){replyError.value='请填写给用户的回复';return;}
 const content=JSON.stringify({reply:reply.value.trim(),status:replyState.value});if(!replyAttempt||replyAttempt.content!==content)replyAttempt={content,requestId:crypto.randomUUID(),version:replyVersion.value};
 sending.value=true;replyError.value='';
 try{await request('PATCH',`/tickets/${props.row.id}`,RowSchema,{version:replyAttempt.version,reply:reply.value.trim(),status:replyState.value,requestId:replyAttempt.requestId});reply.value='';replyState.value='processing';replyAttempt=null;ElMessage.success('回复已发送，用户可在“我的反馈”查看');emit('refresh');}
 catch(error){if(error instanceof ApiError&&error.status===409&&['TICKET_CHANGED','VERSION_CONFLICT','TICKET_VERSION_CONFLICT'].includes(error.code)){stale.value=true;replyError.value='工单有新的内容，请刷新并核对后再发送。已保留你的回复。';}else replyError.value=humanError(error);}
 finally{sending.value=false;}
}
async function begin(kind:'refund'|'compensation'){
 modal.value=kind;applicationAttempt=null;actionError.value='';form.reason='';form.quantity=1;form.orderId='';form.requestId=crypto.randomUUID();form.kind=allowed('person.coin-grant.request')?'coin':'member';
 if(kind!=='refund')return;
 orders.value=[];orderCursor.value=null;await loadOrders();
}
async function loadOrders(more=false){
 if(ordersLoading.value)return;
 ordersLoading.value=true;actionError.value='';
 try{const response=await request('GET',`/tickets/${props.row.id}/refundable-orders`+(more&&orderCursor.value?'?cursor='+encodeURIComponent(orderCursor.value):''),RefundOrdersSchema);
 const incoming=[...(more?orders.value:[]),...(response.linkedOrder?[response.linkedOrder]:[]),...response.items];orders.value=[...new Map(incoming.map(order=>[String(order.id),order])).values()];orderCursor.value=response.nextCursor??null;
 if(!more){const linked=orders.value.find(order=>order.orderNo===props.row.order_no);form.orderId=linked?String(linked.id):orders.value.length===1?String(orders.value[0]!.id):'';}
 }catch(error){actionError.value=humanError(error);}finally{ordersLoading.value=false;}
}

async function submitApplication(){
 if(submitting.value)return;
 if(!form.reason.trim()){actionError.value='请填写申请原因';return;}
 if(modal.value==='refund'&&!selectedOrder.value){actionError.value='请选择需要退款的订单';return;}
 if(modal.value==='compensation'&&(!Number.isSafeInteger(form.quantity)||form.quantity<=0||form.quantity>(form.kind==='coin'?1000000:3650))){actionError.value='请填写有效的正整数数量';return;}
 const content=JSON.stringify({mode:modal.value,kind:form.kind,quantity:form.quantity,orderId:form.orderId,reason:form.reason.trim()});if(!applicationAttempt||applicationAttempt.content!==content)applicationAttempt={content,requestId:crypto.randomUUID()};form.requestId=applicationAttempt.requestId;
 submitting.value=true;actionError.value='';
 try{const path=modal.value==='refund'?`/orders/${form.orderId}/refund-request`:`/people/${props.row.person_id}/${form.kind}-grant-request`;await request('POST',path,RowSchema,{ticketId:String(props.row.id),requestId:form.requestId,reason:form.reason.trim(),...(modal.value==='compensation'?{siteId:site.value,[form.kind==='coin'?'amount':'days']:form.quantity}:{})});modal.value='';form.reason='';ElMessage.success('申请已提交，审批及执行结果将在本工单中更新');emit('refresh');}
 catch(error){actionError.value=humanError(error);}
 finally{submitting.value=false;}
}
</script>
<template><div class="ticket-detail">
<Teleport defer :to="actionsTarget||'body'" :disabled="!actionsTarget"><div v-if="editable" class="ticket-actions"><el-button v-if="allowed('order.refund.request')" @click="begin('refund')">申请退款</el-button><el-button v-if="canGrant" @click="begin('compensation')">申请补偿</el-button></div></Teleport>
<section><div class="ticket-heading"><h3>反馈信息</h3><el-tag :type="['resolved','closed'].includes(String(row.status))?'success':'info'">{{statusLabel(row.status,'status','tickets')}}</el-tag></div><dl class="ticket-grid">
<div><dt>工单号</dt><dd>{{row.ticket_no}}</dd></div><div><dt>问题类型</dt><dd>{{statusLabel(row.type,'type','tickets')}}</dd></div>
<div><dt>用户ID</dt><dd><el-button v-if="allowed('person.read')" link type="primary" @click="navigateTo('/people/'+row.person_id+'/detail')">{{row.person_public_id||'查看用户'}}</el-button><span v-else>{{row.person_public_id||'—'}}</span></dd></div><div><dt>所属站点</dt><dd><BusinessValue :value="row.site_id" field="site_id"/></dd></div>
<div><dt>联系方式</dt><dd>{{row.contact||'未填写'}}</dd></div><div><dt>提交时间</dt><dd>{{date(row.created_at)}}</dd></div>
<div v-if="row.order_no"><dt>关联订单</dt><dd>{{row.order_no}}</dd></div><div v-if="row.drama_id"><dt>关联短剧</dt><dd><BusinessValue :value="row.drama_id" field="drama_id"/></dd></div><div v-if="row.episode_id"><dt>关联剧集</dt><dd><BusinessValue :value="row.episode_id" field="episode_id"/></dd></div>
</dl></section>
<section><div class="ticket-heading"><h3>沟通记录</h3><el-button link type="primary" @click="emit('refresh')">刷新记录</el-button></div>
<div class="ticket-conversation"><article class="ticket-message"><div class="message-heading"><strong>{{String(row.source_key||'').startsWith('playback:')?'历史系统记录':'用户反馈'}}</strong><time>{{date(row.created_at)}}</time></div><p>{{row.description}}</p><div v-if="images(row.image_urls).length" class="message-images"><el-image v-for="(url,index) in images(row.image_urls)" :key="url" :src="url" :preview-src-list="images(row.image_urls)" :initial-index="index" preview-teleported fit="cover"/></div></article>
<article v-for="message in messages" :key="String(message.id)" class="ticket-message" :class="{'is-support':message.author==='support'}"><div class="message-heading"><strong>{{message.author==='support'?'客服回复':'用户反馈'}}<span v-if="message.author==='support'&&message.actorName" class="message-actor">{{message.actorName}}</span></strong><time>{{date(message.createdAt)}}</time></div><p v-if="message.text">{{message.text}}</p><div v-if="images(message.imageUrls).length" class="message-images"><el-image v-for="(url,index) in images(message.imageUrls)" :key="url" :src="url" :preview-src-list="images(message.imageUrls)" :initial-index="index" preview-teleported fit="cover"/></div></article></div>
<div v-if="editable" class="ticket-composer"><h4>回复与处理</h4><el-alert v-if="replyError" :title="replyError" :type="stale?'warning':'error'" :closable="false"/><el-button v-if="stale" link type="primary" @click="emit('refresh')">刷新工单，保留回复</el-button><el-input v-model="reply" aria-label="回复内容" type="textarea" :rows="4" :maxlength="5000" show-word-limit placeholder="回复用户的问题，或说明需要补充的信息" :disabled="sending"/><div class="composer-footer"><el-radio-group v-model="replyState" :disabled="sending"><el-radio value="processing">继续处理</el-radio><el-radio value="waiting">需要用户补充</el-radio><el-radio value="resolved">标记已解决</el-radio></el-radio-group><el-button type="primary" :loading="sending" :disabled="stale" @click="sendReply">发送回复</el-button></div></div></section>
<section><div class="ticket-heading"><h3>业务处理记录</h3></div><p v-if="!business.length" class="ticket-empty">暂无退款或补偿申请</p><div v-else class="ticket-business"><article v-for="record in business" :key="String(record.id)" class="business-record"><div><strong>{{record.summary}}</strong><p>{{result(record)}}<span v-if="record.updatedAt"> · {{date(record.updatedAt)}}</span></p><p v-if="record.status==='rejected'&&record.decisionReason" class="business-reason">驳回原因：{{record.decisionReason}}</p></div><el-button v-if="allowed('approval.read')" link type="primary" @click="navigateTo('/approvals/'+record.id+'/detail')">查看审批</el-button></article></div></section>
<el-dialog append-to-body :model-value="!!modal" :title="modal==='refund'?'申请整单退款':'申请补偿'" width="min(560px,94vw)" :close-on-click-modal="false" :show-close="!submitting" :close-on-press-escape="!submitting" @update:model-value="(value:boolean)=>{if(!value)modal='';}">
<p class="application-context">用户ID {{row.person_public_id||'—'}} · 工单 {{row.ticket_no}}</p><el-alert v-if="actionError" :title="actionError" type="error" :closable="false"/>
<el-form label-position="top" :disabled="submitting" @submit.prevent="submitApplication">
<template v-if="modal==='refund'"><el-form-item label="退款订单" required><el-select v-model="form.orderId" :loading="ordersLoading" placeholder="选择该用户的可退款订单" style="width:100%"><el-option v-for="order in orders" :key="String(order.id)" :value="String(order.id)" :label="String(order.orderNo)+' · '+String(order.product)+' · ¥'+(Number(order.amountFen)/100).toFixed(2)"/></el-select></el-form-item><el-button v-if="orderCursor" link type="primary" :loading="ordersLoading" @click="loadOrders(true)">加载更早订单</el-button><el-button v-else-if="actionError&&!orders.length" link type="primary" :loading="ordersLoading" @click="loadOrders()">重新加载订单</el-button><p v-if="!ordersLoading&&!orders.length&&!actionError" class="ticket-empty">该用户在本站暂无可申请退款的订单。</p><p v-if="selectedOrder" class="refund-total">整单退款金额 <strong>¥{{(Number(selectedOrder.amountFen)/100).toFixed(2)}}</strong></p><p class="application-note">审批通过后回收订单权益并发起退款，请以实际退款结果为准。</p></template>
<template v-else><el-form-item label="补偿类型"><el-radio-group v-model="form.kind" @change="form.quantity=1"><el-radio v-if="allowed('person.coin-grant.request')" value="coin">K币补偿</el-radio><el-radio v-if="allowed('person.member-grant.request')" value="member">会员补偿</el-radio></el-radio-group></el-form-item><el-form-item :label="form.kind==='coin'?'补偿数量（K币）':'补偿天数'" required><el-input-number v-model="form.quantity" :min="1" :max="form.kind==='coin'?1000000:3650" :precision="0"/></el-form-item></template>
<el-form-item label="申请原因" required><el-input v-model="form.reason" type="textarea" :rows="4" :maxlength="2000" show-word-limit placeholder="说明本次退款或补偿的原因，供审批人核对"/></el-form-item><p class="application-note">需另一位审批人通过后执行，结果会记录在本工单中。</p></el-form><template #footer><el-button :disabled="submitting" @click="modal=''">取消</el-button><el-button type="primary" :loading="submitting" :disabled="modal==='refund'&&(ordersLoading||!selectedOrder)" @click="submitApplication">提交申请</el-button></template></el-dialog>
</div></template>
<style scoped>
.ticket-detail{display:flex;flex-direction:column;gap:32px;min-width:0}.ticket-detail>section+section{border-top:1px solid #ebeef5;padding-top:28px}.ticket-heading{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:20px}.ticket-heading h3{font-size:16px;margin:0}.ticket-actions{display:flex;gap:12px;flex-wrap:wrap}.ticket-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px 40px;margin:0}.ticket-grid>div{display:flex;gap:16px;align-items:baseline;min-width:0;font-size:14px;line-height:24px}.ticket-grid dt{flex:0 0 90px;color:#87909f}.ticket-grid dd{margin:0;min-width:0;overflow-wrap:anywhere}.ticket-conversation{display:flex;flex-direction:column;gap:16px}.ticket-message{padding:18px 20px;background:#f7f8fa;border-radius:10px;min-width:0}.ticket-message.is-support{background:#fff5f2;margin-left:32px}.message-heading{display:flex;justify-content:space-between;align-items:baseline;gap:12px;font-size:14px}.message-heading time,.message-actor{font-size:12px;color:#87909f;font-weight:normal}.message-actor{margin-left:10px}.ticket-message p{font-size:14px;line-height:1.8;margin:12px 0 0;white-space:pre-wrap;overflow-wrap:anywhere}.message-images{display:flex;gap:10px;flex-wrap:wrap;margin-top:12px}.message-images .el-image{width:88px;height:88px;border-radius:6px}.ticket-composer{margin-top:24px}.ticket-composer h4{font-size:14px;margin:0 0 12px}.ticket-composer .el-alert{margin-bottom:12px}.composer-footer{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:16px;flex-wrap:wrap}.ticket-business{display:flex;flex-direction:column}.business-record{display:flex;justify-content:space-between;align-items:center;gap:20px;padding:18px 0;font-size:14px}.business-record:first-child{padding-top:0}.business-record:not(:last-child){border-bottom:1px solid #ebeef5}.business-record strong{font-weight:600}.business-record p{margin:8px 0 0;line-height:1.7;color:#78818f}.business-record .business-reason{color:#606266;white-space:pre-wrap;overflow-wrap:anywhere}.ticket-empty,.application-note{color:#87909f;font-size:13px;line-height:1.8}.application-context{font-size:14px;line-height:1.8;overflow-wrap:anywhere;margin-top:0}.refund-total{font-size:14px}.refund-total strong{font-size:20px;margin-left:12px}.application-note{margin:12px 0 18px}@media(max-width:760px){.ticket-grid{grid-template-columns:1fr}.ticket-message.is-support{margin-left:12px}.message-heading{flex-wrap:wrap}.composer-footer{align-items:stretch}.composer-footer .el-radio-group{gap:10px}.composer-footer .el-radio{margin-right:12px}.business-record{align-items:flex-start}.ticket-message{padding:14px}.ticket-actions{gap:8px}}
</style>
