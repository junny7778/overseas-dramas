<script setup lang="ts">
import VectorIcon from './VectorIcon.vue';
withDefaults(defineProps<{name:string,color?:'white'|'gray'|'coral'|'blue',size?:number}>(),{color:'gray',size:24});
defineOptions({options:{virtualHost:true}});
</script>
<template><VectorIcon :name="name" :size="size" :tone="color" class="symbol" :class="'symbol-'+color"/></template>
