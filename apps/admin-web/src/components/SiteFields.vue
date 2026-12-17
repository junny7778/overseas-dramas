<script setup lang="ts">
import type {Field,Row} from '../api';
import {fieldLabel,statusLabel} from '../services/presentation';
import SiteImagePicker from './SiteImagePicker.vue';
import SiteLogoUpload from './SiteLogoUpload.vue';
import SiteConfigEditor from '../SiteConfigEditor.vue';
const props=defineProps<{model:Row;fields:Field[];resource:string;options:Record<string,{label:string;value:string;kind?:string}[]>;identityLocked?:boolean;previewEnabled?:boolean;siteId?:string|undefined}>();
const emit=defineEmits<{busy:[boolean]}>();
function set(key:string,value:unknown){props.model[key]=value;}
function setDate(key:string,value:unknown){if(typeof value==='string'&&value){const time=new Date(value);set(key,Number.isNaN(time.getTime())?value:time.toISOString());}else set(key,null);}
</script>
<template><el-form label-position="top" class="site-fields"><el-form-item v-for="field in fields" :key="field.key" :label="resource==='sites'&&field.key==='config'?undefined:fieldLabel(field.key,field.label,resource)" :required="field.required&&field.key!=='logo_url'&&!(resource==='sites'&&field.key==='config')">
<SiteLogoUpload v-if="resource==='sites'&&field.key==='logo_url'" :model-value="String(model.logo_url??'')" :site-id="model.id?String(model.id):undefined" @update:model-value="set('logo_url',$event)" @busy="emit('busy',$event)"/>
<SiteImagePicker v-else-if="resource==='home-config'&&field.key==='image_url'" :model-value="String(model.image_url??'')" :site-id="siteId" label="轮播图片" banner @update:model-value="set('image_url',$event)" @busy="emit('busy',$event)"/>
<SiteConfigEditor v-else-if="field.key==='config'" :site-id="model.id?String(model.id):undefined" :model-value="model.config" :preview-enabled="Boolean(previewEnabled)" :product-options="options.product_ids??[]" @busy="emit('busy',$event)" @update:model-value="set('config',$event)"/>
<el-switch v-else-if="field.type==='boolean'" :model-value="Boolean(model[field.key])" @update:model-value="set(field.key,$event)"/>
<el-select v-else-if="options[field.key]" :model-value="model[field.key]" filterable :clearable="field.nullable" :disabled="identityLocked&&['agent_id','appid'].includes(field.key)" @update:model-value="set(field.key,$event??null)"><el-option v-for="option in options[field.key]" :key="option.value" :label="option.label" :value="option.value"/></el-select>
<template v-else-if="['number','integer'].includes(field.type)"><div><el-checkbox v-if="field.nullable" :model-value="model[field.key]===null" @update:model-value="set(field.key,$event?null:0)">沿用全局设置</el-checkbox><el-input-number :model-value="Number(model[field.key]||0)" :disabled="field.nullable&&model[field.key]===null" :precision="0" @update:model-value="set(field.key,$event??0)"/><span v-if="resource==='site-dramas'&&field.key==='price_override'" class="price-unit">K币／集</span></div></template>
<el-select v-else-if="field.options" :model-value="model[field.key]" @update:model-value="set(field.key,$event)"><el-option v-for="option in field.options" :key="typeof option==='string'?option:option.value" :label="typeof option==='string'?statusLabel(option,field.key,resource):option.label" :value="typeof option==='string'?option:option.value"/></el-select>
<el-date-picker v-else-if="field.key.endsWith('_at')" :model-value="model[field.key]" :placeholder="resource==='site-dramas'?(field.key==='starts_at'?'不限开始时间':'不限结束时间'):'请选择时间'" type="datetime" value-format="YYYY-MM-DDTHH:mm:ssZ" @update:model-value="setDate(field.key,$event)"/>
<el-input v-else :placeholder="resource==='sites'&&field.key==='domain'?'例如 drama.example.com，不含 https:// 或路径':''" :model-value="String(model[field.key]??'')" :disabled="identityLocked&&['agent_id','appid'].includes(field.key)" @update:model-value="set(field.key,$event)"/>
<small v-if="resource==='sites'&&identityLocked&&['agent_id','appid'].includes(field.key)">站点已发布，不能更换{{field.key==='agent_id'?'所属代理商':'小程序AppID'}}。</small></el-form-item></el-form></template>
<style scoped>.site-fields{max-width:1100px}.site-fields:has(.site-config){max-width:none}.site-fields :deep(.el-form-item__content){min-width:0}.el-select{width:100%}.el-form-item:has(.site-config){display:block}.price-unit{margin-left:8px;color:#78818f;font-size:12px}</style>
