<script setup lang="ts">
import SheetHeader from './SheetHeader.vue';
import {showAssociationNotice} from '../services/association-notice';
import {inputValue} from '../services/form-values';
import {ref,onMounted} from 'vue';
import {track} from '../services/telemetry';
import {z} from 'zod';
import {ApiError} from '@drama/contracts';
import {client,replaceSession} from '../services/api';
import {reauthenticate} from '../services/compliance';
import {isBrowser,toast} from '../services/platform';
const props=defineProps<{currentPhone?:string,context?:{source?:string,dramaId?:string,episodeId?:string,episodeNo?:number}}>();
onMounted(()=>track('phone_gate_show',{...props.context,mode:props.currentPhone?'rebind':'bind'}));
function close(){track('phone_auth_result',{...props.context,result:'closed'});emit('close')}
const step=ref<'verify'|'bind'>(props.currentPhone?'verify':'bind'),verification=ref('');
const emit=defineEmits<{bound:[],close:[]}>();
const consent=ref(true),shared=ref(true),devPhone=ref(''),busy=ref(false),reader=ref<{title:string,version:string,content:string}|null>(null),error=ref('');
const devMode=import.meta.env.DEV;
const touristMode=import.meta.env.DEV && import.meta.env.VITE_TOURIST_MODE === 'true';
async function read(title:string){try{const list=await client.call('agreements');const found=list.items.find(a=>a.kind===(title.includes('隐私')?'privacy':'user'));if(!found)throw new Error('运营尚未发布此协议');reader.value=await client.call('agreement',{params:{id:found.id}});}catch(e){error.value=e instanceof Error?e.message:'协议加载失败'}}
async function bind(code:string){if(!consent.value||!shared.value)return;busy.value=true;error.value='';try{
 const result=await client.call('bindPhone',{body:{code,sharedConsent:shared.value,...(verification.value?{verificationToken:verification.value}:{})}});track('phone_auth_result',{...props.context,result:'success'});if(result.token)replaceSession(result.token);if(result.mergeStatus==='independent')showAssociationNotice();emit('bound');toast('手机号已绑定');}catch(e){track('phone_auth_result',{...props.context,result:'failed',errorCode:e instanceof ApiError?e.code:'CLIENT_ERROR'});if(e instanceof ApiError&&e.code==='REAUTH_REQUIRED'){verification.value='';step.value='verify'}error.value=e instanceof Error?e.message:'绑定失败'}finally{busy.value=false}}
async function verify(){busy.value=true;error.value='';try{verification.value=(await reauthenticate()).verificationToken;step.value='bind'}catch(e){error.value=e instanceof Error?e.message:'当前身份验证失败'}finally{busy.value=false}}
function authorized(e:unknown){const parsed=z.object({detail:z.object({code:z.string().optional()})}).safeParse(e);if(parsed.success&&parsed.data.detail.code)void bind(parsed.data.detail.code);else {track('phone_auth_result',{...props.context,result:'denied'});toast('未取得手机号授权，可继续观看免费内容')}}
</script>
<template><view class="mask" @click="close"><view class="sheet" @click.stop><SheetHeader @close="close()"><text :class="{'agreement-title':reader}">{{reader?reader.title:props.currentPhone?'换绑手机号':'绑定手机号'}}</text></SheetHeader><template v-if="reader"><text class="agreement-content" selectable>{{reader.content}}</text><button class="primary action-secondary" @click="reader=null">返回授权</button></template><template v-else-if="step==='verify'"><image src="/static/icons/phoneArt.png" class="status-icon"/><view class="phone-title">验证当前微信身份</view><view class="muted phone-subtitle">当前手机号 {{currentPhone}}。换绑前需验证当前微信身份，成功后再授权新的手机号。</view><view v-if="error" class="error">{{error}}</view><button class="primary action-main" :disabled="busy" @click="verify">验证身份，继续换绑</button></template><template v-else><image src="/static/icons/phoneArt.png" class="status-icon"/><view class="phone-title">绑定手机号，保障你的权益</view><view class="muted phone-subtitle">绑定后，可在同一代理商旗下的小程序中关联账号</view><view class="phone-benefits">✓ K币余额、已购剧集长期保存<br/>✓ 会员权益限同一代理商旗下站点使用<br/>✓ 付费问题可快速核对处理</view><checkbox-group @change="consent=$event.detail.value.includes('yes')"><label class="consent"><checkbox value="yes" :checked="consent" color="#ff5a4e"/><text>我已阅读并同意</text><button class="action-consent" @click.stop="read('用户服务协议')">《用户服务协议》</button><button class="action-consent" @click.stop="read('隐私政策')">《隐私政策》</button></label></checkbox-group><checkbox-group @change="shared=$event.detail.value.includes('yes')"><label class="consent"><checkbox value="yes" :checked="shared" color="#ff5a4e"/><text>我单独同意同一代理商旗下站点的账号关联，详见</text><button class="action-consent" @click.stop="read('个人信息共享说明')">《个人信息共享说明》</button></label></checkbox-group><view v-if="error" class="error">{{error}}</view><button v-if="!isBrowser() && !touristMode" class="primary action-main" open-type="getPhoneNumber" :disabled="!consent||!shared||busy" @getphonenumber="authorized">微信手机号一键绑定</button>
<!-- TOURIST_ONLY_START -->
<!-- #ifdef MP-WEIXIN -->
<template v-if="touristMode"><input v-model="devPhone" @blur="devPhone = inputValue($event)" class="field" placeholder="本地测试手机号"/><view class="space"/><button class="primary action-main" :disabled="!consent||!shared||busy" @click="bind('dev:'+devPhone)">本地测试绑定</button></template>
<!-- #endif -->
<!-- TOURIST_ONLY_END -->
<!-- #ifdef H5 -->
<template v-if="isBrowser() && devMode"><input v-model="devPhone" @blur="devPhone = inputValue($event)" class="field" placeholder="开发验收手机号"/><view class="space"/><button class="primary action-main" :disabled="!consent||!shared||busy" @click="bind('dev:'+devPhone)">开发适配器绑定</button></template>
<!-- #endif -->
</template></view></view></template>
<style scoped>.phone-title{text-align:center;font-size:18px;font-weight:700}.phone-subtitle{text-align:center;margin:12px 0}.phone-benefits{background:var(--skin-secondary,#fff7f4);padding:15px;border-radius:12px;line-height:2.3}.consent{flex-wrap:wrap;gap:3px}.consent button{font-size:12px;color:var(--skin-primary,#ff5a4e)}</style>
