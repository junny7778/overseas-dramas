<script setup lang="ts">
import {developmentStorageKey} from '../../services/development-site';
import {inputValue} from '../../services/form-values';
import {ref} from 'vue';

import {ApiError,type OperationResponse} from '@drama/contracts';
import {client,replaceSession} from '../../services/api';
import {reauthenticate} from '../../services/compliance';
import AppIcon from '../../components/AppIcon.vue';
const understood=ref(true),reason=ref(''),verificationToken=ref(''),busy=ref(false),error=ref(''),receipt=ref<OperationResponse<'requestDeletion'>>();
async function verify(){busy.value=true;error.value='';try{verificationToken.value=(await reauthenticate()).verificationToken}catch(e){error.value=e instanceof Error?e.message:'身份验证失败'}finally{busy.value=false}}
function confirm(){uni.showModal({title:'确认申请注销账号？',content:'提交后将退出所有站点，权益按注销流程处理。存在未结订单或欠款时不能注销。是否确认提交？',confirmText:'确认注销',confirmColor:'#d8473a',success:r=>{if(r.confirm)void submit()}})}
async function submit(){if(!verificationToken.value||!understood.value||busy.value)return;busy.value=true;error.value='';try{receipt.value=await client.call('requestDeletion',{body:{verificationToken:verificationToken.value,confirmed:true,reason:reason.value.trim()||'本人申请注销账号'}});replaceSession('');uni.removeStorageSync(developmentStorageKey('payment-context'));uni.removeStorageSync(developmentStorageKey('entry-cache'));uni.removeStorageSync('home-cache')}catch(e){if(e instanceof ApiError&&e.code==='REAUTH_REQUIRED')verificationToken.value='';error.value=e instanceof Error?e.message:'注销申请提交失败'}finally{busy.value=false}}
function back(){uni.navigateBack({fail:()=>uni.reLaunch({url:'/pages/index/index?returnHome=1'})})}
</script>
<template><view class="app"><view class="nav"><button class="back" @click="back"><AppIcon name="back"/></button><text class="title">账号注销</text></view><view class="content"><view v-if="receipt" class="card"><image src="/static/icons/paymentSuccess.png" class="status-icon"/><view class="heading">注销申请已提交</view><text class="muted">申请编号 {{receipt.id}}</text><view class="retention">{{receipt.retentionNotice}}</view><view class="muted">当前账号已退出，后续处理以服务端注销流程为准。</view></view><template v-else><view class="card"><view class="heading">申请前请确认</view><view class="retention">注销涉及所有站点的同一账号。提交后会退出所有站点，登录会话立即失效，个人资料按流程清理，权益按规则关闭。

未完成订单、欠款等事项需先处理。依法需要留存的交易与审计记录按规定保存。</view><text class="form-label">注销原因（选填）</text><textarea v-model="reason" @blur="reason = inputValue($event)" :maxlength="200" class="field" placeholder="填写注销原因"/><checkbox-group @change="understood=$event.detail.value.includes('yes')"><label class="consent"><checkbox value="yes" :checked="understood" color="#ff5a4e"/><text>我已理解注销范围和数据处理说明，确认由本人申请</text></label></checkbox-group><button v-if="!verificationToken" class="secondary action-secondary" :disabled="busy||!understood" @click="verify">验证当前微信身份</button><view v-else class="muted">✓ 当前微信身份验证成功</view></view><view v-if="error" class="error">{{error}}</view><button class="primary action-main" :disabled="!understood||!verificationToken||busy" @click="confirm">申请注销账号</button></template></view></view></template>
<style scoped>.retention{white-space:pre-wrap;color:var(--skin-text-secondary,#666);line-height:1.9;font-size:13px;margin:15px 0 25px}.field{height:100px}.primary{background:#d8473a}.form-label{font-weight:600}</style>
