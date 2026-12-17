<script setup lang="ts">
defineProps<{disabled?:boolean}>();
const emit=defineEmits<{close:[]}>();
let start:{x:number,y:number}|null=null;
function begin(event:{touches:ArrayLike<{clientX:number,clientY:number}>}){const t=event.touches[0];start=t?{x:t.clientX,y:t.clientY}:null}
function finish(event:{changedTouches:ArrayLike<{clientX:number,clientY:number}>}){const t=event.changedTouches[0],origin=start;start=null;if(origin&&t&&t.clientY-origin.y>60&&t.clientY-origin.y>Math.abs(t.clientX-origin.x))emit('close')}
</script>
<template><view @touchstart.stop="!disabled&&begin($event)" @touchend.stop="!disabled&&finish($event)" @touchcancel="start=null"><view v-if="!disabled" class="sheet-grip"/><view class="sheet-heading"><slot/></view></view></template>
<style scoped>.sheet-grip{width:32px;height:3px;background:var(--skin-border,#ddd);border-radius:8px;margin:0 auto 14px}.sheet-heading{font-size:18px;font-weight:650;margin-bottom:18px;color:var(--skin-text,#1a1a1a)}</style>
