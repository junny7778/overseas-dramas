<script setup lang="ts">
withDefaults(defineProps<{name:string;size?:number;tone?:'coral'|'gray'|'white'|'blue'|'nav'|'active'|'tools-active'}>(),{size:24,tone:'gray'});
defineOptions({options:{virtualHost:true}});
</script>
<template><view class="vector-icon" :class="['vector-'+name,'tone-'+tone]" :style="{width:size+'px',height:size+'px'}" aria-hidden="true"/></template>
<style src="../assets/control-svg/masks.css"></style>
<style scoped>
.vector-icon{display:inline-block;flex-shrink:0;vertical-align:middle;pointer-events:none;background-color:currentColor;-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat;-webkit-mask-position:center;mask-position:center;-webkit-mask-size:100% 100%;mask-size:100% 100%}
.tone-coral,.tone-active{color:var(--primary,#ff5a4e)}
.tone-gray{color:var(--skin-text-muted,#87909d)}
.tone-white{color:var(--inverse,#fff)}
.tone-blue,.tone-tools-active{color:var(--tools-primary,#3a7bff)}
.tone-nav{color:var(--skin-nav-text,#87909d)}
.tone-nav,.tone-active,.tone-tools-active{display:block;margin:0 auto 4px}
</style>
