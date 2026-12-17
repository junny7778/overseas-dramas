<script setup lang="ts">
import {ref,watch,computed} from 'vue';
import type {Bootstrap} from '@drama/contracts';
import {tabIcon} from '../services/site-layout';
import VectorIcon from './VectorIcon.vue';
const props=defineProps<{config?:Bootstrap;route:string;active:boolean}>();
const failed=ref(false),source=computed(()=>tabIcon(props.config,props.route,props.active));
watch(source,()=>failed.value=false);
defineOptions({options:{virtualHost:true}});
</script>
<template>
 <image v-if="source&&!failed" class="tab-icon" :src="source" mode="aspectFit" @error="failed=true"/>
 <VectorIcon v-else :tone="active?(route==='tools'||route==='favorites'?'tools-active':'active'):'nav'" :name="`tab-${route}-${active?'active':'inactive'}`" class="tab-icon" :class="{'tab-active':active,'tab-tools':route==='tools'||route==='favorites'}"/>
</template>
<style scoped>
.tab-icon{display:block;width:24px;height:24px;flex-shrink:0;margin:0 auto 4px;color:var(--skin-nav-text,#87909d)}
.tab-active{color:var(--primary,#ff5a4e)}
.tab-active.tab-tools{color:var(--tools-primary,#3a7bff)}
</style>
