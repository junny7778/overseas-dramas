<script setup lang="ts">
import {computed} from 'vue';
import StructuredField from './StructuredField.vue';
const props=defineProps<{modelValue:unknown;provider:string}>();const emit=defineEmits<{'update:modelValue':[value:unknown]}>();
const config=computed<Record<string,unknown>>(()=>props.modelValue&&typeof props.modelValue==='object'?props.modelValue as Record<string,unknown>:{});
const existing=computed(()=>config.value.configured===true);
const fields=[['mchId','微信商户号'],['appId','小程序 AppID'],['serialNo','商户证书序列号'],['privateKeyPem','商户签名私钥'],['apiV3Key','APIv3 密钥（32字节）'],['notifyUrl','支付回调地址（HTTPS）']] as const;
function update(key:string,value:unknown){const next={...config.value,[key]:value};delete next.configured;emit('update:modelValue',next);}
</script>
<template><div class="merchant-config"><el-alert :closable="false" :type="provider==='wxpay_miniapp'?'info':'warning'" :title="!provider?'请先选择支付服务，再填写对应接入资料':provider==='development'?'开发测试商户：不会产生真实支付':provider==='thirdparty_embed'?'该供应商接口尚未接入，配置或启用后仍不可真实收款':'微信支付：填写接入资料后仍需完成下单、查单、回调、退款联调'"/>
<template v-if="provider==='wxpay_miniapp'"><el-alert v-if="existing" type="success" :closable="false" title="已保存接入资料，密钥不会回显。保持不修改可沿用现有资料；重新配置需填写全部必填资料。"/><el-collapse><el-collapse-item :title="existing?'重新配置微信支付资料（技术人员操作）':'填写微信支付接入资料（技术人员操作）'"><el-form-item v-for="[key,label] in fields" :key="key" :label="label" required><el-input :model-value="String(config[key]||'')" :type="['privateKeyPem','apiV3Key'].includes(key)?'password':'text'" :show-password="['privateKeyPem','apiV3Key'].includes(key)" @update:model-value="update(key,$event)"/></el-form-item><el-form-item label="微信支付验签公钥（证书序列号与公钥）" required><StructuredField :model-value="config.platformKeys||{}" field="platformKeys" @update:model-value="update('platformKeys',$event)"/></el-form-item></el-collapse-item></el-collapse></template>
</div></template><style scoped>.merchant-config{width:100%}.el-collapse{margin-top:16px}.el-form-item{margin:16px 0}</style>
