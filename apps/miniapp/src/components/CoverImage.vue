<script setup lang="ts">
import{computed,ref,watch}from'vue';
import{coverImageUrl}from'../services/image-url';
const props=withDefaults(defineProps<{src:string,width?:number,mode?:'aspectFill'|'aspectFit'|'widthFix'}>(),{width:218,mode:'aspectFill'});
const failed=ref(false);watch(()=>[props.src,props.width],()=>{failed.value=false});
const transformed=computed(()=>coverImageUrl(props.src,props.width,(import.meta.env.VITE_COS_IMAGE_ORIGINS||'').split(',').map((origin:string)=>origin.trim()).filter(Boolean)));
</script>
<template><image :src="failed?src:transformed" :mode="mode" :lazy-load="true" @error="failed=true"/></template>
