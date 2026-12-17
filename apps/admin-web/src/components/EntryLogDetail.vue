<script setup lang="ts">
import type {Row} from '../api';
import BusinessValue from './BusinessValue.vue';
import {can} from '../services/authorization';
import {navigateTo} from '../services/navigation';
import {userId} from '../services/admin-operations';
import {fieldLabel} from '../services/presentation';
defineProps<{row:Row}>();
const fields=['at','person_public_id','site_id','face','reason'];
</script>
<template><section><h2>访问记录</h2><div class="entry-info"><div v-for="field in fields" :key="field" class="entry-field"><span>{{fieldLabel(field,undefined,'entry-logs')}}</span><el-button v-if="field==='person_public_id'&&row.person_public_id&&userId(row)&&can('person.read',String(row.site_id||''))" link type="primary" class="entry-user-link" @click="navigateTo('/people/'+encodeURIComponent(userId(row))+'/detail')">{{row.person_public_id}}</el-button><BusinessValue v-else :value="row[field]" :field="field" resource="entry-logs"/></div></div></section></template>
<style scoped>.entry-user-link{justify-self:start}.entry-info{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:24px 32px;margin-top:24px}.entry-field{display:grid;grid-template-columns:112px minmax(0,1fr);gap:16px;overflow-wrap:anywhere}.entry-field>span:first-child{color:var(--el-text-color-secondary)}@media(max-width:720px){.entry-info{grid-template-columns:1fr}}</style>
