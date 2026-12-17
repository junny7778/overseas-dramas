<script setup lang="ts">
import BottomActionBar from './BottomActionBar.vue';
import {computed,ref} from 'vue';
import type {Field,Row} from '../api';
import SiteFields from './SiteFields.vue';
const props=defineProps<{model:Row;fields:Field[];options:Record<string,{label:string;value:string}[]>;saving:boolean}>();
const emit=defineEmits<{save:[];cancel:[];busy:[boolean]}>();
const step=ref(0),customize=ref(false),busy=ref(false),attempted=ref(false);
const basics=computed(()=>props.fields.filter(field=>field.key!=='config'));
const missing=computed(()=>basics.value.some(field=>field.required&&field.key!=='logo_url'&&!String(props.model[field.key]??'').trim()));
const domainInvalid=computed(()=>!/^[a-z0-9.-]+$/.test(String(props.model.domain??'')));
function next(){attempted.value=true;if(missing.value||domainInvalid.value){step.value=0;return;}step.value++;}
function setBusy(value:boolean){busy.value=value;emit('busy',value);}
</script>
<template><div><el-steps :active="step" finish-status="success" simple><el-step title="基础资料"/><el-step title="页面与销售设置"/><el-step title="确认创建"/></el-steps>
<section v-show="step===0"><p>先填写基础资料，标志图片可稍后补充。</p><SiteFields :model="model" :fields="basics" resource="sites" :options="options" @busy="setBusy"/><p v-if="attempted&&missing" role="alert">请填写所属代理商、域名、AppID和站点名称。</p><p v-if="attempted&&domainInvalid" role="alert">域名示例：drama.example.com，不含 https:// 或路径。</p></section>
<section v-show="step===1"><p>可先使用默认外观，创建后再配置本站短剧、轮播和销售商品。</p><el-checkbox v-model="customize" :disabled="busy">现在自定义页面与销售设置</el-checkbox><SiteFields v-if="customize" :model="model" :fields="fields.filter(field=>field.key==='config')" resource="sites" :options="options" @busy="setBusy"/></section>
<section v-show="step===2"><h3>{{model.brand_name}}</h3><p>{{model.domain}}</p><p>创建后为草稿，不对用户开放。请在站点详情中配置短剧与销售商品，检查后再上架。</p></section>
<BottomActionBar><footer><el-button :disabled="busy||saving" @click="emit('cancel')">取消</el-button><el-button v-if="step>0" :disabled="busy||saving" @click="step--">上一步</el-button><el-button v-if="step<2" type="primary" :disabled="busy||saving" @click="next">下一步</el-button><el-button v-else type="primary" :disabled="busy" :loading="saving" @click="emit('save')">创建草稿</el-button></footer></BottomActionBar></div></template>
<style scoped>section{margin:22px 0}p{color:#78818f;line-height:1.7}footer{display:flex;justify-content:flex-end;gap:8px;margin-top:24px}[role=alert]{color:#c23c32}</style>
