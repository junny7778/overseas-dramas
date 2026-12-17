<script setup lang="ts">
import {nextTick,onBeforeUnmount,onMounted,ref} from 'vue';
const bar=ref<HTMLElement>();
let observer:ResizeObserver|undefined;
let panel:HTMLElement|null=null;
onMounted(async()=>{
  await nextTick();
  const element=bar.value;
  if(!element)return;
  panel=element.parentElement;
  const measure=()=>panel?.style.setProperty('--admin-bottom-actions-height',`${element.getBoundingClientRect().height}px`);
  observer=new ResizeObserver(measure);
  observer.observe(element);
  measure();
});
onBeforeUnmount(()=>{
  observer?.disconnect();
  panel?.style.removeProperty('--admin-bottom-actions-height');
});
</script>

<template>
  <Teleport to=".main-panel" defer><div ref="bar" class="admin-bottom-actions"><slot/></div></Teleport>
</template>
